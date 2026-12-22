import json
import re
from zoneinfo import ZoneInfo

from django.conf import settings
from django.db import transaction
from django.http import JsonResponse
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_POST

from accounts.authentication import jwt_role_required
from school.models import ExamCandidate, LessonNote, PracticeAttempt, PracticeQuestion, PracticeResponse, SubjectAssignment
from .models import Hint, Permission, Sample


def local_provider(hint, explanation, stage):
    """Deterministic no-network pilot. No learner inputs or identifiers."""
    return hint if stage == "hint" else explanation


def excerpts(question, note):
    def clean(text):
        text = re.sub(r"(?i)https?://\S+|\S+@\S+|\b[A-Z]+[-/]?\d{3,}\b|\+?\d[\d ()-]{6,}\d",
                      "[redacted]", text)
        return text.strip()[:500]
    return clean(note.content.splitlines()[0] if note.content else ""), clean(question.explanation)


def assigned(teacher, note):
    return SubjectAssignment.objects.filter(teacher=teacher, teacher__user__is_active=True,
        teacher__user__role="TEACHER", subject=note.topic.subject, term=note.term,
        school_class=note.school_class).exists()


def supported():
    return PracticeQuestion.objects.filter(licensed=True, practice_set__rights_confirmed=True,
        practice_set__kind="PRACTICE", practice_set__status="APPROVED")


def denied():
    return JsonResponse({"error": "Coach unavailable. Continue regular practice."}, status=403)


@csrf_exempt
@require_POST
@jwt_role_required("TEACHER")
def review(request, question_id, note_id):
    question = supported().filter(pk=question_id).first()
    note = LessonNote.objects.filter(pk=note_id, status="APPROVED").first()
    teacher = getattr(request.user, "staff_profile", None)
    if not (question and note and teacher and assigned(teacher, note)
            and question.practice_set.topic_id == note.topic_id
            and question.practice_set.subject_id == note.topic.subject_id):
        return denied()
    hint, explanation = excerpts(question, note)
    if not hint or not explanation or hint == explanation:
        return denied()
    sample = {"hint": hint, "explanation": explanation}
    try:
        body = json.loads(request.body or "{}")
    except ValueError:
        return denied()
    if body == {**sample, "approve": True}:
        Sample.objects.update_or_create(question=question, note=note, defaults=dict(reviewer=teacher, **sample))
        return JsonResponse({"approved": True})
    return JsonResponse(sample)


@csrf_exempt
@require_POST
@jwt_role_required("STUDENT")
@transaction.atomic
def help_api(request, attempt_id, question_id, stage):
    if not settings.COACH_PILOT or stage not in ("hint", "explain"):
        return denied()
    student = getattr(request.user, "student_profile", None)
    today = timezone.localdate(timezone=ZoneInfo("Africa/Lagos"))
    if not student or ExamCandidate.objects.filter(student=student, paper__exam_date=today).exists():
        return denied()
    if PracticeAttempt.objects.filter(student=student, practice_set__kind="MOCK", status="IN_PROGRESS").exists():
        return denied()
    consent = Permission.objects.select_for_update().filter(link__student=student, approved_class=student.school_class,
        link__parent__user__is_active=True, link__parent__user__role="PARENT", eligible=True,
        consent=True, expires__gte=today, remaining__gt=0).first()
    if not consent:
        return denied()
    answer = PracticeResponse.objects.filter(attempt_id=attempt_id, attempt__student=student,
        attempt__status="IN_PROGRESS", question_id=question_id, question__in=supported()).first()
    if not answer or not answer.answer or answer.question.practice_set_id != answer.attempt.practice_set_id:
        return denied()
    if answer.attempt.expires_at and answer.attempt.expires_at <= timezone.now():
        return denied()
    question = answer.question
    sample = Sample.objects.filter(question=question, note__school_class=student.school_class,
        note__topic_id=question.practice_set.topic_id, note__status="APPROVED").order_by("-reviewed_at").first()
    if not sample or not assigned(sample.reviewer, sample.note):
        return denied()
    if (question.updated_at > sample.reviewed_at or question.practice_set.updated_at > sample.reviewed_at
            or sample.note.updated_at > sample.reviewed_at):
        return denied()
    if (sample.hint, sample.explanation) != excerpts(question, sample.note):
        return denied()
    if stage == "explain" and not Hint.objects.filter(response=answer, sample=sample,
                                                       shown__gte=sample.reviewed_at).exists():
        return denied()
    try:
        output = local_provider(sample.hint, sample.explanation, stage)
    except OSError:
        return JsonResponse({"error": "Continue regular practice."}, status=503)
    if output != (sample.hint if stage == "hint" else sample.explanation):
        return denied()
    if stage == "hint":
        Hint.objects.update_or_create(response=answer, defaults={"sample": sample})
    consent.remaining -= 1
    consent.save(update_fields=["remaining"])
    return JsonResponse({"text": output})
