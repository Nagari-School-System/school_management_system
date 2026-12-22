from datetime import timedelta
from unittest.mock import patch
from uuid import uuid4

from django.test import TestCase, override_settings
from django.utils import timezone
from accounts.models import User
from accounts.test_helpers import fixture_code
from school.models import (AttendanceRecord, AuditLog, Notification, ParentProfile, ParentStudent,
                           SchoolClass, StudentProfile, StaffProfile, StaffAttendance)
from .models import Arrival, Collector
from .views import LOCAL, arrival


class GateTests(TestCase):
    def setUp(self):
        self.student = StudentProfile.objects.create(user=User.objects.create_user(username="child"),
            admission_number="L1", school_class=SchoolClass.objects.create(name="A"))
        self.token = self.student.user.digital_token
        self.day = timezone.localdate(timezone=LOCAL)
        self.now = timezone.localtime(timezone=LOCAL).replace(hour=9, minute=0)
        self.payload = {"device_id": "gate1", "event_id": str(uuid4()),
                        "occurred": self.now.replace(hour=7, minute=45, second=59).isoformat()}

    def test_replay_two_devices_and_boundary(self):
        with patch("gate.views.timezone.now", return_value=self.now):
            self.assertEqual(arrival(self.token, self.payload)["status"], "PRESENT")
            self.assertTrue(arrival(self.token, self.payload)["duplicate"])
            self.assertTrue(arrival(self.token, dict(self.payload, device_id="gate2", event_id=str(uuid4())))["duplicate"])
            self.assertEqual(AttendanceRecord.objects.count(), 1)
            self.assertEqual(Arrival.objects.count(), 2)
            from django.core.exceptions import ValidationError
            with self.assertRaises(ValidationError):
                arrival(self.token, dict(self.payload, device_id="other"))
            with self.assertRaises(ValidationError):
                arrival(self.token, dict(self.payload, occurred=(self.now-timedelta(hours=13)).isoformat()))
            staff = User.objects.create_user(username="teacher", role="TEACHER")
            StaffProfile.objects.create(user=staff, staff_number="S1")
            data = dict(self.payload, event_id=str(uuid4()), occurred=self.now.replace(hour=7, minute=46).isoformat())
            self.assertEqual(arrival(staff.digital_token, data)["status"], "LATE")
            arrival(staff.digital_token, data)
            self.assertIsNone(StaffAttendance.objects.get().clock_out)

    @override_settings(GATE_RELEASE_ENABLED=True)
    def test_live_approval_and_single_notification(self):
        record = AttendanceRecord.objects.create(student=self.student, date=self.day)
        collector = Collector.objects.create(student=self.student, label="C1")
        parent = ParentProfile.objects.create(user=User.objects.create_user(username="guardian", role="PARENT"))
        ParentStudent.objects.create(student=self.student, parent=parent)
        user = User.objects.create_user(username="lead", role="PRINCIPAL", password="example")
        token = self.client.post("/api/token/", {"username": "lead", "password": "example",
                                 "otp": fixture_code(user)}).json()["access"]
        self.client.defaults["HTTP_AUTHORIZATION"] = "Bearer " + token
        def post(**extra):
            return self.client.post("/api/attendance/release/",
                dict(record=record.pk, collector=collector.pk, reason="early", checked=True, **extra),
                content_type="application/json")
        self.assertEqual(post().status_code, 403)
        proof = post(action="verify").json()["proof"]
        collector.active = False
        collector.save()
        self.assertEqual(post(proof=proof).status_code, 403)
        second = Collector.objects.create(student=self.student, label="C2")
        collector = second
        self.assertEqual(post(proof=proof).status_code, 403)
        proof = post(action="verify").json()["proof"]
        self.assertEqual(post(proof=proof).status_code, 201)
        self.assertEqual(post(proof=proof).status_code, 409)
        self.assertEqual(Notification.objects.filter(recipient=parent.user).count(), 1)
        self.assertTrue(AuditLog.objects.filter(actor=user, model_name="Departure").exists())
