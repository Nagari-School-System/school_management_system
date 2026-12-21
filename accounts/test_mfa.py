from io import StringIO
from unittest.mock import patch

from django.contrib import admin
from django.core.management import call_command
from django.test import TestCase
from django_otp.oath import totp
from django_otp.plugins.otp_totp.models import TOTPDevice
from rest_framework_simplejwt.tokens import RefreshToken

from .models import User
from .test_helpers import fixture_code


class FactorTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(username="test-admin", password="test-password", role="ACCOUNTANT")
        self.credentials = {"username": self.user.username, "password": "test-password"}

    def login(self, code=""):
        return self.client.post("/api/token/", dict(self.credentials, otp=code), content_type="application/json")

    def test_password_alone_never_issues_privileged_tokens(self):
        for role in ("ACCOUNTANT", "PRINCIPAL", "SUPER_ADMIN"):
            with self.subTest(role=role):
                self.user.role = role
                self.user.save()
                self.assertEqual(self.login().status_code, 401)
        code = fixture_code(self.user)
        self.assertEqual(self.login().status_code, 401)
        self.assertEqual(self.login(code).status_code, 200)
        self.assertEqual(self.login(code).status_code, 401)

    def assert_revoked(self, pair):
        response = self.client.get("/api/auth/me/", HTTP_AUTHORIZATION="Bearer " + pair["access"])
        self.assertEqual(response.status_code, 401)
        response = self.client.post("/api/token/refresh/", {"refresh": pair["refresh"]})
        self.assertEqual(response.status_code, 401)

    def test_legacy_and_removed_factor_sessions_are_rejected(self):
        old = RefreshToken.for_user(self.user)
        self.assert_revoked({"access": str(old.access_token), "refresh": str(old)})
        pair = self.login(fixture_code(self.user)).json()
        TOTPDevice.objects.all().delete()
        self.assert_revoked(pair)

    def test_enrollment_and_one_time_recovery(self):
        device = TOTPDevice(user=self.user, name="fixture")
        output = StringIO()
        with patch("accounts.management.commands.enroll_mfa.TOTPDevice", return_value=device) as model:
            model.objects = TOTPDevice.objects
            with patch("accounts.management.commands.enroll_mfa.getpass", return_value=str(totp(device.bin_key))):
                call_command("enroll_mfa", self.user.username, stdout=output)
        recovery = output.getvalue().split()[-1]
        self.user.refresh_from_db()
        self.assertNotIn(recovery, self.user.recovery_hash)
        pair = self.login(recovery).json()
        self.assertIn("access", pair)
        self.assertEqual(self.login(recovery).status_code, 401)
        replacement = TOTPDevice(user=self.user, name="replacement")
        with patch("accounts.management.commands.enroll_mfa.TOTPDevice", return_value=replacement) as model:
            model.objects = TOTPDevice.objects
            with patch("accounts.management.commands.enroll_mfa.getpass", return_value=str(totp(replacement.bin_key))):
                call_command("enroll_mfa", self.user.username, replace=True, stdout=output)
        self.assert_revoked(pair)

    def test_staff_flag_does_not_give_finance_school_wide_admin_access(self):
        self.user.is_staff = True
        self.user.save()
        self.client.post("/admin/login/", dict(self.credentials, otp=fixture_code(self.user)))
        self.assertEqual(self.client.get("/admin/").status_code, 302)

    def test_admin_requires_factor_and_rechecks_session(self):
        self.assertFalse(admin.site.is_registered(TOTPDevice))
        self.user.is_superuser = self.user.is_staff = True
        self.user.save()
        self.assertContains(self.client.get("/admin/login/"), 'name="otp"')
        self.client.post("/admin/login/", self.credentials)
        self.assertEqual(self.client.get("/admin/").status_code, 302)
        self.client.post("/admin/login/", dict(self.credentials, otp=fixture_code(self.user)))
        self.assertEqual(self.client.get("/admin/").status_code, 200)
        TOTPDevice.objects.all().delete()
        self.assertEqual(self.client.get("/admin/").status_code, 302)
