import json
from datetime import timedelta
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

from django.core import signing
from django.core.exceptions import ValidationError
from django.db import transaction
from django.http import JsonResponse
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_POST

from accounts.authentication import jwt_role_required
from accounts.models import SchoolCard, User
from school.models import AttendanceRecord, AuditLog, Notification, ParentStudent, StaffAttendance
from school.services import process_barcode_scan
from .models import Arrival, Collector, Departure

LOCAL = ZoneInfo("Africa/Lagos")


@transaction.atomic
def arrival(token, payload):
    device = str(payload.get("device_id", ""))[:100]
    event_id = UUID(str(payload.get("event_id", uuid4())))
    now = timezone.now()
    occurred = now
    if "occurred" in payload:
        occurred = parse_datetime(payload["occurred"])
        if not occurred or timezone.is_naive(occurred) or not device or not payload.get("event_id"):
            raise ValidationError("Device, event ID and offset-aware timestamp required.")
        if not -timedelta(minutes=1) <= now - occurred <= timedelta(hours=12):
            raise ValidationError("Timestamp outside the sync window.")
    holder = User.objects.select_for_update().filter(digital_token=token, is_active=True).first()
    if not holder:
        raise ValidationError("Unknown or inactive barcode token.")
    card = SchoolCard.objects.filter(holder=holder, token=token, retired_at=None).first()
    if not card:
        raise ValidationError("Inactive card.")
    event, new = Arrival.objects.get_or_create(
        event_id=event_id, defaults=dict(card=card, device=device, occurred=occurred),
    )
    if not new and (event.card_id != card.pk or event.device != device or
                    ("occurred" in payload and event.occurred != occurred)):
        raise ValidationError("Conflicting event. Reconcile manually.")
    result = process_barcode_scan(token, device, event.occurred.astimezone(LOCAL), arrival_only=True)
    if new:
        if result["type"] == "student":
            event.student_record_id = result["record_id"]
        else:
            event.staff_record_id = result["record_id"]
        event.save()
    return result


@csrf_exempt
@require_POST
@jwt_role_required("SUPER_ADMIN", "PRINCIPAL")
@transaction.atomic
def release(request):
    from django.conf import settings
    if not settings.GATE_RELEASE_ENABLED:
        return JsonResponse({"error": "Digital departure is disabled."}, status=403)
    try:
        data = json.loads(request.body)
        record = AttendanceRecord.objects.select_for_update().get(
            pk=int(data["record"]), date=timezone.localdate(timezone=LOCAL), status__in=["PRESENT", "LATE"]
        )
        collector = Collector.objects.select_for_update().get(
            pk=int(data["collector"]), student=record.student, active=True
        )
    except (ValueError, KeyError, TypeError, AttendanceRecord.DoesNotExist, Collector.DoesNotExist):
        return JsonResponse({"error": "Check attendance and collector authorisation."}, status=403)
    if Departure.objects.filter(record=record).exists():
        return JsonResponse({"error": "Already released."}, status=409)
    binding = [record.pk, collector.pk, request.user.pk]
    if data.get("action") == "verify":
        return JsonResponse({"collector": collector.label, "proof": signing.dumps(binding, salt="release")})
    try:
        valid = signing.loads(str(data.get("proof", "")), salt="release", max_age=60) == binding
    except signing.BadSignature:
        valid = False
    reason = data.get("reason")
    if not valid or data.get("checked") is not True or not isinstance(reason, str) or not reason.strip():
        return JsonResponse({"error": "Live verification, identity check and reason required."}, status=403)
    departure = Departure.objects.create(record=record, collector=collector, approved_by=request.user,
                                         reason=reason.strip()[:200])
    AuditLog.objects.create(actor=request.user, action="CREATE", model_name="Departure",
                            object_id=str(departure.pk), details={"reason": "[redacted]"})
    for link in ParentStudent.objects.filter(student=record.student, parent__user__is_active=True):
        Notification.objects.create(recipient=link.parent.user, title="Departure confirmed",
                                    body=f"Staff confirmed collection at {departure.occurred.astimezone(LOCAL):%H:%M}.")
    return JsonResponse({"departure": departure.pk}, status=201)


@csrf_exempt
@require_POST
@jwt_role_required("SUPER_ADMIN", "PRINCIPAL")
@transaction.atomic
def staff_exit(request):
    now = timezone.localtime(timezone=LOCAL)
    try:
        data = json.loads(request.body)
        record = StaffAttendance.objects.select_for_update().get(
            staff__user__digital_token=data["barcode_token"], staff__user__is_active=True,
            staff__user__cards__token=data["barcode_token"], staff__user__cards__retired_at=None,
            date=now.date(), clock_in__isnull=False,
        )
    except (KeyError, ValueError, TypeError, StaffAttendance.DoesNotExist):
        return JsonResponse({"error": "Active staff arrival required."}, status=403)
    if not record.clock_out:
        if now.time() < record.clock_in:
            return JsonResponse({"error": "Review arrival time."}, status=409)
        record.clock_out = now.time()
        record.duration_worked = now - now.replace(hour=record.clock_in.hour, minute=record.clock_in.minute,
                                                   second=record.clock_in.second, microsecond=record.clock_in.microsecond)
        record.save()
    return JsonResponse({"record": record.pk, "clock_out": record.clock_out})
