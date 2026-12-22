import csv
import json
import hmac
from datetime import date

from django.conf import settings
from django.db.models import F, Q
from django.db.models.functions import Greatest, Least
from django.http import HttpResponse, JsonResponse
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction

from accounts.authentication import get_jwt_user, jwt_login_required, jwt_role_required
from .publication import released_grades
from .models import (
    Announcement,
    AuditLog,
    AttendanceRecord,
    ExamCandidate,
    ExamPaper,
    Grade,
    Invoice,
    LibraryLoan,
    Notification,
    ParentStudent,
    ParentNotificationPreference,
    Room,
    ReportCard,
    SchoolClass,
    StaffProfile,
    Subject,
    StudentProfile,
    StudentTransport,
    Term,
    TimetableEntry,
    TimetablePeriod,
)
from .scheduling import allocate_exam_seating, generate_timetable, suggest_available_periods
from gate.views import arrival
from .services import record_attendance

STAFF_ROLES = ("SUPER_ADMIN", "PRINCIPAL", "TEACHER", "ACCOUNTANT", "HR")
SCHOOL_LEADS = ("SUPER_ADMIN", "PRINCIPAL")


def _parse_date(value):
    return date.fromisoformat(value) if value else date.today()


def visible_students(user):
    students = StudentProfile.objects.all()
    if user.has_role(*SCHOOL_LEADS):
        return students
    if user.has_role("STUDENT"):
        return students.filter(user=user)
    if user.has_role("PARENT"):
        return students.filter(parents__user=user)
    if user.has_role("TEACHER"):
        today = timezone.localdate()
        return students.filter(
            school_class__subject_assignments__teacher__user=user,
            school_class__subject_assignments__term__start_date__lte=today,
            school_class__subject_assignments__term__end_date__gte=today,
        ).distinct()
    return students.none()


def scoped_candidates(user):
    candidates = ExamCandidate.objects.all()
    if user.has_role("TEACHER"):
        return candidates.filter(
            student__school_class__subject_assignments__teacher__user=user,
            student__school_class__subject_assignments__term=F("paper__examination__term"),
            student__school_class__subject_assignments__subject=F("paper__subject"),
        ).distinct()
    return candidates.filter(student__in=visible_students(user))


def api_health(request):
    return JsonResponse({"service": "school-management", "status": "ok"})


@csrf_exempt
@require_http_methods(["POST"])
def barcode_scan_api(request):
    # Trusted hardware can use a device key; the staff web scanner uses JWT.
    configured_key = getattr(settings, "BARCODE_SCANNER_API_KEY", "")
    supplied_key = request.headers.get("X-Scanner-API-Key", "")
    device_authenticated = bool(configured_key and hmac.compare_digest(supplied_key, configured_key))
    if not device_authenticated:
        user = get_jwt_user(request)
        if user is None:
            return JsonResponse({"error": "Valid staff credentials are required."}, status=401)
        if not user.has_role(*SCHOOL_LEADS, "TEACHER"):
            return JsonResponse({"error": "Only staff can record attendance scans."}, status=403)
        request.user = user
    try:
        payload = json.loads(request.body or "{}")
        if payload.get("format", "barcode") not in ("barcode", "code128"):
            return JsonResponse({"error": "Only barcodes are enabled."}, status=400)
        token = payload["barcode_token"]
        if not isinstance(token, str) or not token.strip():
            return JsonResponse({"error": "barcode_token must be a non-empty string."}, status=400)
        if not device_authenticated and user.has_role("TEACHER"):
            if not visible_students(user).filter(user__digital_token=token.strip()).exists():
                return JsonResponse({"error": "Outside your assigned classes."}, status=403)
        result = arrival(token.strip(), payload)
        return JsonResponse(result, status=201 if result["created"] else 200)
    except (KeyError, ValueError, ValidationError, TypeError) as error:
        return JsonResponse({"error": str(error)}, status=400)


