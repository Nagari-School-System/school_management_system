import logging
import os

from django.db import transaction
from django.contrib.auth import get_user_model


from django.db.models import Q
from django.db.models.signals import post_delete, post_save, pre_delete, pre_save
from django.dispatch import receiver

from .audit import actor
from .models import (
    ParentStudent, StaffAttendance,
    Announcement, Assessment, AttendanceRecord, DisciplinaryIncident, Enrollment, Grade,
    Invoice, LeaveRequest, LibraryLoan, MedicalRecord, Notification, Payment, ReportCard,
    SchoolClass, StockTransaction, Subject, SubjectAssignment, TeacherUnavailablePeriod,
    TimetableEntry, TimetablePeriod,
)

AUDITED_MODELS = (
    get_user_model(), ParentStudent, SubjectAssignment, StaffAttendance,
    Announcement, Assessment, AttendanceRecord, DisciplinaryIncident, Enrollment, Grade,
    Invoice, LeaveRequest, LibraryLoan, MedicalRecord, Payment, ReportCard,
    StockTransaction, TimetableEntry,
)


@receiver(pre_save)
def capture_previous(sender, instance, **kwargs):
    if sender in AUDITED_MODELS:
        instance._before = sender.objects.filter(pk=instance.pk).first() if instance.pk else None


def changes(instance, before, after, fields=None):
    result = {}
    for field in instance._meta.concrete_fields:
        if field.primary_key or field.name in {"updated_at", "created_at", "last_login"}:
            continue
        if fields and field.name not in fields and field.attname not in fields:
            continue
        old = getattr(before, field.attname, None)
        new = getattr(after, field.attname, None)
        if old != new:
            if field.name in {"role", "is_active", "is_staff", "is_superuser", "published"}:
                result[field.name] = {"before": old, "after": new}
            else:
                result[field.name] = "[redacted]"
    return result


@receiver(post_save)
def audit_save(sender, instance, created, **kwargs):
    if sender not in AUDITED_MODELS:
        return
    delta = changes(instance, getattr(instance, "_before", None), instance, kwargs.get("update_fields"))
    if not created and not delta:
        return
    from .models import AuditLog

    AuditLog.objects.create(
        actor=actor(),
        action="CREATE" if created else "UPDATE",
        model_name=sender.__name__,
        object_id=str(instance.pk),
        details={"source": "model_signal", "changes": delta},
    )


@receiver(post_delete)
def audit_delete(sender, instance, **kwargs):
    if sender not in AUDITED_MODELS:
        return
    from .models import AuditLog

    AuditLog.objects.create(
        actor=actor(),
        action="DELETE",
        model_name=sender.__name__,
        object_id=str(instance.pk),
        details={"source": "model_signal", "changes": changes(instance, instance, None)},
    )


# --------------------------------------------------------------------------
# Notify guardians when a student is marked ABSENT.
# Reads Twilio/SendGrid config straight from the environment - nothing to
# add to settings.py. Both channels are attempted independently; either,
# both, or neither may be configured and it degrades gracefully.
# --------------------------------------------------------------------------

logger = logging.getLogger(__name__)


def _send_absence_sms(phone_number, message):
    account_sid = os.environ.get("TWILIO_ACCOUNT_SID")
    auth_token = os.environ.get("TWILIO_AUTH_TOKEN")
    from_number = os.environ.get("TWILIO_FROM_NUMBER")
    if not (account_sid and auth_token and from_number and phone_number):
        return False
    try:
        from twilio.rest import Client

        Client(account_sid, auth_token).messages.create(body=message, from_=from_number, to=phone_number)
        return True
    except Exception:
        logger.exception("Twilio SMS failed for %s", phone_number)
        return False


