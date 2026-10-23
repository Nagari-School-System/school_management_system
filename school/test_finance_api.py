from datetime import date
from unittest.mock import patch

from django.test import TestCase, override_settings

from accounts.models import User
from .models import AcademicSession, Invoice, Payment, SchoolClass, StudentProfile, Term


class FinancePaymentFlowTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="payer", password="pass12345", role="STUDENT", email="payer@example.com"
        )
        self.session = AcademicSession.objects.create(
            name="2031/2032", start_date=date(2031, 9, 1), end_date=date(2032, 7, 31)
        )
        self.term = Term.objects.create(
            session=self.session, number=1, start_date=date(2031, 9, 1), end_date=date(2031, 12, 15)
        )
        self.school_class = SchoolClass.objects.create(name="JSS 1", arm="A")
        self.student = StudentProfile.objects.create(
            user=self.user, admission_number="PAY-0001", school_class=self.school_class
        )
        self.invoice = Invoice.objects.create(
            student=self.student, term=self.term, number="PAY-INV-1", total="1000.00"
        )

    def _headers(self):
        token = self.client.post(
            "/api/token/", {"username": "payer", "password": "pass12345"}, content_type="application/json"
        ).json()["access"]
        return {"HTTP_AUTHORIZATION": f"Bearer {token}"}

    def test_checkout_callback_points_to_configured_frontend(self):
        with override_settings(FRONTEND_URL="https://nagari.vercel.app"), patch(
            "school.finance_views.initialize_paystack_transaction",
            return_value={"authorization_url": "https://checkout.paystack.com/example", "reference": "ref"},
        ) as initialize:
            response = self.client.post(
                "/api/finance/paystack/initialize/", {"invoice_id": self.invoice.id},
                content_type="application/json", **self._headers(),
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(initialize.call_args.kwargs["callback_url"], "https://nagari.vercel.app/finance/callback")

    def test_checkout_stays_disabled_until_a_frontend_callback_is_configured(self):
        with override_settings(FRONTEND_URL="", CORS_ALLOWED_ORIGINS=[]), patch(
            "school.finance_views.initialize_paystack_transaction"
        ) as initialize:
            response = self.client.post(
                "/api/finance/paystack/initialize/", {"invoice_id": self.invoice.id},
                content_type="application/json", **self._headers(),
            )

        self.assertEqual(response.status_code, 503)
        initialize.assert_not_called()

    def test_verified_provider_payment_is_recorded_once_for_the_invoice_owner(self):
        reference = f"NAG-{self.invoice.id}-A1B2C3D4E5"
        provider_response = type("Response", (), {
            "ok": True,
            "json": lambda self: {"status": True, "data": {
                "reference": reference,
                "status": "success",
                "amount": 50000,
                "currency": "NGN",
                "metadata": {"invoice_id": self_invoice_id},
            }},
        })
        self_invoice_id = self.invoice.id
        headers = self._headers()

        with patch.dict("os.environ", {"PAYSTACK_SECRET_KEY": "test_secret", "PAYSTACK_CURRENCY": "NGN"}), patch(
            "school.finance_services.requests.get", return_value=provider_response()
        ):
            first = self.client.post(
                "/api/finance/paystack/verify/", {"reference": reference},
                content_type="application/json", **headers,
            )
            second = self.client.post(
                "/api/finance/paystack/verify/", {"reference": reference},
                content_type="application/json", **headers,
            )

        self.assertEqual(first.status_code, 200)
        self.assertEqual(first.json()["status"], "success")
        self.assertEqual(second.json()["status"], "already_recorded")
        self.assertEqual(Payment.objects.filter(reference=reference).count(), 1)
        self.invoice.refresh_from_db()
        self.assertEqual(self.invoice.status, "PARTIAL")

    def test_payment_reference_cannot_access_another_students_invoice(self):
        other = User.objects.create_user(username="other-payer", password="pass12345", role="STUDENT")
        other_student = StudentProfile.objects.create(
            user=other, admission_number="PAY-0002", school_class=self.school_class
        )
        other_invoice = Invoice.objects.create(
            student=other_student, term=self.term, number="PAY-INV-2", total="200.00"
        )

        response = self.client.post(
            "/api/finance/paystack/verify/", {"reference": f"NAG-{other_invoice.id}-A1B2C3D4E5"},
            content_type="application/json", **self._headers(),
        )

        self.assertEqual(response.status_code, 404)

    def test_webhook_requires_the_paystack_signature(self):
        with patch("school.finance_views.verify_webhook_signature", return_value=False):
            response = self.client.post(
                "/api/finance/paystack/webhook/", b'{"event":"charge.success"}',
                content_type="application/json",
            )

        self.assertEqual(response.status_code, 401)