@csrf_exempt
@require_http_methods(["GET", "POST"])
@jwt_login_required
def attendance_api(request):
    if request.method == "GET":
        students = visible_students(request.user)
        requested_student = request.GET.get("student")
        if requested_student:
            if not requested_student.isdecimal() or not students.filter(pk=requested_student).exists():
                return JsonResponse({"error": "Student unavailable."}, status=403)
            students = students.filter(pk=requested_student)
        records = AttendanceRecord.objects.filter(student__in=students)
        if request.user.has_role("TEACHER"):
            today = timezone.localdate()
            records = records.filter(
                student__school_class__subject_assignments__teacher__user=request.user,
                student__school_class__subject_assignments__term__start_date__lte=Least(F("date"), today),
                student__school_class__subject_assignments__term__end_date__gte=Greatest(F("date"), today),
            ).distinct()
        if request.GET.get("date"):
            try:
                records = records.filter(date=_parse_date(request.GET["date"]))
            except ValueError:
                return JsonResponse({"error": "Invalid date."}, status=400)
        if request.GET.get("format") == "csv":
            response = HttpResponse(content_type="text/csv")
            response["Content-Disposition"] = 'attachment; filename="attendance.csv"'
            writer = csv.writer(response)
            writer.writerow(["student_id", "date", "status"])
            for student_id, day, status in records.values_list("student_id", "date", "status").iterator():
                writer.writerow([student_id, day, status if status in dict(AttendanceRecord.STATUS_CHOICES) else ""])
            return response
        return JsonResponse(
            {
                "results": [
                    {
                        "id": record.id,
                        "student": record.student_id,
                        "date": record.date.isoformat(),
                        "status": record.status,
                        "method": record.method,
                        "notes": record.notes if request.user.has_role(*STAFF_ROLES) else "",
                    }
                    for record in records[:500]
                ]
            }
        )
    if not request.user.has_role(*SCHOOL_LEADS, "TEACHER"):
        return JsonResponse({"error": "Only staff can record manual attendance overrides."}, status=403)
    try:
        payload = json.loads(request.body or "{}")
        student = visible_students(request.user).get(pk=payload["student_id"])
        day = _parse_date(payload.get("date"))
        if request.user.has_role("TEACHER") and not student.school_class.subject_assignments.filter(
            teacher__user=request.user,
            term__start_date__lte=min(day, timezone.localdate()),
            term__end_date__gte=max(day, timezone.localdate()),
        ).exists():
            return JsonResponse({"error": "Outside the assigned term."}, status=403)
        record = record_attendance(
            student,
            day,
            payload.get("status", "PRESENT"),
            request.user,
            payload.get("method", "MANUAL"),
            payload.get("notes", ""),
        )
        return JsonResponse({"id": record.id, "status": record.status}, status=201)
    except (KeyError, ValueError, StudentProfile.DoesNotExist) as error:
        return JsonResponse({"error": str(error)}, status=400)


