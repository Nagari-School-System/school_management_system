from concurrent.futures import ThreadPoolExecutor
from datetime import date
from threading import Barrier

from django.core.exceptions import ValidationError
from django.db import connections, IntegrityError
from django.test import TransactionTestCase
from rest_framework_simplejwt.tokens import RefreshToken

from school.models import (AcademicSession, AuditLog, Invoice, ParentProfile, ParentStudent,
                           SchoolClass, StudentProfile, Term)
from accounts.models import User
from .views import post, summary


class LedgerTests(TransactionTestCase):
    def setUp(self):
        self.actor = User.objects.create_user(username="cashier", role="ACCOUNTANT")
        self.student = StudentProfile.objects.create(user=User.objects.create_user(username="learner"),
            school_class=SchoolClass.objects.create(name="J1"), admission_number="A")
        dates = dict(start_date=date(2020, 1, 1), end_date=date(2020, 4, 1))
        term = Term.objects.create(session=AcademicSession.objects.create(name="year", **dates), number=1, **dates)
        self.invoice = Invoice.objects.create(student=self.student, number="A", term=term, total=100)

    def test_plan_reconciliation_and_reversal(self):
        def apply(**data):
            return post(self.actor, self.invoice.pk, data)
        apply(kind="plan", instalments=[dict(amount=40, due="2020-02-01"), dict(amount=60, due="2020-03-01")])
        receipt = apply(kind="payment", amount="30.005", reference="TX")["receipt"]
        self.assertEqual(summary(self.invoice)["arrears"], "69.99")
        with self.assertRaises(IntegrityError):
            apply(kind="payment", amount="30.005", reference="TX")
        result = apply(kind="reverse", receipt=receipt, reason="error")
        self.assertEqual(result["balance"], "100.00")
        self.assertTrue(result["receipts"][0]["reversed"])
        with self.assertRaises(IntegrityError):
            apply(kind="reverse", receipt=receipt, reason="retry")
        self.assertTrue(AuditLog.objects.filter(actor=self.actor, details__kind="reverse").exists())
        token = RefreshToken.for_user(self.student.user).access_token
        self.assertEqual(self.client.get("/api/finance/arrears/", HTTP_AUTHORIZATION=f"Bearer {token}").status_code, 403)

    def test_credits(self):
        with self.assertRaises(ValidationError):
            post(self.actor, self.invoice.pk, dict(kind="scholarship", amount=5, reason="award"))
        lead = User.objects.create_user(username="principal", role="PRINCIPAL")
        post(lead, self.invoice.pk, dict(kind="scholarship", amount=5, reason="award"))
        parent = ParentProfile.objects.create(user=User.objects.create_user(username="parent", role="PARENT"))
        sibling = StudentProfile.objects.create(user=User.objects.create_user(username="second"),
            school_class=self.student.school_class, admission_number="B")
        with self.assertRaises(ValidationError):
            post(self.actor, self.invoice.pk, dict(kind="sibling", amount=10, reason="unrelated"))
        for child in (self.student, sibling):
            ParentStudent.objects.create(parent=parent, student=child)
        result = post(self.actor, self.invoice.pk, dict(kind="sibling", amount=10, reason="siblings"))
        self.assertEqual(result["balance"], "85.00")

    def test_concurrent_posting(self):
        start = Barrier(2, timeout=10)
        def attempt(ref):
            try:
                start.wait()
                post(self.actor, self.invoice.pk, dict(kind="payment", amount=60, reference=ref))
                return True
            except ValidationError:
                return False
            finally:
                connections.close_all()
        with ThreadPoolExecutor(max_workers=2) as pool:
            self.assertCountEqual(list(pool.map(attempt, ["A", "B"])), [True, False])
        self.assertEqual(self.invoice.payments.count(), 1)
