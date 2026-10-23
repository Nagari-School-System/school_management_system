import json
from decimal import Decimal, InvalidOperation

from django.db import transaction
from django.http import JsonResponse
from django.views.decorators.http import require_http_methods

from accounts.authentication import jwt_login_required
from .models import Assessment, Grade, SchoolClass, StudentProfile, SubjectAssignment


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