def _send_absence_email(to_email, subject, message):
    api_key = os.environ.get("SENDGRID_API_KEY")
    from_email = os.environ.get("SENDGRID_FROM_EMAIL")
    if not (api_key and from_email and to_email):
        return False
    try:
        from sendgrid import SendGridAPIClient
        from sendgrid.helpers.mail import Mail

        mail = Mail(from_email=from_email, to_emails=to_email, subject=subject, plain_text_content=message)
        SendGridAPIClient(api_key).send(mail)
        return True
    except Exception:
        logger.exception("SendGrid email failed for %s", to_email)
        return False


def _dispatch_absence_alert(record_id):
    from .models import AttendanceRecord, Notification

    try:
        record = AttendanceRecord.objects.select_related("student__user").get(pk=record_id)
    except AttendanceRecord.DoesNotExist:
        return
    if record.status != "ABSENT":
        return  # could have been corrected before the transaction committed

    student = record.student
    student_name = student.user.get_full_name() or student.user.username
    message = f"{student_name} ({student.admission_number}) was marked ABSENT on {record.date.isoformat()}."

    # Idempotent: the message is fully determined by (student, date), so if
    # it's already been logged, this exact absence has already been alerted -
    # safe against the record being re-saved (e.g. a note added later).
    if Notification.objects.filter(recipient=student.user, body=message).exists():
        return

    sent_sms = _send_absence_sms(student.guardian_phone, message) if student.guardian_phone else False

    primary_link = (
        student.parent_relationships.filter(is_primary=True).select_related("parent__user").first()
        or student.parent_relationships.select_related("parent__user").first()
    )
    parent_email = primary_link.parent.user.email if primary_link and primary_link.parent.user.email else None
    sent_email = _send_absence_email(parent_email, "Absence alert", message) if parent_email else False

    if sent_sms or sent_email:
        Notification.objects.create(
            recipient=student.user,
            title="Absence alert sent",
            body=message,
            channel="SMS" if sent_sms else "EMAIL",
        )


@receiver(post_save, sender=AttendanceRecord)
def notify_guardians_on_absence(sender, instance, created, **kwargs):
    if instance.status != "ABSENT":
        return

    # Only fire once the DB transaction actually commits, so a record that
    # gets rolled back never triggers a real text/email. The idempotency
    # check itself lives in _dispatch_absence_alert (see there for why).
    transaction.on_commit(lambda: _dispatch_absence_alert(instance.pk))


# --------------------------------------------------------------------------
# Timetable impact notifications
# --------------------------------------------------------------------------

def _notify_schedule_review(term_ids, reason):
    term_ids = {term_id for term_id in term_ids if term_id}
    if not term_ids:
        return
    affected = TimetableEntry.objects.filter(term_id__in=term_ids).count()
    if not affected:
        return
    User = get_user_model()
    recipients = User.objects.filter(is_active=True, role__in=("SUPER_ADMIN", "PRINCIPAL"))
    Notification.objects.bulk_create(
        [
            Notification(
                recipient=user,
                title="Timetable review needed",
                body=f"{reason} This change may affect {affected} timetable lesson(s). Review or regenerate the affected timetable.",
                channel="IN_APP",
            )
            for user in recipients
        ]
    )


def _assignment_state(assignment):
    return {
        "term_id": assignment.term_id,
        "teacher_id": assignment.teacher_id,
        "subject_id": assignment.subject_id,
        "school_class_id": assignment.school_class_id,
    }


@receiver(pre_save, sender=SubjectAssignment)
def remember_old_assignment(sender, instance, **kwargs):
    instance._old_timetable_state = None
    if instance.pk:
        old = sender.objects.filter(pk=instance.pk).first()
        if old:
            instance._old_timetable_state = _assignment_state(old)


@receiver(pre_delete, sender=SubjectAssignment)
def remember_deleted_assignment(sender, instance, **kwargs):
    instance._old_timetable_state = _assignment_state(instance)


