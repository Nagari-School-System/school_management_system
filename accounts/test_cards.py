from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from threading import Barrier

from django.core.exceptions import PermissionDenied, ValidationError
from django.db import IntegrityError, connections, transaction
from django.test import TestCase, TransactionTestCase, override_settings
from PIL import Image
import zxingcpp

from school.models import AttendanceRecord, SchoolClass, StaffProfile, StudentProfile
from .cards import card_action
from .models import SchoolCard, User


@override_settings(BARCODE_SCANNER_API_KEY="fixture")
class CardTests(TestCase):
    def setUp(self):
        self.admin = User.objects.create_superuser(username="operator")
        self.user = User.objects.create_user(username="learner")
        StudentProfile.objects.create(user=self.user, admission_number="L1",
                                      school_class=SchoolClass.objects.create(name="A"))
        self.card = self.user.cards.get()

    def scan(self, token, fmt="barcode"):
        return self.client.post("/api/attendance/scan/", {"barcode_token": token, "format": fmt},
                                content_type="application/json", HTTP_X_SCANNER_API_KEY="fixture")

    def test_print_reprint_replace_and_revoke(self):
        def action(operation):
            return card_action(self.admin, self.user.pk, self.card.pk, operation)
        image = action("print")
        self.assertEqual(action("print").content, image.content)
        decoded = zxingcpp.read_barcode(Image.open(BytesIO(image.content)))
        self.assertEqual(decoded.text, self.card.token)
        self.assertEqual(self.scan(self.card.token, "qr").status_code, 400)
        self.assertEqual(self.scan(decoded.text).status_code, 201)
        original = AttendanceRecord.objects.get()
        action("replace")
        self.assertEqual(self.scan(self.card.token).status_code, 400)
        with self.assertRaises(ValidationError):
            action("replace")
        self.card.refresh_from_db()
        self.assertEqual(self.card.print_count, 2)
        self.card = self.user.cards.get(retired_at=None)
        self.assertEqual(self.scan(self.card.token).json()["record_id"], original.pk)
        action("revoke")
        self.user.save()
        self.assertIsNone(self.user.digital_token)
        self.assertEqual(self.scan(self.card.token).status_code, 400)
        self.assertTrue(AttendanceRecord.objects.filter(pk=original.pk).exists())
        card_action(self.admin, self.user.pk, 0, "issue")
        self.assertEqual(self.user.cards.filter(retired_at=None).count(), 1)

    def test_staff_and_permissions(self):
        staff = User.objects.create_user(username="teacher", role="TEACHER")
        StaffProfile.objects.create(user=staff, staff_number="ST1")
        with self.assertRaises(PermissionDenied):
            card_action(self.user, staff.pk, staff.cards.get().pk, "print")
        self.assertEqual(self.scan(staff.digital_token).json()["type"], "staff")
        card_action(self.admin, staff.pk, staff.cards.get().pk, "replace")
        self.assertEqual(self.scan(staff.digital_token).status_code, 400)

    def test_unique_live_card(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            SchoolCard.objects.create(holder=self.user, token="duplicate")


class CardRaceTests(TransactionTestCase):
    def test_concurrent_replacement(self):
        admin = User.objects.create_superuser(username="operator")
        user = User.objects.create_user(username="holder", role="TEACHER")
        StaffProfile.objects.create(user=user, staff_number="T01")
        original = user.cards.get()
        start = Barrier(2, timeout=10)

        def replace():
            try:
                start.wait()
                card_action(admin, user.pk, original.pk, "replace")
                return True
            except ValidationError:
                return False
            finally:
                connections.close_all()

        with ThreadPoolExecutor(max_workers=2) as workers:
            results = list(workers.map(lambda _: replace(), range(2)))
        self.assertCountEqual(results, [True, False])
        user.refresh_from_db()
        self.assertEqual(user.cards.get(retired_at=None).token, user.digital_token)
        self.assertNotEqual(user.digital_token, original.token)