@csrf_exempt
@require_http_methods(["GET", "POST"])
@jwt_login_required
def attendance_review_api(request):
    if not request.user.has_role(*SCHOOL_LEADS, "TEACHER"):
        return JsonResponse({"error": "Only teaching staff can review attendance."}, status=403)
    visible = AttendanceRecord.objects.filter(student__in=visible_students(request.user))
    if request.user.has_role("TEACHER"):
        today = timezone.localdate()
        visible = visible.filter(
            student__school_class__subject_assignments__teacher__user=request.user,
            student__school_class__subject_assignments__term__start_date__lte=Least(F("date"), today),
            student__school_class__subject_assignments__term__end_date__gte=Greatest(F("date"), today),
        ).distinct()
    if request.method == "GET":
        records = visible.select_related("student__user", "recorded_by").order_by("-date", "student__admission_number")
        if request.GET.get("date"):
            records = records.filter(date=_parse_date(request.GET["date"]))
        if request.GET.get("status") in {"PRESENT", "ABSENT", "LATE", "EXCUSED"}:
            records = records.filter(status=request.GET["status"])
        return JsonResponse({"results": [{
            "id": item.id, "student_id": item.student_id, "student": item.student.user.get_full_name() or item.student.user.username,
            "admission_number": item.student.admission_number, "date": item.date.isoformat(), "status": item.status,
            "method": item.method, "notes": item.notes, "recorded_by": item.recorded_by.get_full_name() if item.recorded_by else None,
        } for item in records[:500]]})
    try:
        payload = json.loads(request.body or "{}")
        record = visible.get(pk=int(payload.get("record_id")))
        status = str(payload.get("status", record.status)).upper()
        if status not in {"PRESENT", "ABSENT", "LATE", "EXCUSED"}:
            raise ValueError
    except (AttendanceRecord.DoesNotExist, KeyError, TypeError, ValueError, json.JSONDecodeError):
        return JsonResponse({"error": "A valid record_id and attendance status are required."}, status=400)
    if status == "ABSENT" and not str(payload.get("notes") or "").strip():
        return JsonResponse({"error": "An absence reason is required."}, status=400)
    record.status = status
    record.notes = str(payload.get("notes", ""))[:255]
    record.recorded_by = request.user
    record.save(update_fields=["status", "notes", "recorded_by", "updated_at"])
    AuditLog.objects.create(actor=request.user, action="UPDATE", model_name="AttendanceRecord", object_id=str(record.id), details={"status": status, "notes": "[redacted]"})
    if status in {"ABSENT", "LATE", "EXCUSED"}:
        for relation in ParentStudent.objects.filter(student=record.student).select_related("parent__user"):
            parent = relation.parent.user
            preferences = ParentNotificationPreference.objects.filter(user=parent).first()
            if preferences is None or preferences.attendance:
                Notification.objects.get_or_create(recipient=parent, title="Attendance updated", body=f"{record.student.user.get_full_name() or record.student.user.username}: {status.lower()} on {record.date.isoformat()}.", channel="IN_APP:ATTENDANCE")
    return JsonResponse({"id": record.id, "status": record.status, "notes": record.notes})


def _schedule_version(entries):
    import hashlib
    stamps = sorted((row.pk, row.updated_at.isoformat()) for row in entries)
    return hashlib.sha256(json.dumps(stamps).encode()).hexdigest()


@jwt_login_required
@transaction.atomic
def timetable_api(request, term_id):
    if request.user.has_role(*SCHOOL_LEADS):
        Term.objects.select_for_update().filter(pk=term_id).first()
    entries = TimetableEntry.objects.filter(term_id=term_id).select_related("subject", "school_class", "teacher__user")
    if request.user.has_role("PARENT", "STUDENT"):
        entries = entries.filter(published=True)
    school_class = request.GET.get("class")
    if not request.user.has_role(*SCHOOL_LEADS):
        class_ids = []
        if request.user.has_role("TEACHER"):
            class_ids = SchoolClass.objects.filter(
                subject_assignments__teacher__user=request.user, subject_assignments__term_id=term_id
            ).values_list("pk", flat=True)
        if request.user.has_role("STUDENT") and hasattr(request.user, "student_profile"):
            class_ids = [request.user.student_profile.school_class_id]
        elif request.user.has_role("PARENT") and hasattr(request.user, "parent_profile"):
            class_ids = list(
                request.user.parent_profile.students.values_list("school_class_id", flat=True).distinct()
            )
        if school_class and str(school_class) not in {str(class_id) for class_id in class_ids}:
            return JsonResponse({"error": "You cannot view this class timetable."}, status=403)
        entries = entries.filter(school_class_id__in=class_ids)
    if school_class:
        entries = entries.filter(school_class_id=school_class)
    if request.user.has_role(*STAFF_ROLES):
        if request.GET.get("teacher"):
            entries = entries.filter(teacher_id=request.GET["teacher"])
        if request.GET.get("room"):
            entries = entries.filter(room_id=request.GET["room"])
    return JsonResponse(
        {
            "term": term_id,
            "version": _schedule_version(TimetableEntry.objects.filter(term_id=term_id))
            if request.user.has_role(*SCHOOL_LEADS) else None,
            "periods": [
                {
                    "id": period.id,
                    "number": period.number,
                    "label": period.label,
                    "type": period.period_type,
                    "start": period.start_time.isoformat(),
                    "end": period.end_time.isoformat(),
                }
                for period in TimetablePeriod.objects.order_by("number")
            ],
            "results": [
                {
                    "id": entry.id,
                    "weekday": entry.weekday,
                    "start": entry.start_time.isoformat(),
                    "end": entry.end_time.isoformat(),
                    "subject": entry.subject.name,
                    "class": str(entry.school_class),
                    "class_id": entry.school_class_id,
                    "teacher": entry.teacher.user.get_full_name() or entry.teacher.user.username,
                    "teacher_id": entry.teacher_id,
                    "room": entry.room.name if entry.room_id else None,
                    "room_id": entry.room_id,
                    "entry_id": entry.id,
                    "locked": entry.locked,
                    "published": entry.published,
                    "updated_at": entry.updated_at.isoformat(),
                    "publication_version": entry.publication_version,
                }
                for entry in entries
            ],
        }
    )


