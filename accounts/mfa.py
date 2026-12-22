from django.contrib.auth.hashers import check_password
from django.db import transaction
from django_otp.plugins.otp_totp.models import TOTPDevice

from .models import PendingEnrollment, User


def pending_enrollment(user):
    return (
        user.is_active and privileged(user)
        and PendingEnrollment.objects.filter(user=user, role=user.role, is_staff=user.is_staff,
                                             is_superuser=user.is_superuser).exists()
        and not TOTPDevice.objects.filter(user=user, confirmed=True).exists()
    )


def requires_factor(user):
    return privileged(user) and not pending_enrollment(user)


def privileged(user):
    return user.is_staff or user.is_superuser or user.role in {"SUPER_ADMIN", "PRINCIPAL", "ACCOUNTANT"}


def valid_factor(user, device_id):
    return bool(device_id and TOTPDevice.objects.filter(pk=device_id, user=user, confirmed=True).exists())


@transaction.atomic
def verify_factor(user, code):
    """Serialize attempts, including recovery, and persist failed attempt throttling."""
    if not code:
        return None
    account = User.objects.select_for_update().get(pk=user.pk)
    device = TOTPDevice.objects.select_for_update().filter(user=user, confirmed=True).first()
    if not device or not device.verify_is_allowed()[0]:
        return None
    if code.startswith("R-"):
        if account.recovery_hash and check_password(code, account.recovery_hash):
            account.recovery_hash = ""
            account.save(update_fields=["recovery_hash"])
            device.throttle_reset()
            return device.pk
        device.throttle_increment()
    elif len(code) == 6 and code.isascii() and code.isdecimal():
        if device.verify_token(code):
            return device.pk
    return None
