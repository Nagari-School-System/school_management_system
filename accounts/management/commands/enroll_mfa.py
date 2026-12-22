import base64
import secrets
from getpass import getpass

from django.contrib.auth.hashers import make_password
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django_otp.plugins.otp_totp.models import TOTPDevice

from accounts.mfa import privileged
from accounts.models import User


class Command(BaseCommand):
    help = "Supervised authenticator enrollment or replacement after identity verification."

    def add_arguments(self, parser):
        parser.add_argument("username")
        parser.add_argument("--replace", action="store_true")

    def handle(self, username, replace, **options):
        user = User.objects.filter(username=username, is_active=True).first()
        if not user or not privileged(user):
            raise CommandError("An active privileged account is required.")
        device = TOTPDevice(user=user, name="Nagari")
        self.stdout.write("Authenticator setup key: " + base64.b32encode(device.bin_key).decode())
        code = getpass("Enter the current six-digit code: ")
        recovery = "R-" + secrets.token_urlsafe(20)
        with transaction.atomic():
            account = User.objects.select_for_update().get(pk=user.pk)
            if not account.is_active or not privileged(account):
                raise CommandError("Account changed. Check eligibility again.")
            existing = TOTPDevice.objects.filter(user=account)
            if existing.exists() and not replace:
                raise CommandError("Already enrolled. Verify identity before using --replace.")
            if len(code) != 6 or not code.isascii() or not code.isdecimal() or not device.verify_token(code):
                raise CommandError("Verification failed. No changes saved.")
            existing.exclude(pk=device.pk).delete()
            account.recovery_hash = make_password(recovery)
            account.save(update_fields=["recovery_hash"])
        self.stdout.write("Store separately. Single-use recovery code: " + recovery)