@jwt_login_required
def student_portal_api(request, student_id):
    try:
        student = StudentProfile.objects.select_related("user", "school_class").get(pk=student_id)
    except StudentProfile.DoesNotExist:
        return JsonResponse({"error": "Unknown student."}, status=404)
    if request.user.has_role("TEACHER") or not visible_students(request.user).filter(pk=student.pk).exists():
        return JsonResponse({"error": "You cannot view this student's portal."}, status=403)
    attendance = AttendanceRecord.objects.filter(student=student)
    loans = LibraryLoan.objects.filter(borrower=student.user).select_related("book").order_by("-borrowed_at")[:10]
    transport = StudentTransport.objects.filter(student=student, active=True).select_related("route").first()
    return JsonResponse(
        {
            "student": {
                "id": student.id,
                "name": student.user.get_full_name() or student.user.username,
                "admission_number": student.admission_number,
                "class": str(student.school_class),
            },
            "attendance": {
                "present": attendance.filter(status="PRESENT").count(),
                "absent": attendance.filter(status="ABSENT").count(),
                "late": attendance.filter(status="LATE").count(),
                "excused": attendance.filter(status="EXCUSED").count(),
            },
            "invoices": list(
                Invoice.objects.filter(student=student).values("number", "total", "status", "due_date")
            ),
            "grades": released_grades(student),
            "library_loans": [
                {"title": loan.book.title, "due_date": loan.due_date.isoformat(), "status": loan.status}
                for loan in loans
            ],
            "transport": {"route": transport.route.name, "pickup_stop": transport.pickup_stop} if transport else None,
        }
    )


@jwt_login_required
def terms_api(request):
    terms = Term.objects.select_related("session").order_by("-session__start_date", "number")
    return JsonResponse(
        {"results": [{"id": term.id, "name": str(term), "session": term.session.name} for term in terms]}
    )


@jwt_login_required
def classes_api(request):
    classes = SchoolClass.objects.order_by("name", "arm")
    if request.user.has_role("STUDENT") and hasattr(request.user, "student_profile"):
        classes = classes.filter(pk=request.user.student_profile.school_class_id)
    elif request.user.has_role("PARENT") and hasattr(request.user, "parent_profile"):
        classes = classes.filter(pk__in=request.user.parent_profile.students.values("school_class_id"))
    elif request.user.has_role("TEACHER"):
        classes = classes.filter(subject_assignments__teacher__user=request.user).distinct()
    elif not request.user.has_role(*SCHOOL_LEADS):
        classes = classes.none()
    return JsonResponse({"results": [{"id": cls.id, "name": str(cls)} for cls in classes]})


