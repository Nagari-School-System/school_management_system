import json
from datetime import timedelta

from django.db import transaction
from django.http import JsonResponse
from django.utils import timezone
from django.views.decorators.http import require_http_methods
from django.views.decorators.csrf import csrf_exempt

from accounts.authentication import jwt_login_required
from .publication import released_grades
from .models import ExamCandidate, LearningTopic, PracticeAttempt, PracticeQuestion, PracticeResponse, PracticeSet, ReadingPassage, Subject, SubjectAssignment


def _body(request):
    try:
        return json.loads(request.body or "{}")
    except (json.JSONDecodeError, UnicodeDecodeError):
        return None


def _student(request):
    if not request.user.has_role("STUDENT") or not hasattr(request.user, "student_profile"):
        return None
    return request.user.student_profile


def _question_payload(question, response=None, reviewed=False):
    payload = {
        "id": question.id,
        "position": question.position,
        "prompt": question.prompt,
        "options": question.options if len(question.options) > 1 else [],
        "points": question.points,
        "answer": response.answer if response else None,
    }
    if reviewed:
        payload.update({
            "is_correct": response.is_correct if response else False,
            "points_awarded": response.points_awarded if response else 0,
            "explanation": question.explanation,
        })
    return payload


def _attempt_payload(attempt, reviewed=False):
    responses = {item.question_id: item for item in attempt.responses.select_related("question")}
    return {
        "id": attempt.id,
        "status": attempt.status,
        "set": {"id": attempt.practice_set_id, "title": attempt.practice_set.title, "kind": attempt.practice_set.kind},
        "started_at": attempt.started_at.isoformat(),
        "expires_at": attempt.expires_at.isoformat() if attempt.expires_at else None,
        "submitted_at": attempt.submitted_at.isoformat() if attempt.submitted_at else None,
        "score": attempt.score,
        "max_score": attempt.max_score,
        "questions": [
            _question_payload(question, responses.get(question.id), reviewed)
            for question in attempt.practice_set.questions.filter(licensed=True).order_by("position", "id")
        ],
    }


def _expire_if_needed(attempt):
    if attempt.status == "IN_PROGRESS" and attempt.expires_at and timezone.now() >= attempt.expires_at:
        attempt.status = "TIMED_OUT"
        attempt.submitted_at = timezone.now()
        attempt.save(update_fields=["status", "submitted_at", "updated_at"])
        return True
    return False


PRACTICE_ADMIN_ROLES = ("SUPER_ADMIN", "PRINCIPAL", "TEACHER")


@csrf_exempt
@require_http_methods(["GET", "POST"])
@jwt_login_required
def practice_admin_sets_api(request):
    if not request.user.has_role(*PRACTICE_ADMIN_ROLES):
        return JsonResponse({"error": "You cannot manage the question bank."}, status=403)
    if request.method == "GET":
        sets = PracticeSet.objects.select_related("subject", "topic", "approved_by").all()
        if request.user.has_role("TEACHER"):
            sets = sets.filter(subject__teacher_assignments__teacher__user=request.user).distinct()
        return JsonResponse({
            "subjects": [{"id": item.id, "name": item.name} for item in Subject.objects.order_by("name")],
            "topics": [{"id": item.id, "name": item.name, "subject_id": item.subject_id} for item in LearningTopic.objects.order_by("subject__name", "name")],
            "sets": [{"id": item.id, "title": item.title, "subject": item.subject.name, "topic": item.topic.name if item.topic_id else None, "kind": item.kind, "status": item.status, "version": item.version, "duration_minutes": item.duration_minutes, "rights_confirmed": item.rights_confirmed, "questions": item.questions.count()} for item in sets],
        })
    payload = _body(request)
    required = ("subject_id", "title", "kind")
    if not isinstance(payload, dict) or any(not payload.get(key) for key in required) or payload.get("kind") not in {"PRACTICE", "MOCK"}:
        return JsonResponse({"error": "subject_id, title and PRACTICE or MOCK kind are required."}, status=400)
    try:
        subject = Subject.objects.get(pk=payload["subject_id"])
        topic = LearningTopic.objects.get(pk=payload["topic_id"]) if payload.get("topic_id") else None
    except (Subject.DoesNotExist, LearningTopic.DoesNotExist, ValueError, TypeError):
        return JsonResponse({"error": "Subject or topic not found."}, status=404)
    if topic and topic.subject_id != subject.id:
        return JsonResponse({"error": "The topic must belong to the selected subject."}, status=400)
    if request.user.has_role("TEACHER") and not SubjectAssignment.objects.filter(teacher=getattr(request.user, "staff_profile", None), subject=subject).exists():
        return JsonResponse({"error": "Teachers may only create sets for assigned subjects."}, status=403)
    if payload["kind"] == "MOCK" and (type(payload.get("duration_minutes")) is not int or
                                      not 1 <= payload["duration_minutes"] <= 300):
        return JsonResponse({"error": "Choose a duration between 1 and 300 minutes."}, status=400)
    title = str(payload["title"]).strip()
    previous = PracticeSet.objects.filter(subject=subject, title=title).order_by("-version").first()
    item = PracticeSet.objects.create(version=previous.version + 1 if previous else 1, subject=subject, topic=topic, title=str(payload["title"]).strip(), kind=payload["kind"], duration_minutes=payload.get("duration_minutes"), source_reference=str(payload.get("source_reference", "")), rights_confirmed=bool(payload.get("rights_confirmed", False)) if request.user.has_role(*PRACTICE_ADMIN_ROLES[:2]) else False)
    return JsonResponse({"id": item.id, "status": item.status}, status=201)


