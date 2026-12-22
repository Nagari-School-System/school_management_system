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
            with patch("accounts.management.commands.enroll_mfa.getpass", return_value=f"{totp(device.bin_key):06d}"):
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
            with patch("accounts.management.commands.enroll_mfa.getpass", return_value=f"{totp(replacement.bin_key):06d}"):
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

    def capture(self):
        from importlib import import_module
        from types import SimpleNamespace
        from django.apps import apps
        from django.db import connection
        migration = import_module("accounts.migrations.0005_pendingenrollment")
        migration.capture_existing(apps, SimpleNamespace(connection=connection))

    def test_upgrade_preserves_both_logins_until_verified_setup(self):
        from django.core.management.base import CommandError
        from .models import PendingEnrollment
        self.user.is_staff = self.user.is_superuser = True
        self.user.save()
        self.capture()
        with self.assertRaises(CommandError):
            call_command("mfa_status", check=True, stdout=StringIO())
        pair = self.login().json()
        self.assertTrue(pair["user"]["mfa_pending"])
        self.assertEqual(self.client.get("/api/auth/me/", HTTP_AUTHORIZATION="Bearer " + pair["access"]).status_code, 200)
        self.assertEqual(self.client.post("/api/token/refresh/", {"refresh": pair["refresh"]}).status_code, 200)
        pair = self.login().json()
        self.client.post("/admin/login/", self.credentials)
        self.assertEqual(self.client.get("/admin/").status_code, 200)
        with patch("accounts.management.commands.enroll_mfa.getpass", return_value="invalid"):
            with self.assertRaises(CommandError):
                call_command("enroll_mfa", self.user.username, stdout=StringIO())
        self.assertEqual(self.login().status_code, 200)
        code = fixture_code(self.user)
        self.assertFalse(PendingEnrollment.objects.exists())
        self.assert_revoked(pair)
        self.assertEqual(self.client.get("/admin/").status_code, 302)
        self.assertEqual(self.login().status_code, 401)
        self.assertEqual(self.login(code).status_code, 200)
        call_command("mfa_status", check=True, stdout=StringIO())
        TOTPDevice.objects.all().delete()
        self.assertEqual(self.login().status_code, 401)

    def test_upgrade_does_not_exempt_new_or_changed_privileges(self):
        from .models import PendingEnrollment
        other = User.objects.create_user(username="other", role="PRINCIPAL")
        fixture_code(other)
        User.objects.create_user(username="inactive", role="ACCOUNTANT", is_active=False)
        User.objects.create_user(username="learner", role="STUDENT")
        self.capture()
        User.objects.create_user(username="new", role="SUPER_ADMIN")
        self.assertEqual(list(PendingEnrollment.objects.values_list("pk", flat=True)), [self.user.pk])
        self.user.role = "PRINCIPAL"
        self.user.save()
        self.assertEqual(self.login().status_code, 401)
        self.assertFalse(PendingEnrollment.objects.exists())
