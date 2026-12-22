"""Domain 2 - Algorithmic Optimization Engine.

Two independent engines live here:

* ``generate_timetable``  - a Google OR-Tools CP-SAT model that builds a
  conflict-free weekly timetable for a term.
* ``allocate_exam_seating`` - a greedy, adjacency-aware seat allocator that
  spreads candidates across one or more halls.

Both replace the naive placeholders that used to live in ``services.py``
(a first-fit greedy timetable and a sequential seat-numbering scheme), while
keeping the same model shapes so the rest of the app (admin, existing
services, tests) doesn't need to change.
"""

import heapq
import math
from collections import defaultdict, deque
from datetime import date, datetime, time, timedelta

from django.core.exceptions import ValidationError
from django.db import transaction

from ortools.sat.python import cp_model

from .models import (
    ExamCandidate,
    Room,
    SchoolClass,
    SubjectAssignment,
    TeacherUnavailablePeriod,
    TimetableEntry,
    TimetablePeriod,
    Term,
)

# --------------------------------------------------------------------------
# Timetable engine (CP-SAT)
# --------------------------------------------------------------------------

WEEKDAYS = (1, 2, 3, 4, 5)  # Monday..Friday - matches TimetableEntry.WEEKDAYS
PERIODS_PER_DAY = 8
PERIOD_MINUTES = 40
DAY_START = time(8, 0)
SOLVER_TIME_LIMIT_SECONDS = 30


