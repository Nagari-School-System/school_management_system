import csv
import io
import json
from datetime import date

from django.core.exceptions import ValidationError, ObjectDoesNotExist
from django.core.signing import dumps, loads, BadSignature
from django.db import transaction, IntegrityError
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods

from accounts.authentication import jwt_role_required
from accounts.models import User
from .models import (AcademicSession, AuditLog, Enrollment, ParentProfile, ParentStudent,
                     SchoolClass, StudentProfile, Subject, Term)


def setup(data):
    kind = data["kind"]
    name = data.get("name", "").strip()
    if kind in ("session", "term"):
        start, end = date.fromisoformat(data["start"]), date.fromisoformat(data["end"])
        if end < start:
            raise ValueError("End date precedes start.")
        if kind == "session":
            obj = AcademicSession(name=name, start_date=start, end_date=end)
        else:
            session = AcademicSession.objects.get(pk=data["session"])
            if not session.start_date <= start <= end <= session.end_date or session.terms.filter(
                    start_date__lte=end, end_date__gte=start).exists():
                raise ValueError("Term must fit the session without overlap.")
            obj = Term(session=session, number=int(data["number"]), start_date=start, end_date=end)
    elif kind == "class":
        obj = SchoolClass(name=name, arm=data["code"].strip())
    elif kind == "subject":
        obj = Subject(name=name, code=data["code"].strip())
    else:
        raise ValueError("Unknown setup action.")
    obj.full_clean()
    obj.save()


def placement(session, term, group):
    period = Term.objects.select_related("session").get(pk=int(term), session_id=int(session))
    if not period.session.start_date <= period.start_date <= period.end_date <= period.session.end_date:
        raise ValueError("Term outside academic session.")
    return period, SchoolClass.objects.get(pk=int(group))


def validate(text):
    if not isinstance(text, str) or len(text) > 200000:
        raise ValueError("Use a CSV under 200,000 characters.")
    rows = csv.reader(io.StringIO(text.lstrip("\ufeff")), strict=True)
    if next(rows, []) != ["admission", "student", "guardian", "session", "term", "class"]:
        raise ValueError("Use the six template headers in order.")
    seen, accounts, good, errors = set(), set(), [], []
    for number, row in enumerate(rows, 2):
        if number > 501:
            raise ValueError("Limit each file to 500 rows.")
        if not row:
            continue
        try:
            if len(row) != 6:
                raise ValueError("Expected six columns.")
            key, login, guardian, session, term, group = [v.strip() for v in row]
            if not key or len(key) > 30 or key.casefold() in seen or login in accounts:
                raise ValueError("Missing, invalid or duplicate admission or student.")
            seen.add(key.casefold())
            accounts.add(login)
            period, school_class = placement(session, term, group)
            user = User.objects.get(username=login, role="STUDENT", is_active=True)
            parent = ParentProfile.objects.get(user__username=guardian, user__role="PARENT", user__is_active=True)
            existing = StudentProfile.objects.filter(admission_number__iexact=key).first()
            if existing:
                if (existing.user_id != user.pk or existing.school_class_id != school_class.pk
                        or not existing.parents.filter(pk=parent.pk).exists()
                        or not existing.enrollments.filter(term=period, school_class=school_class, is_active=True).exists()):
                    raise ValueError("Admission already exists with different details.")
            elif StudentProfile.objects.filter(user=user).exists():
                raise ValueError("Student already admitted.")
            good.append((number, key, user, parent, period, school_class, bool(existing)))
        except ObjectDoesNotExist:
            errors.append(f"Row {number}: check active accounts, guardian profile, class and session/term pair.")
        except (ValueError, OverflowError) as exc:
            errors.append(f"Row {number}: {exc}")
    if not errors and not good:
        raise ValueError("No rows to import.")
    return good, errors


def process(request, data):
    action = data["action"]
    if action == "setup":
        setup(data)
    elif action in ("preview", "approve"):
        rows, errors = validate(data["csv"])
        if errors:
            return JsonResponse({"errors": errors}, status=400)
        identity = [[n, key, u.pk, p.pk, t.pk, g.pk] for n, key, u, p, t, g, _ in rows]
        if action == "preview":
            return JsonResponse({"proof": dumps([request.user.pk, identity], salt="admit", compress=True),
                "preview": [f"Row {n} · {key} · {u.username} · {p.user.username} · {t} · {g} · "
                            + ("already admitted" if old else "new") for n, key, u, p, t, g, old in rows]})
        if loads(data["proof"], salt="admit", max_age=900) != [request.user.pk, identity]:
            raise ValueError("Preview the current file again.")
        for _, key, user, parent, period, group, existing in rows:
            if existing:
                continue
            student = StudentProfile.objects.create(admission_number=key, user=user, school_class=group)
            ParentStudent.objects.create(parent=parent, student=student, is_primary=True)
            Enrollment.objects.create(student=student, term=period, school_class=group)
    elif action in ("transfer", "archive"):
        student = StudentProfile.objects.select_for_update().get(pk=data["student"], user__is_active=True)
        previous = str(student.school_class)
        if action == "archive":
            student.user.is_active = False
            student.user.save(update_fields=["is_active"])
            student.parents.clear()
            student.enrollments.update(is_active=False)
        else:
            period, group = placement(data["session"], data["term"], data["group"])
            if student.enrollments.filter(term__start_date__gt=period.start_date).exists():
                raise ValueError("Choose the current term or a later term.")
            if student.enrollments.filter(term=period, school_class=group, is_active=True).exists():
                return JsonResponse({"ok": True})
            student.enrollments.update(is_active=False)
            Enrollment.objects.update_or_create(student=student, term=period,
                                                defaults={"school_class": group, "is_active": True})
            student.school_class = group
            student.save(update_fields=["school_class"])
    else:
        raise ValueError("Invalid action.")
    if action in ("transfer", "archive"):
        AuditLog.objects.create(actor=request.user, action="UPDATE", model_name="StudentProfile",
            object_id=str(student.pk), details={"action": action, "previous_class": previous})
    return JsonResponse({"ok": True})


@csrf_exempt
@require_http_methods(["GET", "POST"])
@jwt_role_required("SUPER_ADMIN", "PRINCIPAL")
def admissions(request):
    if request.method == "GET":
        def choices(model):
            return [{"id": item.pk, "name": str(item)} for item in model.objects.all()]
        return JsonResponse({"sessions": choices(AcademicSession), "terms": choices(Term),
            "classes": choices(SchoolClass), "subjects": choices(Subject),
            "students": [{"id": s.pk, "name": str(s), "active": s.user.is_active,
                "history": [f"{e.term} · {e.school_class}" for e in s.enrollments.all()] +
                    ["Prior class · " + log.details["previous_class"] for log in AuditLog.objects.filter(
                        model_name="StudentProfile", object_id=str(s.pk), details__action="transfer")]}
                for s in StudentProfile.objects.select_related("user").prefetch_related(
                    "enrollments__term__session", "enrollments__school_class")]})
    try:
        with transaction.atomic():
            return process(request, json.loads(request.body))
    except (ValidationError, ValueError, BadSignature, csv.Error) as exc:
        return JsonResponse({"error": str(exc)}, status=400)
    except (KeyError, ObjectDoesNotExist, TypeError, AttributeError, IntegrityError, OverflowError):
        return JsonResponse({"error": "Check the supplied records and refresh before retrying."}, status=409)