@jwt_login_required
def rooms_api(request):
    rooms = Room.objects.order_by("name")
    return JsonResponse(
        {"results": [{"id": room.id, "name": room.name, "capacity": room.capacity} for room in rooms]}
    )


@jwt_login_required
def exam_papers_api(request):
    if request.user.has_role("STUDENT", "PARENT"):
        from examplan.views import family
        return family(request)
    staff_view = request.user.has_role(*SCHOOL_LEADS)
    candidates = scoped_candidates(request.user)
    papers = ExamPaper.objects.select_related("subject", "examination", "room").order_by("-exam_date")
    if not staff_view:
        papers = papers.filter(pk__in=candidates.values("paper_id")).distinct()
    return JsonResponse(
        {
            "results": [
                {
                    "id": paper.id,
                    "subject": paper.subject.name,
                    "examination": paper.examination.name,
                    "exam_date": paper.exam_date.isoformat(),
                    "room": paper.room.name,
                    "candidate_count": paper.candidates.count() if staff_view else candidates.filter(paper=paper).count(),
                }
                for paper in papers
            ]
        }
    )


@jwt_login_required
def announcements_api(request):
    now = timezone.now()
    announcements = Announcement.objects.filter(published_at__lte=now).filter(
        Q(expires_at__isnull=True) | Q(expires_at__gt=now)
    )
    if request.user.has_role(*STAFF_ROLES):
        audiences = ("ALL", "STAFF")
    elif request.user.has_role("STUDENT"):
        audiences = ("ALL", "STUDENTS")
    elif request.user.has_role("PARENT"):
        audiences = ("ALL", "PARENTS")
    else:
        audiences = ()
    announcements = announcements.filter(audience__in=audiences).order_by("-published_at", "-created_at")
    return JsonResponse(
        {
            "results": [
                {"id": item.id, "title": item.title, "body": item.body, "audience": item.audience}
                for item in announcements[:100]
            ]
        }
    )


@require_http_methods(["GET"])
@jwt_login_required
def notifications_api(request):
    notifications = Notification.objects.filter(recipient=request.user).order_by("-created_at")[:25]
    return JsonResponse(
        {
            "results": [
                {
                    "id": item.id,
                    "title": item.title,
                    "body": item.body,
                    "created_at": item.created_at.isoformat(),
                    "read": item.read_at is not None,
                }
                for item in notifications
            ]
        }
    )


@csrf_exempt
@require_http_methods(["POST"])
@jwt_login_required
def mark_notification_read_api(request, notification_id):
    updated = Notification.objects.filter(recipient=request.user, pk=notification_id, read_at__isnull=True).update(
        read_at=timezone.now()
    )
    if not updated and not Notification.objects.filter(recipient=request.user, pk=notification_id).exists():
        return JsonResponse({"error": "Notification not found."}, status=404)
    return JsonResponse({"status": "read"})