@csrf_exempt
@require_http_methods(["POST"])
@jwt_login_required
def practice_question_api(request, set_id):
    if not request.user.has_role(*PRACTICE_ADMIN_ROLES):
        return JsonResponse({"error": "You cannot edit the question bank."}, status=403)
    try:
        practice_set = PracticeSet.objects.get(pk=set_id)
    except PracticeSet.DoesNotExist:
        return JsonResponse({"error": "Practice set not found."}, status=404)
    if request.user.has_role("TEACHER") and not SubjectAssignment.objects.filter(teacher=getattr(request.user, "staff_profile", None), subject=practice_set.subject).exists():
        return JsonResponse({"error": "This practice set is outside your assignment."}, status=403)
    payload = _body(request)
    if not isinstance(payload, dict) or not payload.get("prompt") or "answer_key" not in payload:
        return JsonResponse({"error": "prompt and answer_key are required."}, status=400)
    if practice_set.status != "DRAFT" or practice_set.attempts.exists():
        return JsonResponse({"error": "Create a new draft version before changing approved content."}, status=409)
    choices = payload.get("options", [])
    if not isinstance(choices, list) or (choices and (
            not all(isinstance(option, str) for option in choices)
            or len(set(choices)) < 2 or payload["answer_key"] not in choices)):
        return JsonResponse({"error": "Supply distinct choices including the correct answer or leave empty."}, status=400)
    position = practice_set.questions.count() + 1
    question = PracticeQuestion.objects.create(practice_set=practice_set, position=position, prompt=str(payload["prompt"]), options=payload.get("options", []), answer_key=payload["answer_key"], explanation=str(payload.get("explanation", "")), points=int(payload.get("points", 1)), licensed=bool(payload.get("licensed", False)))
    return JsonResponse({"id": question.id, "position": question.position}, status=201)


@csrf_exempt
@require_http_methods(["POST"])
@jwt_login_required
def approve_practice_set_api(request, set_id):
    if not request.user.has_role("SUPER_ADMIN", "PRINCIPAL"):
        return JsonResponse({"error": "Only academic administrators can approve practice sets."}, status=403)
    try:
        practice_set = PracticeSet.objects.get(pk=set_id)
    except PracticeSet.DoesNotExist:
        return JsonResponse({"error": "Practice set not found."}, status=404)
    if practice_set.status != "DRAFT":
        return JsonResponse({"error": "Only drafts can be approved."}, status=409)
    questions = practice_set.questions.all()
    payload = _body(request)
    if isinstance(payload, dict) and payload.get("rights_confirmed") is True:
        practice_set.rights_confirmed = True
    if not practice_set.rights_confirmed or not questions.exists() or not all(item.licensed for item in questions):
        return JsonResponse({"error": "Confirm content rights and license every question before approval."}, status=409)
    practice_set.status = "APPROVED"
    practice_set.approved_by = request.user
    practice_set.approved_at = timezone.now()
    practice_set.save(update_fields=["status", "rights_confirmed", "approved_by", "approved_at", "updated_at"])
    return JsonResponse({"id": practice_set.id, "status": practice_set.status})


@require_http_methods(["GET"])
@jwt_login_required
def practice_sets_api(request):
    student = _student(request)
    if student is None:
        return JsonResponse({"error": "Only students can view approved practice sets."}, status=403)
    sets = PracticeSet.objects.filter(status="APPROVED", rights_confirmed=True).select_related("subject", "topic")
    subject = request.GET.get("subject")
    kind = request.GET.get("kind")
    if subject:
        sets = sets.filter(subject_id=subject)
    if kind in {"PRACTICE", "MOCK"}:
        sets = sets.filter(kind=kind)
    return JsonResponse({"results": [
        {
            "id": item.id,
            "title": item.title,
            "subject": item.subject.name,
            "topic": item.topic.name if item.topic_id else None,
            "kind": item.kind,
            "version": item.version,
            "duration_minutes": item.duration_minutes,
            "question_count": item.questions.filter(licensed=True).count(),
        }
        for item in sets
    ]})