@receiver(post_save, sender=SubjectAssignment)
@receiver(post_delete, sender=SubjectAssignment)
def notify_assignment_change(sender, instance, **kwargs):
    old = getattr(instance, "_old_timetable_state", None) or {}
    state = _assignment_state(instance)
    term_ids = {old.get("term_id"), state["term_id"]}
    relevant = Q()
    for values in (old, state):
        if values:
            relevant |= Q(
                term_id=values["term_id"],
                teacher_id=values["teacher_id"],
                subject_id=values["subject_id"],
                school_class_id=values["school_class_id"],
            )
    count = TimetableEntry.objects.filter(relevant).count() if relevant else 0
    if count:
        _notify_schedule_review(term_ids, "A teacher subject assignment changed.")


def _notify_resource_change(filter_kwargs, reason):
    entries = TimetableEntry.objects.filter(**filter_kwargs)
    term_ids = set(entries.values_list("term_id", flat=True).distinct())
    if term_ids:
        _notify_schedule_review(term_ids, reason)


@receiver(post_save, sender=Subject)
def notify_subject_change(sender, instance, created, **kwargs):
    if not created:
        _notify_resource_change({"subject_id": instance.pk}, "A subject definition changed.")


@receiver(post_save, sender=SchoolClass)
def notify_class_change(sender, instance, created, **kwargs):
    if not created:
        _notify_resource_change({"school_class_id": instance.pk}, "A class structure changed.")


@receiver(pre_save, sender=TimetablePeriod)
def remember_old_timetable_period(sender, instance, **kwargs):
    instance._old_timetable_period_state = None
    if instance.pk:
        instance._old_timetable_period_state = sender.objects.filter(pk=instance.pk).values(
            "number", "label", "start_time", "end_time", "period_type"
        ).first()


@receiver(post_save, sender=TimetablePeriod)
def notify_school_schedule_change(sender, instance, created, **kwargs):
    new_state = {
        "number": instance.number,
        "label": instance.label,
        "start_time": instance.start_time,
        "end_time": instance.end_time,
        "period_type": instance.period_type,
    }
    if not created and getattr(instance, "_old_timetable_period_state", None) == new_state:
        return
    terms = TimetableEntry.objects.order_by().values_list("term_id", flat=True).distinct()
    _notify_schedule_review(terms, "A school day period or break changed.")


@receiver(post_delete, sender=TimetablePeriod)
def notify_school_schedule_delete(sender, instance, **kwargs):
    terms = TimetableEntry.objects.order_by().values_list("term_id", flat=True).distinct()
    _notify_schedule_review(terms, "A school day period or break was removed.")


@receiver(pre_save, sender=TeacherUnavailablePeriod)
def remember_old_teacher_availability(sender, instance, **kwargs):
    instance._old_teacher_availability = None
    if instance.pk:
        old = sender.objects.filter(pk=instance.pk).first()
        if old:
            instance._old_teacher_availability = (old.teacher_id, old.period_id, old.weekday)


@receiver(pre_delete, sender=TeacherUnavailablePeriod)
def remember_deleted_teacher_availability(sender, instance, **kwargs):
    instance._old_teacher_availability = (instance.teacher_id, instance.period_id, instance.weekday)


@receiver(post_save, sender=TeacherUnavailablePeriod)
@receiver(post_delete, sender=TeacherUnavailablePeriod)
def notify_teacher_availability_change(sender, instance, **kwargs):
    current = (instance.teacher_id, instance.period_id, instance.weekday)
    candidates = {current}
    old = getattr(instance, "_old_teacher_availability", None)
    if old:
        candidates.add(old)
    affected = Q()
    for teacher_id, period_id, weekday in candidates:
        affected |= Q(teacher_id=teacher_id, period_id=period_id, weekday=weekday)
    entries = TimetableEntry.objects.filter(affected)
    term_ids = set(entries.values_list("term_id", flat=True).distinct())
    if term_ids:
        _notify_schedule_review(term_ids, "A teacher's period availability changed.")
