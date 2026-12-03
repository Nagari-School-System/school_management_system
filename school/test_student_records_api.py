from datetime import date
from decimal import Decimal

from django.test import TestCase
from rest_framework_simplejwt.tokens import RefreshToken

from accounts.models import User
from .models import AcademicSession, Assessment, Grade, ReportCard, SchoolClass, StudentProfile, Subject, Term


class StudentRecordsAPITests(TestCase):
    def setUp(self):
        school_class = SchoolClass.objects.create(name="JSS 1", arm="A")
        self.user = User.objects.create_user(username="student-a", password="test-password", role="STUDENT")
        self.student = StudentProfile.objects.create(
            user=self.user, admission_number="REC-001", school_class=school_class
        )
        self.other = User.objects.create_user(username="student-b", password="test-password", role="STUDENT")
        StudentProfile.objects.create(user=self.other, admission_number="REC-002", school_class=school_class)
        session = AcademicSession.objects.create(
            name="2026/2027", start_date=date(2026, 9, 1), end_date=date(2027, 7, 31)
        )
        self.term = Term.objects.create(
            session=session, number=1, start_date=date(2026, 9, 1), end_date=date(2026, 12, 18)
        )
        subject = Subject.objects.create(code="MAT", name="Mathematics")
        assessment = Assessment.objects.create(
            title="Class assessment", subject=subject, school_class=school_class,
            term=self.term, max_score=Decimal("100"), date=date(2026, 11, 20)
        )
        Grade.objects.create(assessment=assessment, student=self.student, score=Decimal("82"))

    def test_grades_require_published_report_card_and_student_scope(self):
        token = str(RefreshToken.for_user(self.user).access_token)
        headers = {"HTTP_AUTHORIZATION": f"Bearer {token}"}
        path = f"/api/students/{self.student.id}/portal/"
        self.assertEqual(self.client.get(path, **headers).json()["grades"], [])

        ReportCard.objects.create(student=self.student, term=self.term, published=True, status="PUBLISHED")
        grades = self.client.get(path, **headers).json()["grades"]
        self.assertEqual(len(grades), 1)
        self.assertEqual(grades[0]["subject"], "Mathematics")

        other_token = str(RefreshToken.for_user(self.other).access_token)
        self.assertEqual(
            self.client.get(path, HTTP_AUTHORIZATION=f"Bearer {other_token}").status_code, 403
        )