@require_http_methods(["GET"])
@jwt_login_required
def reading_passages_api(request):
    student = _student(request)
    if student is None:
        return JsonResponse({"error": "Only students can view reading passages."}, status=403)
    passages = ReadingPassage.objects.filter(status="APPROVED", rights_confirmed=True).select_related("subject", "topic")
    if request.GET.get("subject"):
        passages = passages.filter(subject_id=request.GET["subject"])
    return JsonResponse({"results": [{"id": item.id, "title": item.title, "subject": item.subject.name, "topic": item.topic.name if item.topic_id else None, "reading_level": item.reading_level, "body": item.body} for item in passages[:50]]})


@require_http_methods(["GET"])
@jwt_login_required
def weekly_plan_api(request):
    student = _student(request)
    if student is None:
        return JsonResponse({"error": "Only students can view a weekly plan."}, status=403)
    weak = []
    for grade in released_grades(student):
        maximum = float(grade["max_score"])
        if maximum and float(grade["score"]) / maximum < 0.6:
            weak.append({"subject": grade["subject"], "topic": grade.get("topic"),
                         "percentage": round(float(grade["score"]) / maximum * 100, 1)})
    seen = set()
    focus = []
    for item in sorted(weak, key=lambda row: row["percentage"]):
        key = (item["subject"], item["topic"])
        if key not in seen:
            seen.add(key)
            focus.append(item)
    from examplan.views import latest
    registered = set(ExamCandidate.objects.filter(student=student).values_list("paper_id", flat=True))
    exam_dates = sorted([{"subject": paper["subject"], "exam": paper["examination"], "date": paper["start"][:10]}
                         for plan in latest() for paper in plan.papers if paper["id"] in registered
                         and paper["start"][:10] >= timezone.localdate().isoformat()], key=lambda item: item["date"])[:10]
    return JsonResponse({"week_start": timezone.localdate().isoformat(), "focus_topics": focus[:8], "exam_dates": exam_dates, "suggestions": ["Review one weak topic for 20 minutes.", "Complete an approved practice set, then read the explanations.", "Use a timed mock only after reviewing the related topic."]})


@require_http_methods(["GET"])
@jwt_login_required
def teacher_summary_api(request):
    if not request.user.has_role("TEACHER", "SUPER_ADMIN", "PRINCIPAL"):
        return JsonResponse({"error": "Only teaching staff can view class summaries."}, status=403)
    class_id = request.GET.get("class_id")
    if not class_id or not class_id.isdecimal():
        return JsonResponse({"error": "class_id is required."}, status=400)
    if request.user.has_role("TEACHER") and not SubjectAssignment.objects.filter(teacher=getattr(request.user, "staff_profile", None), school_class_id=class_id).exists():
        return JsonResponse({"error": "This class is outside your assignment."}, status=403)
    rows = []
    topics = LearningTopic.objects.filter(assessments__school_class_id=class_id).distinct().select_related("subject")
    for topic in topics:
        assessments = topic.assessments.filter(school_class_id=class_id, max_score__gt=0)
        if request.user.has_role("TEACHER"):
            terms = SubjectAssignment.objects.filter(teacher=request.user.staff_profile,
                    subject=topic.subject, school_class_id=class_id).values("term_id")
            assessments = assessments.filter(term_id__in=terms)
            if not assessments.exists():
                continue
        grades = assessments.values("grades__score", "max_score")
        values = [float(row["grades__score"]) / float(row["max_score"]) * 100 for row in grades if row["grades__score"] is not None]
        rows.append({"topic": topic.name, "subject": topic.subject.name, "average_percentage": round(sum(values) / len(values), 1) if values else None, "responses": len(values)})
    return JsonResponse({"class_id": int(class_id), "topics": rows})


@csrf_exempt
@require_http_methods(["GET", "POST"])
@jwt_login_required
def practice_attempts_api(request):
    student = _student(request)
    if student is None:
        return JsonResponse({"error": "Only students can start practice attempts."}, status=403)
    if request.method == "GET":
        attempts = PracticeAttempt.objects.filter(student=student).select_related("practice_set", "practice_set__subject")[:100]
        for attempt in attempts:
            _expire_if_needed(attempt)
        return JsonResponse({"results": [
            {"id": item.id, "set_id": item.practice_set_id, "title": item.practice_set.title,
             "subject": item.practice_set.subject.name, "status": item.status, "score": item.score,
             "max_score": item.max_score, "started_at": item.started_at.isoformat()}
            for item in attempts
        ]})

    payload = _body(request)
    if not isinstance(payload, dict):
        return JsonResponse({"error": "Request body must be valid JSON."}, status=400)
    try:
        practice_set = PracticeSet.objects.get(pk=int(payload.get("set_id")), status="APPROVED", rights_confirmed=True)
    except (PracticeSet.DoesNotExist, TypeError, ValueError):
        return JsonResponse({"error": "This practice set is not available."}, status=404)
    questions = practice_set.questions.filter(licensed=True)
    if not questions.exists():
        return JsonResponse({"error": "This practice set has no approved questions."}, status=409)
    existing = PracticeAttempt.objects.filter(student=student, practice_set=practice_set, status="IN_PROGRESS").first()
    if existing:
        if not _expire_if_needed(existing):
            return JsonResponse(_attempt_payload(existing), status=200)
    expires_at = None
    if practice_set.kind == "MOCK" and practice_set.duration_minutes:
        expires_at = timezone.now() + timedelta(minutes=practice_set.duration_minutes)
    attempt = PracticeAttempt.objects.create(
        student=student, practice_set=practice_set, expires_at=expires_at,
        max_score=sum(question.points for question in questions),
    )
    return JsonResponse(_attempt_payload(attempt), status=201)


