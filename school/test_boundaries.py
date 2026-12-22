import csv
from datetime import timedelta

from django.contrib import admin
from django.test import TestCase, RequestFactory
from django.utils import timezone
from rest_framework_simplejwt.tokens import RefreshToken

from accounts.models import User
from .models import (
    AcademicSession, AttendanceRecord, AuditLog, ParentProfile, ParentStudent,
    SchoolClass, StaffProfile, StudentProfile, Subject, SubjectAssignment, Term,
)


class BoundaryTests(TestCase):
    def setUp(self):
        self.today = timezone.localdate()
        for label in ("own", "other"):
            student = StudentProfile.objects.create(
                user=User.objects.create_user(username=label), admission_number=label,
                school_class=SchoolClass.objects.create(name=label),
            )
            setattr(self, label, student)
            AttendanceRecord.objects.create(student=student, date=self.today, notes="private note")
        self.parent = User.objects.create_user(username="guardian", role="PARENT")
        self.link = ParentStudent.objects.create(
            parent=ParentProfile.objects.create(user=self.parent), student=self.own,
        )

    def authenticate(self, user):
        self.client.defaults["HTTP_AUTHORIZATION"] = f"Bearer {RefreshToken.for_user(user).access_token}"

    def check_scope(self, allowed):
        url = "/api/attendance/"
        expected = [self.own.pk] if allowed else []
        rows = self.client.get(url).json()["results"]
        self.assertEqual([r["student"] for r in rows], expected)
        export = self.client.get(url + "?format=csv")
        self.assertEqual(export.status_code, 200)
        data = list(csv.DictReader(export.content.decode().splitlines()))
        self.assertEqual([int(row["student_id"]) for row in data], expected)
        self.assertNotIn(b"private note", export.content)
        for student in (self.own, self.other):
            for suffix in ("", "&format=csv"):
                response = self.client.get(f"{url}?student={student.pk}{suffix}")
                self.assertEqual(response.status_code, 200 if student.pk in expected else 403)

    def test_student_and_unlinked_guardian(self):
        self.authenticate(self.own.user)
        self.check_scope(True)
        self.authenticate(self.parent)
        self.check_scope(True)
        path = f"/api/students/{self.own.pk}/portal/"
        self.assertEqual(self.client.get(path).status_code, 200)
        self.link.delete()
        self.check_scope(False)
        self.assertEqual(self.client.get(path).status_code, 403)

    def test_assignment_revocation_applies_to_existing_token(self):
        user = User.objects.create_user(username="teacher", role="TEACHER")
        dates = dict(start_date=self.today - timedelta(days=5), end_date=self.today + timedelta(days=5))
        session = AcademicSession.objects.create(name="fixture", **dates)
        assignment = SubjectAssignment.objects.create(
            teacher=StaffProfile.objects.create(user=user, staff_number="T1"),
            term=Term.objects.create(session=session, number=1, **dates),
            subject=Subject.objects.create(code="M", name="Maths"), school_class=self.own.school_class,
        )
        self.authenticate(user)
        self.check_scope(True)
        review = "/api/attendance/review/"
        self.assertEqual(len(self.client.get(review).json()["results"]), 1)
        self.assertEqual(self.client.get(f"/api/students/{self.own.pk}/portal/").status_code, 403)
        old_day = self.today - timedelta(days=20)
        AttendanceRecord.objects.create(student=self.own, date=old_day)
        self.check_scope(True)
        result = self.client.post("/api/attendance/", {"student_id": self.own.pk, "date": str(old_day)},
                                  content_type="application/json")
        self.assertEqual(result.status_code, 403)
        assignment.delete()
        self.check_scope(False)
        self.assertEqual(self.client.get(review).json()["results"], [])
        result = self.client.post("/api/attendance/scan/", {"barcode_token": self.own.user.digital_token},
                                  content_type="application/json")
        self.assertEqual(result.status_code, 403)

    def test_redacted_history_cannot_be_edited_in_admin(self):
        self.parent.role = "HR"
        self.parent.set_password("synthetic secret")
        self.parent.save()
        event = AuditLog.objects.filter(model_name="User", object_id=self.parent.pk).first()
        self.assertEqual(event.details["changes"]["role"], {"before": "PARENT", "after": "HR"})
        self.assertEqual(event.details["changes"]["password"], "[redacted]")
        self.assertNotIn(self.parent.password, str(event.details))
        request = RequestFactory().get("/admin/")
        request.user = self.parent
        permissions = admin.site._registry[AuditLog]
        self.assertFalse(permissions.has_add_permission(request))
        self.assertFalse(permissions.has_change_permission(request, event))
        self.assertFalse(permissions.has_delete_permission(request, event))