@transaction.atomic
def generate_timetable(
    term,
    assignments=None,
    rooms=None,
    weekdays=WEEKDAYS,
    periods_per_day=PERIODS_PER_DAY,
    period_minutes=PERIOD_MINUTES,
    day_start=DAY_START,
    replace_existing=True,
    time_limit_seconds=SOLVER_TIME_LIMIT_SECONDS,
):
    """Build a conflict-free weekly timetable for ``term`` with CP-SAT.

    Hard constraints (always satisfied, or the solve fails outright):
      - a teacher is never double-booked in the same slot
      - a class is never double-booked in the same slot (one subject at a time)
      - a room is never double-booked in the same slot

    Soft constraint (optimized for, but won't make the problem infeasible):
      - subjects flagged ``Subject.is_difficult`` are spread across different
        days per class instead of being clustered on one day.

    Returns a summary dict; persists the winning assignment as
    ``TimetableEntry`` rows.
    """
    # Lock the term row before reading the current schedule. Manual/API writes
    # take the same lock, serializing conflict validation and regeneration.
    term = Term.objects.select_for_update().get(pk=term.pk)
    assignment_query = assignments if assignments is not None else SubjectAssignment.objects.filter(term=term)
    if hasattr(assignment_query, "select_related"):
        assignment_query = assignment_query.select_related("teacher", "subject", "school_class")
    assignments = list(assignment_query)
    if not assignments:
        raise ValidationError("No subject assignments were found for this term.")

    rooms = list(rooms if rooms is not None else Room.objects.all())
    if not rooms:
        raise ValidationError("Add at least one classroom before generating the timetable.")

    teaching_periods = list(TimetablePeriod.objects.filter(period_type="TEACHING").order_by("number"))
    if not teaching_periods:
        # Keep compatibility with databases that have not yet configured a
        # school day; normal installations seed the editable default periods.
        teaching_periods = []
        for period_index in range(periods_per_day):
            anchor = datetime.combine(date.today(), day_start) + timedelta(minutes=period_minutes * period_index)
            teaching_periods.append(
                TimetablePeriod(
                    pk=None,
                    number=period_index + 1,
                    label=f"Period {period_index + 1}",
                    start_time=anchor.time(),
                    end_time=(anchor + timedelta(minutes=period_minutes)).time(),
                )
            )

    weekdays = tuple(weekdays)
    valid_weekdays = {day for day, _label in TimetableEntry.WEEKDAYS}
    if not weekdays or any(day not in valid_weekdays for day in weekdays) or len(set(weekdays)) != len(weekdays):
        raise ValidationError("Choose one or more valid weekdays (Monday=1 through Friday=5).")
    if any(assignment.term_id != term.id for assignment in assignments):
        raise ValidationError("All teacher assignments must belong to the selected term.")
    if any(assignment.periods_per_week < 1 for assignment in assignments):
        raise ValidationError("Every subject assignment must request at least one lesson per week.")

    slots = [(day, period) for day in weekdays for period in teaching_periods]
    if not slots:
        raise ValidationError("Configure at least one teaching period in the school schedule.")
    model = cp_model.CpModel()

    # One "session" per (assignment, k-th period of the week it needs).
    session_specs = [
        (assignment, k)
        for assignment in assignments
        for k in range(assignment.periods_per_week)
    ]

    x = {}
    for session_index in range(len(session_specs)):
        for slot_id in range(len(slots)):
            for room_index in range(len(rooms)):
                x[session_index, slot_id, room_index] = model.NewBoolVar(
                    f"x_{session_index}_{slot_id}_{room_index}"
                )

    # Every requested weekly lesson lands in one teaching period and room.
    for s_idx in range(len(session_specs)):
        model.AddExactlyOne(
            x[s_idx, slot_id, room_index]
            for slot_id in range(len(slots))
            for room_index in range(len(rooms))
        )

    sessions_by_teacher, sessions_by_class = defaultdict(list), defaultdict(list)
    difficult_sessions_by_class = defaultdict(list)

    for s_idx, (assignment, _k) in enumerate(session_specs):
        sessions_by_teacher[assignment.teacher_id].append(s_idx)
        sessions_by_class[assignment.school_class_id].append(s_idx)
        if assignment.subject.is_difficult:
            difficult_sessions_by_class[assignment.school_class_id].append(s_idx)

    # A class, teacher, and physical room can each occupy at most one lesson
    # per school period. Rooms are selected per lesson, not assigned round-robin
    # to classes, so available capacity is used without artificial conflicts.
    for slot_id in range(len(slots)):
        for indices in sessions_by_teacher.values():
            model.Add(sum(x[s, slot_id, r] for s in indices for r in range(len(rooms))) <= 1)
        for indices in sessions_by_class.values():
            model.Add(sum(x[s, slot_id, r] for s in indices for r in range(len(rooms))) <= 1)
        for room_index in range(len(rooms)):
            model.Add(sum(x[s, slot_id, room_index] for s in range(len(session_specs))) <= 1)

    unavailable = set(
        TeacherUnavailablePeriod.objects.filter(weekday__in=weekdays)
        .values_list("teacher_id", "weekday", "period_id")
    )
    for s_idx, (assignment, _k) in enumerate(session_specs):
        for slot_id, (day, period) in enumerate(slots):
            if (assignment.teacher_id, day, period.pk) in unavailable:
                for room_index in range(len(rooms)):
                    model.Add(x[s_idx, slot_id, room_index] == 0)

    existing = [] if replace_existing else list(TimetableEntry.objects.filter(term=term))
    for s_idx, (assignment, _k) in enumerate(session_specs):
        for slot_id, (day, period) in enumerate(slots):
            blocking_entries = [
                entry for entry in existing
                if entry.weekday == day
                and entry.start_time < period.end_time
                and entry.end_time > period.start_time
                and (entry.school_class_id == assignment.school_class_id or entry.teacher_id == assignment.teacher_id)
            ]
            for room_index, room in enumerate(rooms):
                if blocking_entries or any(
                    entry.weekday == day
                    and entry.start_time < period.end_time
                    and entry.end_time > period.start_time
                    and entry.room_id == room.pk
                    for entry in existing
                ):
                    model.Add(x[s_idx, slot_id, room_index] == 0)

    preferences = []
    for s, (rule, index) in enumerate(session_specs):
        if rule.doubles and rule.periods_per_week % 2:
            raise ValidationError(f"{rule.subject}: double periods require an even weekly load.")
        if rule.required_room_kind and not any(room.kind == rule.required_room_kind for room in rooms):
            raise ValidationError(f"{rule.subject}: no {rule.required_room_kind} room available.")
        for slot, (day, period) in enumerate(slots):
            for r, room in enumerate(rooms):
                choice = x[s, slot, r]
                if rule.required_room_kind and room.kind != rule.required_room_kind:
                    model.Add(choice == 0)
                if rule.preferred_day and day != rule.preferred_day:
                    preferences.append(choice)
                if rule.doubles and index % 2 == 0:
                    adjacent = (slot + 1 < len(slots) and slots[slot + 1][0] == day
                                and slots[slot + 1][1].start_time == period.end_time)
                    if adjacent:
                        model.Add(choice == x[s + 1, slot + 1, r])
                    else:
                        model.Add(choice == 0)

    for teacher, indices in sessions_by_teacher.items():
        limit = session_specs[indices[0]][0].teacher.daily_limit
        for day in weekdays:
            reserved = sum(e.teacher_id == teacher and e.weekday == day for e in existing)
            model.Add(sum(x[s, slot, r] for s in indices for slot, (d, _) in enumerate(slots)
                          if d == day for r in range(len(rooms))) <= limit - reserved)

    # Fix a matching session in place. Keep its row and publication metadata on write.
    fixed = set()
    if replace_existing:
        for entry in TimetableEntry.objects.filter(term=term, locked=True):
            matches = [x[s, slot, r] for s, (rule, _) in enumerate(session_specs)
                       if (rule.teacher_id, rule.school_class_id, rule.subject_id) ==
                          (entry.teacher_id, entry.school_class_id, entry.subject_id)
                       for slot, (day, period) in enumerate(slots)
                       if day == entry.weekday and period.pk == entry.period_id
                       and period.start_time == entry.start_time and period.end_time == entry.end_time
                       for r, room in enumerate(rooms) if room.pk == entry.room_id]
            if not matches:
                raise ValidationError(f"Locked lesson {entry.pk} cannot fit the selected resources.")
            model.Add(sum(matches) == 1)
            fixed.add((entry.weekday, entry.period_id, entry.room_id))

    # Soft constraint: spread difficult subjects across the week rather than
    # stacking them on one day. For each class/day, penalise any count above 1.
    penalties = []
    for class_id, s_indices in difficult_sessions_by_class.items():
        for day in weekdays:
            day_slots = [slot_id for slot_id, (slot_day, _period) in enumerate(slots) if slot_day == day]
            day_count = sum(
                x[s_idx, slot_id, room_index]
                for s_idx in s_indices
                for slot_id in day_slots
                for room_index in range(len(rooms))
            )
            excess = model.NewIntVar(0, len(s_indices), f"excess_{class_id}_{day}")
            model.Add(excess >= day_count - 1)
            penalties.append(excess)
    if penalties or preferences:
        model.Minimize(sum(penalties) + sum(preferences))

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = time_limit_seconds
    solver.parameters.num_search_workers = 8
    status = solver.Solve(model)

    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        raise ValidationError(
                "No conflict-free timetable could be generated. Review teacher availability, "
                "weekly loads, double periods, locked lessons, teaching periods and room types."
        )

    entries = []
    for s_idx, (assignment, _k) in enumerate(session_specs):
        for slot_id, (day, period) in enumerate(slots):
            for room_index, room in enumerate(rooms):
                if solver.Value(x[s_idx, slot_id, room_index]):
                    entries.append(
                        TimetableEntry(
                            school_class=assignment.school_class,
                            subject=assignment.subject,
                            teacher=assignment.teacher,
                            room=room,
                            term=term,
                            period=period if period.pk else None,
                            weekday=day,
                            start_time=period.start_time,
                            end_time=period.end_time,
                        )
                    )
                    break
            else:
                continue
            break

    if replace_existing:
        entries = [e for e in entries if (e.weekday, e.period_id, e.room_id) not in fixed]
        TimetableEntry.objects.filter(term=term, locked=False).delete()
    TimetableEntry.objects.bulk_create(entries)

    return {
        "status": solver.StatusName(status),
        "entries_created": len(entries),
        "sessions_requested": len(session_specs),
        "rooms_used": len({entry.room_id for entry in entries}),
        "difficult_subject_day_clashes": sum(solver.Value(v) for v in penalties),
        "solve_time_seconds": round(solver.WallTime(), 3),
    }


