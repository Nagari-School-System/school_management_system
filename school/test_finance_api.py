from datetime import date

from django.test import TestCase

from accounts.models import User
from .models import AcademicSession, Invoice, SchoolClass, StudentProfile, Term


class FinanceInvoiceAccessTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="payer", password="pass12345", role="STUDENT", email="payer@example.com"
        )
        session = AcademicSession.objects.create(
            name="2031/2032", start_date=date(2031, 9, 1), end_date=date(2032, 7, 31)
        )
        term = Term.objects.create(
            session=session, number=1, start_date=date(2031, 9, 1), end_date=date(2031, 12, 15)
        )
        school_class = SchoolClass.objects.create(name="JSS 1", arm="A")
        student = StudentProfile.objects.create(
            user=self.user, admission_number="PAY-0001", school_class=school_class
        )
        self.invoice = Invoice.objects.create(
            student=student, term=term, number="PAY-INV-1", total="1000.00"
        )

    def _headers(self, username="payer", password="pass12345"):
        token = self.client.post(
            "/api/token/", {"username": username, "password": password}, content_type="application/json"
        ).json()["access"]
        return {"HTTP_AUTHORIZATION": f"Bearer {token}"}

    def test_student_sees_own_invoice(self):
        response = self.client.get("/api/finance/invoices/", **self._headers())
        self.assertEqual(response.status_code, 200)
        self.assertEqual([entry["number"] for entry in response.json()["results"]], ["PAY-INV-1"])

    def test_student_cannot_see_another_students_invoice(self):
        other = User.objects.create_user(username="other", password="pass12345", role="STUDENT")
        StudentProfile.objects.create(
            user=other, admission_number="PAY-0002", school_class=self.invoice.student.school_class
        )
        response = self.client.get("/api/finance/invoices/", **self._headers("other"))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["results"], [])
