from django_otp.oath import totp
from django_otp.plugins.otp_totp.models import TOTPDevice


def fixture_code(user):
    device = TOTPDevice.objects.create(user=user, name="fixture")
    return f"{totp(device.bin_key):06d}"
