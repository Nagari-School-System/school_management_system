import csv
from collections import defaultdict
from datetime import datetime, timedelta

from django.core.exceptions import ValidationError
from django.db import transaction
from django.http import HttpResponse, JsonResponse
from django.views.decorators.http import require_http_methods
from django.views.decorators.csrf import csrf_exempt
from ortools.sat.python import cp_model

from accounts.authentication import jwt_role_required
from school.models import Examination, ExamPaper, ExamCandidate, Room
from school.scheduling import allocate_exam_seating
from .models import Publication, Window


def latest():
    seen = set()
    for plan in Publication.objects.order_by("exam_id", "-version"):
        if plan.exam_id not in seen:
            seen.add(plan.exam_id)
            yield plan


def resources(item):
    return ({("student", seat["student_id"]) for seat in item["seats"]} |
            {("hall", duty["hall"]) for duty in item["duties"]} |
            {("staff", duty["staff"]) for duty in item["duties"]})


@transaction.atomic
def publish(exam_id, expected):
    # A consistent lock order prevents competing exams assigning the same hall.
    exams = {e.pk: e for e in Examination.objects.select_for_update().order_by("pk")}
    exam = exams.get(exam_id)
    if not exam:
        raise ValidationError("Unknown examination.")
    prior = list(latest())
    version = next((p.version for p in prior if p.exam_id == exam_id), 0)
    if expected != version:
        raise ValidationError("Refresh the current publication before regenerating.")
    busy = [(datetime.fromisoformat(p["start"]), datetime.fromisoformat(p["end"]), resources(p))
            for plan in prior if plan.exam_id != exam_id for p in plan.papers]
    windows = list(Window.objects.filter(exam=exam, day__range=(exam.start_date, exam.end_date)))
    papers = list(ExamPaper.objects.select_for_update().filter(examination=exam))
    if not windows or not papers:
        raise ValidationError("Configure papers and exam windows inside the examination dates.")
    model = cp_model.CpModel()
    choices = []
    occupied = defaultdict(list)
    for paper in papers:
        summary = allocate_exam_seating(paper)
        seats = list(paper.candidates.values("student_id", "room_id", "room__name", "row", "column", "seat_number"))
        if not paper.duration_minutes or summary["seated"] != len(seats):
            raise ValidationError("Check paper duration and usable hall grid capacity.")
        halls = sorted({s["room_id"] for s in seats})
        options = []
        for window in windows:
            start = datetime.combine(window.day, window.start)
            end = start + timedelta(minutes=paper.duration_minutes)
            if end > datetime.combine(window.day, window.end):
                continue
            blocked = set().union(*(items for a, b, items in busy if start < b and end > a))
            required = {("student", s["student_id"]) for s in seats} | {("hall", h) for h in halls}
            if blocked & required:
                continue
            staff = [pk for pk in window.available.filter(user__is_active=True).values_list("pk", flat=True)
                     if ("staff", pk) not in blocked]
            if len(staff) < len(halls):
                continue
            take = model.NewBoolVar("paper_window")
            options.append(take)
            minute = start.toordinal() * 1440 + start.hour * 60 + start.minute
            def reserve(key, enabled):
                occupied[key].append(model.NewOptionalFixedSizeIntervalVar(
                    minute, paper.duration_minutes, enabled, "booking"))
            for key in required:
                reserve(key, take)
            duties = {}
            for hall in halls:
                for person in staff:
                    duty = model.NewBoolVar("duty")
                    duties[hall, person] = duty
                    reserve(("staff", person), duty)
                model.Add(sum(duties[hall, person] for person in staff) == take)
            choices.append((take, paper, start, end, seats, duties, summary))
        if not options:
            raise ValidationError(f"No window with enough available invigilators and halls for {paper.subject}.")
        model.AddExactlyOne(options)
    for intervals in occupied.values():
        model.AddNoOverlap(intervals)
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = 15
    if solver.Solve(model) not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        raise ValidationError("Candidate, hall or duty overlaps prevent publication.")
    snapshot = []
    for take, paper, start, end, seats, duties, summary in choices:
        if solver.Value(take):
            paper.exam_date, paper.start_time = start.date(), start.time()
            paper.save()
            snapshot.append(dict(id=paper.pk, subject=paper.subject.name, examination=exam.name,
                                 start=start.isoformat(), end=end.isoformat(), seats=seats,
                                 adjacent=summary["unresolved_adjacencies"],
                                 duties=[dict(hall=h, staff=s) for (h, s), v in duties.items() if solver.Value(v)]))
    return Publication.objects.create(exam=exam, version=version + 1, papers=snapshot)


def family(request, paper_id=None):
    candidates = ExamCandidate.objects.filter(student__user=request.user) if request.user.role == "STUDENT" else (
        ExamCandidate.objects.filter(student__parents__user=request.user))
    allowed = {(c.paper_id, c.student_id): c.student
               for c in candidates.select_related("student__user", "student__school_class")}
    results = []
    for plan in latest():
        for item in plan.papers:
            seats = [s for s in item["seats"] if (item["id"], s["student_id"]) in allowed]
            if not seats:
                continue
            info = dict(id=item["id"], version=plan.version, subject=item["subject"], examination=item["examination"],
                        exam_date=item["start"][:10], start_time=item["start"][11:], room=seats[0]["room__name"],
                        candidate_count=len(seats))
            if paper_id == item["id"]:
                halls = defaultdict(list)
                for seat in seats:
                    learner = allowed[item["id"], seat["student_id"]]
                    seat.update({"name": learner.user.get_full_name() or learner.user.username,
                                 "class": str(learner.school_class), "class_id": learner.school_class_id,
                                 "admission_number": learner.admission_number})
                    halls[seat["room_id"]].append(seat)
                output = []
                for hall_id, rows in halls.items():
                    hall = Room.objects.filter(pk=hall_id).first()
                    height, width = hall.seating_grid if hall else (None, None)
                    output.append(dict(room=rows[0]["room__name"], seats=rows, rows=height, columns=width))
                return JsonResponse({"paper": info, "halls": output})
            results.append(info)
    if paper_id is not None:
        return JsonResponse({"error": "Published seat unavailable."}, status=403)
    return JsonResponse({"results": results})


@csrf_exempt
@require_http_methods(["GET", "POST"])
@jwt_role_required("SUPER_ADMIN", "PRINCIPAL")
def plans(request, exam_id):
    if request.method == "POST":
        try:
            plan = publish(exam_id, int(request.GET.get("expected", 0)))
        except (ValidationError, ValueError) as exc:
            return JsonResponse({"error": str(exc)}, status=409)
        return JsonResponse({"version": plan.version, "adjacent": sum(p["adjacent"] for p in plan.papers)})
    query = Publication.objects.filter(exam_id=exam_id)
    if request.GET.get("version", "").isdigit():
        query = query.filter(version=request.GET["version"])
    plan = query.order_by("-version").first()
    if not plan:
        return JsonResponse({"error": "No publication."}, status=404)
    duty = request.GET.get("export") == "duties"
    response = HttpResponse(content_type="text/csv")
    response["Content-Disposition"] = 'attachment; filename="exam-%s-v%s.csv"' % (exam_id, plan.version)
    writer = csv.writer(response)
    writer.writerow(["paper_id", "start", "end", "hall_id", "staff_id" if duty else "student_id", "seat"])
    for item in plan.papers:
        for row in item["duties" if duty else "seats"]:
            writer.writerow([item["id"], item["start"], item["end"], row.get("hall", row.get("room_id")),
                             row.get("staff", row.get("student_id")), row.get("seat_number", "")])
    return response