@csrf_exempt
@require_http_methods(["POST"])
@jwt_role_required(*SCHOOL_LEADS)
def generate_timetable_api(request):
    """POST /api/scheduling/generate-timetable/

    Body: {
      "term_id": 1,
      "room_ids": [1, 2, 3],           # optional, defaults to every Room
      "weekdays": [1, 2, 3, 4, 5],      # optional, 1=Monday .. 5=Friday
      "replace_existing": true         # optional
    }

    Teaching periods and breaks are configured by administrators in Django
    admin under Timetable periods. This endpoint cannot override school hours.
    """
    try:
        payload = json.loads(request.body or "{}")
        if not isinstance(payload, dict):
            return JsonResponse({"error": "Request body must be a JSON object."}, status=400)
        if any(key in payload for key in ("periods_per_day", "period_minutes", "day_start")):
            return JsonResponse(
                {"error": "Configure teaching and break periods in the school schedule before generating."},
                status=400,
            )
        term = Term.objects.get(pk=payload["term_id"])
        kwargs = {}
        if payload.get("room_ids"):
            room_ids = payload["room_ids"]
            if not isinstance(room_ids, list):
                return JsonResponse({"error": "room_ids must be a list."}, status=400)
            kwargs["rooms"] = list(Room.objects.filter(pk__in=room_ids))
            if len(kwargs["rooms"]) != len(set(room_ids)):
                return JsonResponse({"error": "One or more selected classrooms do not exist."}, status=400)
        if payload.get("weekdays"):
            if not isinstance(payload["weekdays"], list):
                return JsonResponse({"error": "weekdays must be a list of weekday numbers."}, status=400)
            kwargs["weekdays"] = tuple(payload["weekdays"])
        if "replace_existing" in payload:
            if not isinstance(payload["replace_existing"], bool):
                return JsonResponse({"error": "replace_existing must be true or false."}, status=400)
            kwargs["replace_existing"] = payload["replace_existing"]

        summary = generate_timetable(term, **kwargs)
        return JsonResponse(summary, status=201)
    except KeyError as error:
        return JsonResponse({"error": f"Missing required field: {error}"}, status=400)
    except Term.DoesNotExist:
        return JsonResponse({"error": "Unknown term_id."}, status=404)
    except ValidationError as error:
        return JsonResponse({"error": str(error)}, status=422)
    except (ValueError, TypeError) as error:
        return JsonResponse({"error": str(error)}, status=400)


@csrf_exempt
@require_http_methods(["POST"])
@jwt_role_required(*SCHOOL_LEADS)
def manual_timetable_entry_api(request):
    """Create a lesson only after checking assignments, availability, and clashes."""
    try:
        payload = json.loads(request.body or "{}")
        if not isinstance(payload, dict):
            return JsonResponse({"error": "Request body must be a JSON object."}, status=400)
        required = ("term_id", "class_id", "subject_id", "teacher_id", "period_id", "weekday")
        if any(key not in payload for key in required):
            return JsonResponse({"error": "term_id, class_id, subject_id, teacher_id, period_id, and weekday are required."}, status=400)
        term = Term.objects.get(pk=payload["term_id"])
        school_class = SchoolClass.objects.get(pk=payload["class_id"])
        subject = Subject.objects.get(pk=payload["subject_id"])
        teacher = StaffProfile.objects.get(pk=payload["teacher_id"])
        period = TimetablePeriod.objects.get(pk=payload["period_id"])
        room = Room.objects.filter(pk=payload.get("room_id")).first() if payload.get("room_id") else None
        if payload.get("room_id") and room is None:
            return JsonResponse({"error": "Unknown classroom."}, status=404)
        weekday = int(payload["weekday"])
        entry = TimetableEntry(
            term=term,
            school_class=school_class,
            subject=subject,
            teacher=teacher,
            room=room,
            period=period,
            weekday=weekday,
            start_time=period.start_time,
            end_time=period.end_time,
        )
        entry.save()
    except (Term.DoesNotExist, SchoolClass.DoesNotExist, Subject.DoesNotExist, StaffProfile.DoesNotExist, TimetablePeriod.DoesNotExist):
        return JsonResponse({"error": "One or more selected scheduling records do not exist."}, status=404)
    except (ValueError, TypeError, json.JSONDecodeError):
        return JsonResponse({"error": "Invalid timetable entry data."}, status=400)
    except ValidationError as error:
        messages = [message for values in getattr(error, "message_dict", {}).values() for message in values]
        if not messages:
            messages = error.messages
        suggestions = suggest_available_periods(term, weekday, school_class, teacher, room)
        return JsonResponse(
            {"error": " ".join(messages), "suggested_periods": suggestions},
            status=409,
        )
    except IntegrityError:
        suggestions = suggest_available_periods(term, weekday, school_class, teacher, room)
        return JsonResponse(
            {
                "error": "A concurrent schedule change occupied this period. Choose an available alternative.",
                "suggested_periods": suggestions,
            },
            status=409,
        )
    return JsonResponse(
        {
            "id": entry.id,
            "weekday": entry.weekday,
            "start": entry.start_time.isoformat(),
            "end": entry.end_time.isoformat(),
            "period": entry.period.label,
            "subject": entry.subject.name,
            "class": str(entry.school_class),
            "teacher": entry.teacher.user.get_full_name() or entry.teacher.user.username,
            "room": entry.room.name if entry.room_id else None,
        },
        status=201,
    )