@csrf_exempt
@require_http_methods(["GET", "PATCH"])
@jwt_login_required
@transaction.atomic
def practice_attempt_api(request, attempt_id):
    student = _student(request)
    if student is None:
        return JsonResponse({"error": "Only students can access practice attempts."}, status=403)
    try:
        attempt = PracticeAttempt.objects.select_for_update().select_related("practice_set", "practice_set__subject").prefetch_related("responses__question").get(pk=attempt_id, student=student)
    except PracticeAttempt.DoesNotExist:
        return JsonResponse({"error": "Attempt not found."}, status=404)
    if attempt.practice_set.status != "APPROVED" or not attempt.practice_set.rights_confirmed:
        return JsonResponse({"error": "Practice material withdrawn."}, status=403)
    _expire_if_needed(attempt)
    if request.method == "GET":
        return JsonResponse(_attempt_payload(attempt, attempt.status != "IN_PROGRESS"))
    if attempt.status != "IN_PROGRESS":
        return JsonResponse({"error": "This attempt is already closed."}, status=409)
    payload = _body(request)
    if not isinstance(payload, dict):
        return JsonResponse({"error": "Request body must be valid JSON."}, status=400)
    try:
        question = PracticeQuestion.objects.get(pk=int(payload.get("question_id")), practice_set=attempt.practice_set, licensed=True)
    except (PracticeQuestion.DoesNotExist, TypeError, ValueError):
        return JsonResponse({"error": "Question is not part of this attempt."}, status=400)
    answer = payload.get("answer")
    if answer is None:
        return JsonResponse({"error": "An answer is required."}, status=400)
    response, _ = PracticeResponse.objects.update_or_create(
        attempt=attempt, question=question,
        defaults={"answer": answer, "answered_at": timezone.now(), "is_correct": None, "points_awarded": 0},
    )
    return JsonResponse({"saved": True, "question_id": question.id, "answer": response.answer})


@csrf_exempt
@require_http_methods(["POST"])
@jwt_login_required
@transaction.atomic
def submit_practice_attempt_api(request, attempt_id):
    student = _student(request)
    if student is None:
        return JsonResponse({"error": "Only students can submit practice attempts."}, status=403)
    try:
        attempt = PracticeAttempt.objects.select_for_update().select_related("practice_set").prefetch_related("responses").get(pk=attempt_id, student=student)
    except PracticeAttempt.DoesNotExist:
        return JsonResponse({"error": "Attempt not found."}, status=404)
    if attempt.practice_set.status != "APPROVED" or not attempt.practice_set.rights_confirmed:
        return JsonResponse({"error": "Practice material withdrawn."}, status=403)
    if attempt.status != "IN_PROGRESS":
        return JsonResponse({"error": "This attempt has already been submitted.", "attempt": _attempt_payload(attempt, True)}, status=409)
    timed_out = _expire_if_needed(attempt)
    if timed_out:
        return JsonResponse({"error": "Time expired before submission.", "attempt": _attempt_payload(attempt, True)}, status=409)
    with transaction.atomic():
        questions = list(attempt.practice_set.questions.filter(licensed=True))
        responses = {item.question_id: item for item in attempt.responses.all()}
        score = 0
        for question in questions:
            response = responses.get(question.id)
            correct = bool(response and response.answer == question.answer_key)
            awarded = question.points if correct else 0
            if response is None:
                response = PracticeResponse.objects.create(attempt=attempt, question=question)
            response.is_correct = correct
            response.points_awarded = awarded
            response.save(update_fields=["is_correct", "points_awarded", "updated_at"])
            score += awarded
        attempt.score = score
        attempt.status = "SUBMITTED"
        attempt.submitted_at = timezone.now()
        attempt.save(update_fields=["score", "status", "submitted_at", "updated_at"])
    return JsonResponse(_attempt_payload(attempt, True))
