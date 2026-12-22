from threading import Lock

from barcode import Code128
from barcode.writer import ImageWriter
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import connection, transaction
from django.db.models import F
from django.http import HttpResponse
from django.utils import timezone

from school.models import AuditLog
from .models import SchoolCard, User, generate_barcode_token


# SQLite lacks row locks. Serialize local development writes within the process.
_sqlite_lock = Lock()


def card_action(actor, holder_id, expected_id, operation):
    if connection.vendor == "sqlite":
        with _sqlite_lock:
            return _change(actor, holder_id, expected_id, operation)
    return _change(actor, holder_id, expected_id, operation)


@transaction.atomic
def _change(actor, holder_id, expected_id, operation):
    if not actor.is_active or not actor.is_staff or not (
        actor.is_superuser or (actor.has_role("SUPER_ADMIN", "PRINCIPAL") and actor.has_perm("accounts.change_user"))
    ):
        raise PermissionDenied
    if operation not in {"issue", "print", "replace", "revoke"}:
        raise ValidationError("Unsupported card action.")
    holder = User.objects.select_for_update().get(pk=holder_id)
    if not (hasattr(holder, "student_profile") or hasattr(holder, "staff_profile")):
        raise ValidationError("Link a student or staff profile first.")
    if not holder.is_active and operation != "revoke":
        raise ValidationError("Account is inactive.")
    card = holder.cards.filter(retired_at=None).first()
    if (card.pk if card else 0) != expected_id or bool(card) == (operation == "issue"):
        raise ValidationError("Card changed. Refresh before continuing.")

    response = None
    if operation == "print":
        image = Code128(card.token, writer=ImageWriter()).render(
            {"module_width": 0.25, "module_height": 16, "write_text": False, "dpi": 300}
        )
        response = HttpResponse(content_type="image/png")
        response["Content-Disposition"] = f'inline; filename="card-{card.pk}.png"'
        response["Cache-Control"] = "private, no-store"
        image.save(response, format="PNG")
        SchoolCard.objects.filter(pk=card.pk).update(print_count=F("print_count") + 1)
    else:
        if card:
            card.retired_at = timezone.now()
            card.reason = operation
            card.save(update_fields=["retired_at", "reason"])
        token = None
        if operation != "revoke":
            token = generate_barcode_token()
            card = SchoolCard.objects.create(holder=holder, token=token)
        User.objects.filter(pk=holder.pk).update(digital_token=token)
    AuditLog.objects.create(actor=actor, action="UPDATE", model_name="SchoolCard",
                            object_id=str(card.pk), details={"operation": operation, "holder_id": holder.pk})
    return response
