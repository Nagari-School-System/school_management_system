import json
from decimal import Decimal, InvalidOperation

from django.db import transaction
from django.http import JsonResponse
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods

from accounts.authentication import jwt_login_required
from .publication import grade_rows
from .models import Assessment, AuditLog, Grade, LearningTopic, LessonNote, Notification, ParentStudent, ReportCard, ReportCardRevision, SchoolClass, StaffProfile, StudentProfile, Subject, SubjectAssignment, Term


ACADEMIC_ADMIN_ROLES = ("SUPER_ADMIN", "PRINCIPAL")
GRADE_ENTRY_ROLES = (*ACADEMIC_ADMIN_ROLES, "TEACHER")


def _assessment_class(assessment):
    """Resolve legacy assessments that predate their class field when unambiguous."""
    if assessment.school_class_id:
        return assessment.school_class

    class_ids = list(
        SubjectAssignment.objects.filter(subject=assessment.subject, term=assessment.term)
        .values_list("school_class_id", flat=True)
        .distinct()[:2]
    )
    if len(class_ids) == 1:
        return SchoolClass.objects.get(pk=class_ids[0])
    return None


def _can_manage_assessment(user, assessment, school_class):
    if user.has_role(*ACADEMIC_ADMIN_ROLES):
        return True
    if not user.has_role("TEACHER") or not hasattr(user, "staff_profile"):
        return False
    return SubjectAssignment.objects.filter(
        teacher=user.staff_profile,
        subject=assessment.subject,
        term=assessment.term,
        school_class=school_class,
    ).exists()


@require_http_methods(["GET"])
@jwt_login_required
def assessments_api(request):
    """List assessments the current academic administrator or teacher may manage."""
    assessments = Assessment.objects.select_related("subject", "term__session", "school_class").order_by(
        "-term__session__start_date", "-term__number", "date", "title"
    )
    teacher_assignments = None
    if not request.user.has_role(*ACADEMIC_ADMIN_ROLES):
        if not request.user.has_role("TEACHER") or not hasattr(request.user, "staff_profile"):
            return JsonResponse({"error": "You cannot view assessments."}, status=403)
        teacher_assignments = set(
            SubjectAssignment.objects.filter(teacher=request.user.staff_profile).values_list(
                "subject_id", "term_id", "school_class_id"
            )
        )

    results = []
    for assessment in assessments:
        school_class = _assessment_class(assessment)
        if teacher_assignments is not None and (
            school_class is None
            or (assessment.subject_id, assessment.term_id, school_class.id) not in teacher_assignments
        ):
            continue
        results.append(
            {
                "id": assessment.id,
                "title": assessment.title,
                "subject": assessment.subject.name,
                "class_name": str(school_class) if school_class else "Class not assigned",
                "term": str(assessment.term),
                "term_id": assessment.term_id,
                "max_score": float(assessment.max_score),
                "date": assessment.date.isoformat() if assessment.date else None,
            }
        )
    return JsonResponse({"results": results})


def _json_body(request):
    try:
        return json.loads(request.body or "{}")
    except (json.JSONDecodeError, UnicodeDecodeError):
        return None


@require_http_methods(["GET"])
@jwt_login_required
def roster_api(request, assessment_id):
    """Return an assessment roster to a class teacher or academic administrator."""
    try:
        assessment = Assessment.objects.select_related("subject", "term", "school_class").get(pk=assessment_id)
    except Assessment.DoesNotExist:
        return JsonResponse({"error": "Unknown assessment."}, status=404)

    school_class = _assessment_class(assessment)
    if school_class is None:
        return JsonResponse(
            {"error": "Assign this assessment to a class before viewing its roster."}, status=409
        )
    if not _can_manage_assessment(request.user, assessment, school_class):
        return JsonResponse({"error": "You cannot view this assessment roster."}, status=403)

    students = StudentProfile.objects.filter(school_class=school_class).select_related("user").order_by("admission_number")
    grades = {
        grade.student_id: grade
        for grade in Grade.objects.filter(assessment=assessment, student__school_class=school_class)
    }
    roster = [
        {
            "student_id": student.id,
            "name": student.user.get_full_name() or student.user.username,
            "admission_number": student.admission_number,
            "score": float(grades[student.id].score) if student.id in grades else None,
        }
        for student in students
    ]
    return JsonResponse(
        {
            "assessment": {
                "id": assessment.id,
                "title": assessment.title,
                "subject": assessment.subject.name,
                "class_name": str(school_class),
                "max_score": float(assessment.max_score),
            },
            "roster": roster,
        }
    )