@csrf_exempt
@require_http_methods(["PATCH"])
@jwt_role_required(*SCHOOL_LEADS)
@transaction.atomic
def edit_timetable_entry_api(request, entry_id):
    try:
        payload = json.loads(request.body or "{}")
        term_id = TimetableEntry.objects.values_list("term_id", flat=True).get(pk=entry_id)
        Term.objects.select_for_update().get(pk=term_id)
        entry = TimetableEntry.objects.select_for_update().get(pk=entry_id)
        if not isinstance(payload, dict):
            return JsonResponse({"error": "Invalid schedule edit."}, status=400)
        expected = payload.get("updated_at")
        if expected != entry.updated_at.isoformat():
            return JsonResponse({"error": "This lesson changed since you opened it. Reload before editing.", "current_updated_at": entry.updated_at.isoformat()}, status=409)
        if set(payload) == {"locked", "updated_at"} and isinstance(payload["locked"], bool):
            entry.locked = payload["locked"]
            entry.save()
            return JsonResponse({"locked": entry.locked, "updated_at": entry.updated_at.isoformat()})
        if entry.locked:
            return JsonResponse({"error": "This lesson is locked and cannot be edited."}, status=409)
        if "weekday" in payload:
            entry.weekday = int(payload["weekday"])
        if "period_id" in payload:
            entry.period = TimetablePeriod.objects.get(pk=payload["period_id"])
            entry.start_time = entry.period.start_time
            entry.end_time = entry.period.end_time
        if "room_id" in payload:
            entry.room = Room.objects.get(pk=payload["room_id"])
        entry.publication_version += 1
        entry.published = False
        entry.save()
    except TimetableEntry.DoesNotExist:
        return JsonResponse({"error": "Lesson not found."}, status=404)
    except (Room.DoesNotExist, TimetablePeriod.DoesNotExist, ValueError, TypeError, json.JSONDecodeError):
        return JsonResponse({"error": "Invalid schedule edit."}, status=400)
    except ValidationError as error:
        messages = [message for values in getattr(error, "message_dict", {}).values() for message in values]
        return JsonResponse({"error": " ".join(messages or error.messages)}, status=409)
    return JsonResponse({"id": entry.id, "updated_at": entry.updated_at.isoformat(), "published": entry.published, "publication_version": entry.publication_version})


@require_http_methods(["GET"])
@jwt_role_required(*SCHOOL_LEADS)
def timetable_preview_api(request, term_id):
    entries = TimetableEntry.objects.filter(term_id=term_id).select_related("subject", "school_class", "teacher__user", "room")
    if request.GET.get("class"):
        entries = entries.filter(school_class_id=request.GET["class"])
    return JsonResponse({"term_id": term_id, "published": all(item.published for item in entries) if entries.exists() else False, "entries": [{"id": item.id, "weekday": item.weekday, "period": item.period.label if item.period_id else None, "subject": item.subject.name, "class": str(item.school_class), "teacher": item.teacher.user.get_full_name() or item.teacher.user.username, "room": item.room.name if item.room_id else None, "locked": item.locked, "published": item.published, "version": item.publication_version} for item in entries]})


