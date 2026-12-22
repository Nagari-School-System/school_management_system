from django.db.models.signals import post_save
from django.dispatch import receiver
from django_otp.plugins.otp_totp.models import TOTPDevice

from .models import PendingEnrollment, User


@receiver(post_save, sender=TOTPDevice)
def finish_enrollment(sender, instance, using, **kwargs):
    if instance.confirmed:
        PendingEnrollment.objects.using(using).filter(user_id=instance.user_id).delete()


@receiver(post_save, sender=User)
def end_transition_on_change(sender, instance, using, created, **kwargs):
    if created:
        return
    pending = PendingEnrollment.objects.using(using).filter(user_id=instance.pk)
    if instance.is_active:
        pending = pending.exclude(role=instance.role, is_staff=instance.is_staff,
                                  is_superuser=instance.is_superuser)
    pending.delete()