@require_http_methods(["POST"])
@jwt_login_required
def bulk_save_grades_api(request):
    """Validate the full grade batch before writing any scores."""
    if not request.user.has_role(*GRADE_ENTRY_ROLES):
        return JsonResponse({"error": "You do not have permission to enter grades."}, status=403)

    payload = _json_body(request)
    if not isinstance(payload, dict):
        return JsonResponse({"error": "Request body must be valid JSON."}, status=400)
    if "assessment_id" not in payload or not isinstance(payload.get("scores"), list):
        return JsonResponse({"error": "assessment_id and a scores list are required."}, status=400)

    try:
        assessment = Assessment.objects.select_related("subject", "term", "school_class").get(
            pk=payload["assessment_id"]
        )
    except (Assessment.DoesNotExist, ValueError, TypeError):
        return JsonResponse({"error": "Unknown assessment."}, status=404)

    school_class = _assessment_class(assessment)
    if school_class is None:
        return JsonResponse(
            {"error": "Assign this assessment to a class before saving grades."}, status=409
        )
    if not _can_manage_assessment(request.user, assessment, school_class):
        return JsonResponse({"error": "You cannot enter grades for this assessment."}, status=403)

    scores = payload["scores"]
    if len(scores) > 500:
        return JsonResponse({"error": "A grade batch cannot contain more than 500 entries."}, status=400)

    student_ids = []
    normalized_scores = {}
    try:
        for item in scores:
            student_id = int(item["student_id"])
            score = Decimal(str(item["score"]))
            if not score.is_finite() or score < 0 or score > assessment.max_score:
                raise ValueError
            if student_id in normalized_scores:
                return JsonResponse({"error": "A student may appear only once in a grade batch."}, status=400)
            student_ids.append(student_id)
            normalized_scores[student_id] = score
    except (KeyError, TypeError, ValueError, InvalidOperation):
        return JsonResponse({"error": "Each score must include a valid student_id and a score within range."}, status=400)

    students = {
        student.id: student
        for student in StudentProfile.objects.filter(pk__in=student_ids).select_related("school_class")
    }
    if len(students) != len(student_ids):
        return JsonResponse({"error": "One or more students could not be found."}, status=400)
    if any(student.school_class_id != school_class.id for student in students.values()):
        return JsonResponse({"error": "Every student must belong to the assessment class."}, status=400)

    with transaction.atomic():
        for student_id, score in normalized_scores.items():
            Grade.objects.update_or_create(
                student=students[student_id],
                assessment=assessment,
                defaults={"score": score},
            )
    return JsonResponse({"status": "success", "saved": len(normalized_scores)})


@csrf_exempt
@require_http_methods(["GET", "POST"])
@jwt_login_required
def topics_api(request):
    if not request.user.has_role(*GRADE_ENTRY_ROLES):
        return JsonResponse({"error": "You cannot manage learning topics."}, status=403)
    if request.method == "GET":
        topics = LearningTopic.objects.select_related("subject")
        if request.GET.get("subject"):
            topics = topics.filter(subject_id=request.GET["subject"])
        return JsonResponse({"results": [{"id": item.id, "name": item.name, "subject": item.subject.name, "subject_id": item.subject_id, "description": item.description} for item in topics]})
    payload = _json_body(request)
    if not isinstance(payload, dict) or not payload.get("name") or not payload.get("subject_id"):
        return JsonResponse({"error": "name and subject_id are required."}, status=400)
    try:
        subject = Subject.objects.get(pk=payload["subject_id"])
    except (Subject.DoesNotExist, ValueError, TypeError):
        return JsonResponse({"error": "Unknown subject."}, status=404)
    if request.user.has_role("TEACHER") and (not hasattr(request.user, "staff_profile") or not SubjectAssignment.objects.filter(teacher=request.user.staff_profile, subject=subject).exists()):
        return JsonResponse({"error": "Teachers may only add topics for assigned subjects."}, status=403)
    topic, created = LearningTopic.objects.get_or_create(subject=subject, name=str(payload["name"]).strip(), defaults={"description": payload.get("description", "")})
    return JsonResponse({"id": topic.id, "created": created}, status=201 if created else 200)