@csrf_exempt
@require_http_methods(["POST"])
@jwt_role_required(*SCHOOL_LEADS)
@transaction.atomic
def publish_timetable_api(request, term_id):
    if not Term.objects.select_for_update().filter(pk=term_id).first():
        return JsonResponse({"error": "Unknown term."}, status=404)
    entries = TimetableEntry.objects.filter(term_id=term_id)
    if not entries.exists():
        return JsonResponse({"error": "There are no timetable entries to publish."}, status=409)
    try:
        payload = json.loads(request.body or "{}")
    except ValueError:
        return JsonResponse({"error": "Invalid request."}, status=400)
    entries = entries.select_for_update()
    if not isinstance(payload, dict) or payload.get("version") != _schedule_version(entries):
        return JsonResponse({"error": "The term timetable changed. Refresh and review before publishing."}, status=409)
    version = max(item.publication_version for item in entries) + 1
    entries.update(published=True, publication_version=version, updated_at=timezone.now())
    return JsonResponse({"term_id": term_id, "published": True, "version": version, "entries": entries.count()})


@csrf_exempt
@require_http_methods(["POST"])
@jwt_role_required(*SCHOOL_LEADS)
def generate_seating_api(request):
    """POST /api/scheduling/generate-seating/

    Body: {
      "paper_id": 1,
      "room_ids": [1, 2],   # optional, defaults to the paper's room + overflow_rooms
      "columns": 10          # optional, overrides each room's own grid width
    }
    """
    try:
        payload = json.loads(request.body or "{}")
        paper = ExamPaper.objects.select_related("room").get(pk=payload["paper_id"])
        kwargs = {}
        if payload.get("room_ids"):
            kwargs["rooms"] = list(Room.objects.filter(pk__in=payload["room_ids"]))
        if payload.get("columns"):
            kwargs["columns"] = int(payload["columns"])

        summary = allocate_exam_seating(paper, **kwargs)
        return JsonResponse(summary, status=201)
    except KeyError as error:
        return JsonResponse({"error": f"Missing required field: {error}"}, status=400)
    except ExamPaper.DoesNotExist:
        return JsonResponse({"error": "Unknown paper_id."}, status=404)
    except ValidationError as error:
        return JsonResponse({"error": str(error)}, status=422)
    except (ValueError, TypeError) as error:
        return JsonResponse({"error": str(error)}, status=400)


@jwt_login_required
def seating_plan_api(request, paper_id):
    if request.user.has_role("STUDENT", "PARENT"):
        from examplan.views import family
        return family(request, paper_id)
    """GET /api/scheduling/seating/<paper_id>/ -> the seating plan, grouped by hall."""
    candidates_query = scoped_candidates(request.user).filter(paper_id=paper_id)
    if not request.user.has_role(*SCHOOL_LEADS) and not candidates_query.exists():
        return JsonResponse({"error": "You cannot view this seating plan."}, status=403)
    try:
        paper = ExamPaper.objects.select_related("subject", "examination").get(pk=paper_id)
    except ExamPaper.DoesNotExist:
        return JsonResponse({"error": "Unknown paper_id."}, status=404)

    candidates = (
        candidates_query
        .select_related("student__user", "student__school_class", "room")
        .order_by("room_id", "row", "column")
    )
    halls = {}
    for candidate in candidates:
        if candidate.room_id:
            room_key, room_name = candidate.room_id, candidate.room.name
            rows, columns = candidate.room.seating_grid
        else:
            room_key, room_name, rows, columns = "unassigned", "Unassigned", None, None
        hall = halls.setdefault(room_key, {"room": room_name, "rows": rows, "columns": columns, "seats": []})
        hall["seats"].append(
            {
                "student_id": candidate.student_id,
                "name": candidate.student.user.get_full_name() or candidate.student.user.username,
                "admission_number": candidate.student.admission_number,
                "class": str(candidate.student.school_class),
                "class_id": candidate.student.school_class_id,
                "row": candidate.row,
                "column": candidate.column,
                "seat_number": candidate.seat_number,
            }
        )
    return JsonResponse(
        {
            "paper": {
                "id": paper.id,
                "subject": paper.subject.name,
                "examination": paper.examination.name,
                "exam_date": paper.exam_date.isoformat(),
            },
            "halls": list(halls.values()),
        }
    )
