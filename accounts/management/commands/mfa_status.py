from django.core.management.base import BaseCommand, CommandError
from django.db.models import Q
from django_otp.plugins.otp_totp.models import TOTPDevice

from accounts.mfa import pending_enrollment
from accounts.models import User
from accounts.site import admin_role


class Command(BaseCommand):
    help = "Report active privileged account coverage without printing identity or factor data."

    def add_arguments(self, parser):
        parser.add_argument("--check", action="store_true")

    def handle(self, **options):
        users = User.objects.filter(Q(is_staff=True) | Q(is_superuser=True) |
                                    Q(role__in=["SUPER_ADMIN", "PRINCIPAL", "ACCOUNTANT"]), is_active=True)
        enrolled = pending = blocked = admins = restricted = 0
        for user in users:
            if user.is_staff and not admin_role(user):
                restricted += 1
            if TOTPDevice.objects.filter(user=user, confirmed=True).exists():
                enrolled += 1
                if user.is_staff and admin_role(user):
                    admins += 1
            elif pending_enrollment(user):
                pending += 1
            else:
                blocked += 1
        self.stdout.write(f"Enrolled {enrolled}, pending {pending}, blocked {blocked}, "
                          f"enrolled administrators {admins}, staff outside admin policy {restricted}")
        if options["check"] and (blocked or pending or not admins):
            raise CommandError("Enrollment incomplete or no enrolled administrator.")