@csrf_exempt
@require_http_methods(["GET", "POST"])
@jwt_login_required
def lesson_notes_api(request):
    if not request.user.has_role(*GRADE_ENTRY_ROLES):
        return JsonResponse({"error": "You cannot manage lesson notes."}, status=403)
    if request.method == "GET":
        notes = LessonNote.objects.select_related("topic__subject", "term", "school_class", "author__user")
        if request.user.has_role("TEACHER"):
            notes = notes.filter(author=getattr(request.user, "staff_profile", None))
        return JsonResponse({"results": [{"id": item.id, "title": item.title, "scheme_week": item.scheme_week, "topic": item.topic.name, "subject": item.topic.subject.name, "class_name": str(item.school_class), "term": str(item.term), "status": item.status, "version": item.version, "content": item.content} for item in notes.order_by("scheme_week", "id")[:200]]})
    payload = _json_body(request)
    required = ("topic_id", "term_id", "class_id", "title", "content")
    if not isinstance(payload, dict) or any(not payload.get(key) for key in required):
        return JsonResponse({"error": "topic_id, term_id, class_id, title and content are required."}, status=400)
    try:
        topic = LearningTopic.objects.get(pk=payload["topic_id"])
        term = Term.objects.get(pk=payload["term_id"])
        school_class = SchoolClass.objects.get(pk=payload["class_id"])
    except (LearningTopic.DoesNotExist, Term.DoesNotExist, SchoolClass.DoesNotExist, ValueError, TypeError):
        return JsonResponse({"error": "Topic, term or class not found."}, status=404)
    if request.user.has_role("TEACHER") and (not hasattr(request.user, "staff_profile") or not SubjectAssignment.objects.filter(teacher=request.user.staff_profile, subject=topic.subject, term=term, school_class=school_class).exists()):
        return JsonResponse({"error": "This lesson note is outside your assignment."}, status=403)
    author = getattr(request.user, "staff_profile", None)
    if author is None:
        return JsonResponse({"error": "A staff profile is required to author a lesson note."}, status=400)
    week = payload.get("scheme_week", 1)
    if type(week) is not int or not 1 <= week <= 52 or not all(
        isinstance(payload[k], str) and payload[k].strip() for k in ("title", "content")
    ):
        return JsonResponse({"error": "Provide a week from 1 to 52, title and content."}, status=400)
    note = LessonNote.objects.create(status="SUBMITTED", scheme_week=week, topic=topic, term=term, school_class=school_class, author=author, title=str(payload["title"]).strip(), content=str(payload["content"]).strip())
    return JsonResponse({"id": note.id, "status": note.status}, status=201)


@csrf_exempt
@require_http_methods(["POST"])
@jwt_login_required
def approve_lesson_note_api(request, note_id):
    if not request.user.has_role(*ACADEMIC_ADMIN_ROLES):
        return JsonResponse({"error": "Only academic administrators can approve lesson notes."}, status=403)
    try:
        note = LessonNote.objects.get(pk=note_id)
    except LessonNote.DoesNotExist:
        return JsonResponse({"error": "Lesson note not found."}, status=404)
    if note.author.user_id == request.user.pk:
        return JsonResponse({"error": "A second reviewer must approve the weekly topic and note."}, status=403)
    if note.status != "SUBMITTED":
        return JsonResponse({"error": "Only submitted notes can be approved."}, status=409)
    note.status = "APPROVED"
    note.approved_by = request.user
    note.approved_at = timezone.now()
    note.save(update_fields=["status", "approved_by", "approved_at", "updated_at"])
    return JsonResponse({"id": note.id, "status": note.status})