def suggest_available_periods(term, weekday, school_class, teacher, room=None, limit=5):
    """Suggest configured teaching periods free for all requested resources."""
    suggestions = []
    for day in (weekday, *(d for d in WEEKDAYS if d != weekday)):
        for period in TimetablePeriod.objects.filter(period_type="TEACHING").order_by("number"):
            if TeacherUnavailablePeriod.objects.filter(teacher=teacher, weekday=day, period=period).exists():
                continue
            conflicts = TimetableEntry.objects.filter(
                term=term,
                weekday=day,
                start_time__lt=period.end_time,
                end_time__gt=period.start_time,
            )
            if conflicts.filter(school_class=school_class).exists():
                continue
            if conflicts.filter(teacher=teacher).exists():
                continue
            if room and conflicts.filter(room=room).exists():
                continue
            suggestions.append(
                {
                    "weekday": day,
                    "period_id": period.pk,
                    "period": period.label,
                    "start": period.start_time.isoformat(),
                    "end": period.end_time.isoformat(),
                }
            )
            if len(suggestions) >= limit:
                return suggestions
    return suggestions


# --------------------------------------------------------------------------
# Exam seating engine
# --------------------------------------------------------------------------

@transaction.atomic
def allocate_exam_seating(paper, rooms=None, columns=None):
    """Seat every candidate for ``paper``, spreading same-class students apart.

    Strategy: repeatedly seat the *largest remaining class group* into the
    next free seat (row-major order per hall), skipping a group only when
    seating it would put it directly beside (same row, previous column) or
    directly behind (same column, previous row) another student from that
    same class - and only skipping when an alternative group is available.
    This is the classic constructive heuristic for this problem: it always
    succeeds when a conflict-free arrangement is possible, and degrades
    gracefully (flagging the unavoidable clashes) when one class is too
    large to fully separate from itself.

    Candidates are distributed across ``rooms`` (default: the paper's own
    hall plus any configured overflow halls) in the order given, filling
    one hall before spilling into the next.
    """
    candidates = list(
        ExamCandidate.objects.filter(paper=paper)
        .select_related("student__school_class")
        .order_by("student__school_class_id", "student_id")
    )
    if not candidates:
        raise ValidationError("This exam paper has no registered candidates.")

    room_pool = list(dict.fromkeys(rooms if rooms is not None else paper.available_rooms))
    if not room_pool:
        raise ValidationError("At least one room must be available for exam seating.")

    total_capacity = sum(room.capacity for room in room_pool)
    if len(candidates) > total_capacity:
        raise ValidationError(
            f"{len(candidates)} candidates are registered but only {total_capacity} seats "
            f"are available across {len(room_pool)} room(s)."
        )

    groups = defaultdict(deque)
    for candidate in candidates:
        groups[candidate.student.school_class_id].append(candidate)
    # Max-heap (via negated counts) keyed by remaining group size, so the
    # biggest outstanding class is always the next one offered a seat.
    heap = [(-len(members), class_id) for class_id, members in groups.items()]
    heapq.heapify(heap)

    seated = []
    unresolved_adjacencies = 0

    for room in room_pool:
        if not heap:
            break
        rows, cols = room.seating_grid
        if columns:
            cols = columns
            rows = math.ceil(room.capacity / cols)
        grid_class = {}  # (row, col) -> class_id already seated there, for neighbour checks
        seats_filled = 0

        for row in range(rows):
            for col in range(cols):
                if seats_filled >= room.capacity or not heap:
                    break
                blocked = set()
                if col > 0 and (row, col - 1) in grid_class:
                    blocked.add(grid_class[(row, col - 1)])
                if row > 0 and (row - 1, col) in grid_class:
                    blocked.add(grid_class[(row - 1, col)])

                deferred = []
                chosen_class_id, forced = None, False
                while heap:
                    neg_count, class_id = heapq.heappop(heap)
                    if class_id in blocked and heap:
                        deferred.append((neg_count, class_id))
                        continue
                    chosen_class_id, forced = class_id, class_id in blocked
                    break
                for item in deferred:
                    heapq.heappush(heap, item)
                if chosen_class_id is None:
                    break  # heap emptied entirely (only deferred items remain to restore)
                if forced:
                    unresolved_adjacencies += 1

                candidate = groups[chosen_class_id].popleft()
                candidate.room = room
                candidate.row = row + 1
                candidate.column = col + 1
                candidate.seat_number = row * cols + col + 1
                seated.append(candidate)
                grid_class[(row, col)] = chosen_class_id
                seats_filled += 1

                if groups[chosen_class_id]:
                    heapq.heappush(heap, (-len(groups[chosen_class_id]), chosen_class_id))
            if seats_filled >= room.capacity or not heap:
                continue

    ExamCandidate.objects.bulk_update(seated, ["room", "row", "column", "seat_number"])
    return {
        "seated": len(seated),
        "rooms_used": len({c.room_id for c in seated}),
        "unresolved_adjacencies": unresolved_adjacencies,
    }
