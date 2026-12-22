from django.contrib.auth.models import AbstractUser
from django.db import models, transaction
import secrets


def generate_barcode_token():
    """Return a compact, collision-resistant token suitable for barcode encoding."""
    return f"SCH-{secrets.token_hex(12).upper()}"

class User(AbstractUser):
    # Define the RBAC roles for the system
    ROLE_CHOICES = (
        ('SUPER_ADMIN', 'Super Administrator'),
        ('PRINCIPAL', 'Principal/Head of School'),
        ('TEACHER', 'Teacher'),
        ('ACCOUNTANT', 'Accountant'),
        ('HR', 'HR Officer'),
        ('STUDENT', 'Student'),
        ('PARENT', 'Parent/Guardian'),
    )
    
    role = models.CharField(max_length=20, choices=ROLE_CHOICES, default='STUDENT')
    
    recovery_hash = models.CharField(max_length=128, blank=True, editable=False)
    digital_token = models.CharField(max_length=28, blank=True, null=True, unique=True, editable=False)

    @transaction.atomic
    def save(self, *args, **kwargs):
        creating = self._state.adding
        if creating:
            self.digital_token = self.digital_token or generate_barcode_token()
        elif kwargs.get("update_fields") is None or "digital_token" in kwargs["update_fields"]:
            # A stale profile form must never undo revocation or replacement.
            self.digital_token = User.objects.select_for_update().get(pk=self.pk).digital_token
        super().save(*args, **kwargs)
        if creating:
            SchoolCard.objects.create(holder=self, token=self.digital_token)

    def has_role(self, *roles):
        return self.role in roles

    def __str__(self):
        return f"{self.username} ({self.get_role_display()})"

class SchoolCard(models.Model):
    holder = models.ForeignKey(User, on_delete=models.CASCADE, related_name="cards")
    token = models.CharField(max_length=28, unique=True, editable=False)
    issued_at = models.DateTimeField(auto_now_add=True)
    retired_at = models.DateTimeField(null=True, blank=True)
    reason = models.CharField(max_length=16, blank=True)
    print_count = models.PositiveIntegerField(default=0)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["holder"], condition=models.Q(retired_at=None),
                                    name="one_live_card_per_holder")
        ]


class PendingEnrollment(models.Model):
    """One-time migration roster. Never created by login or account provisioning."""
    user = models.OneToOneField(User, on_delete=models.CASCADE, primary_key=True)
    role = models.CharField(max_length=20)
    is_staff = models.BooleanField()
    is_superuser = models.BooleanField()