@csrf_exempt
@require_http_methods(["POST"])
@jwt_login_required
@transaction.atomic
def publish_report_card_api(request):
    if not request.user.has_role(*ACADEMIC_ADMIN_ROLES):
        return JsonResponse({"error": "Only academic administrators can publish report cards."}, status=403)
    payload = _json_body(request)
    if not isinstance(payload, dict) or not payload.get("student_id") or not payload.get("term_id"):
        return JsonResponse({"error": "student_id and term_id are required."}, status=400)
    try:
        student = StudentProfile.objects.select_for_update().get(pk=payload["student_id"])
        term = Term.objects.get(pk=payload["term_id"])
    except (StudentProfile.DoesNotExist, Term.DoesNotExist, ValueError, TypeError):
        return JsonResponse({"error": "Student or term not found."}, status=404)
    if not student.school_class_id:
        return JsonResponse({"error": "Assign a class first."}, status=409)
    assessments = list(Assessment.objects.select_for_update().filter(term=term, school_class=student.school_class))
    for item in assessments:
        if item.max_score <= 0 or item.weight < 0:
            return JsonResponse({"error": "Invalid assessment scale or weight."}, status=409)
        if item.topic_id and (item.topic.subject_id != item.subject_id or not LessonNote.objects.filter(
            topic=item.topic, term=term, school_class=student.school_class, status="APPROVED"
        ).exists()):
            return JsonResponse({"error": "Approve the class scheme and topic note first."}, status=409)
    grades = {item.assessment_id: item for item in Grade.objects.select_for_update().filter(student=student, assessment__in=assessments).select_related("assessment")}
    missing = [item.id for item in assessments if item.id not in grades]
    if missing:
        return JsonResponse({"error": "Every assessment needs a score before publication.", "missing_assessment_ids": missing}, status=409)
    if any(not 0 <= g.score <= g.assessment.max_score for g in grades.values()):
        return JsonResponse({"error": "Correct out-of-range scores."}, status=409)
    weighted_total = sum((grade.score / grade.assessment.max_score * grade.assessment.weight for grade in grades.values() if grade.assessment.max_score), Decimal("0"))
    total_weight = sum((grade.assessment.weight for grade in grades.values() if grade.assessment.max_score), Decimal("0"))
    if not total_weight:
        return JsonResponse({"error": "Publication requires a positive assessment weight."}, status=409)
    average = weighted_total / total_weight * 100
    marks = grade_rows(grades[key] for key in sorted(grades))
    if "reviewed_grades" in payload and payload["reviewed_grades"] != marks:
        return JsonResponse({"error": "Grades changed. Preview the report again."}, status=409)
    rounded = average.quantize(Decimal("0.01"))
    if payload.get("preview") is True:
        return JsonResponse({"grades": marks, "average": str(rounded)})
    reason = payload.get("correction_reason", "")
    if not isinstance(reason, str) or len(reason) > 200:
        return JsonResponse({"error": "Use a text reason up to 200 characters."}, status=400)
    report, _ = ReportCard.objects.get_or_create(student=student, term=term)
    if (report.published or report.revisions.exists()) and not reason.strip():
        return JsonResponse({"error": "Explain the correction before publishing."}, status=409)
    rank = None
    if payload.get("include_rank") is True:
        peers = ReportCard.objects.filter(term=term, published=True, student__school_class=student.school_class).exclude(student=student)
        rank = 1 + peers.filter(overall_average__gt=rounded).count()
    report.overall_average = average.quantize(Decimal("0.01"))
    report.published = True
    report.status = "PUBLISHED"
    report.published_at = timezone.now()
    report.published_by = request.user
    report.save(update_fields=["overall_average", "published", "status", "published_at", "published_by", "updated_at"])
    latest = report.revisions.order_by("-version").first()
    revision = ReportCardRevision.objects.create(
        report_card=report,
        version=(latest.version + 1 if latest else 1),
        overall_average=report.overall_average,
        reason=reason.strip(),
        created_by=request.user,
        snapshot={"grades": marks, "rank": rank, "average": str(report.overall_average), "assessment_ids": [item.id for item in assessments]},
    )
    AuditLog.objects.create(actor=request.user, action="UPDATE", model_name="ReportCard", object_id=str(report.id), details={"event": "corrected" if revision.version > 1 else "published", "revision": revision.version, "student_id": student.id, "term_id": term.id, "average": "[redacted]"})
    for relation in ParentStudent.objects.filter(student=student).select_related("parent__user"):
        parent = relation.parent.user
        if getattr(parent, "parent_notification_preferences", None) is None or parent.parent_notification_preferences.results:
            Notification.objects.get_or_create(recipient=parent, title="Report card published", body=f"A report card for {student.user.get_full_name() or student.user.username} is available.", channel="IN_APP:RESULTS")
    return JsonResponse({"id": report.id, "revision": revision.version, "status": report.status, "overall_average": str(report.overall_average)})


@require_http_methods(["GET"])
@jwt_login_required
def report_card_revisions_api(request, student_id, term_id):
    if not request.user.has_role(*ACADEMIC_ADMIN_ROLES):
        return JsonResponse({"error": "Only academic administrators can view report-card revisions."}, status=403)
    revisions = ReportCardRevision.objects.filter(report_card__student_id=student_id, report_card__term_id=term_id).order_by("-version")
    return JsonResponse({"results": [{"version": item.version, "average": str(item.overall_average), "reason": item.reason, "created_at": item.created_at.isoformat(), "created_by": item.created_by.username if item.created_by else None} for item in revisions]})


@require_http_methods(["GET"])
@jwt_login_required
def released_pdf(request, student_id, term_id):
    from django.http import HttpResponse
    from .academic_services import revision_pdf

    allowed = (request.user.has_role(*ACADEMIC_ADMIN_ROLES)
               or StudentProfile.objects.filter(pk=student_id, user=request.user).exists()
               or ParentStudent.objects.filter(student_id=student_id, parent__user=request.user).exists())
    if not allowed:
        return JsonResponse({"error": "Access denied."}, status=403)
    revision = ReportCardRevision.objects.filter(
        report_card__student_id=student_id, report_card__term_id=term_id, report_card__published=True
    ).order_by("-version").first()
    if not revision or "grades" not in revision.snapshot:
        return JsonResponse({"error": "No released copy."}, status=404)
    response = HttpResponse(revision_pdf(revision), content_type="application/pdf")
    response["Cache-Control"] = "private, no-store"
    return response
