import json

from django.db import transaction
from django.db.models import Count, Q, Sum
from django.http import JsonResponse
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods

from accounts.authentication import jwt_login_required
from .publication import released_grades
from .models import (
    AttendanceRecord,
    DisciplinaryIncident,
    InventoryItem,
    LeaveType,
    LeaveRequest,
    LibraryBook,
    LibraryLoan,
    MedicalRecord,
    Payment,
    ParentNotificationPreference,
    StudentProfile,
    StudentTransport,
    StaffProfile,
    StaffPerformanceRecord,
    StockTransaction,
    TransportRoute,
    TimetableEntry,
)


PARENT_ROLES = ("PARENT",)
OPERATIONS_ROLES = ("SUPER_ADMIN", "PRINCIPAL", "HR")


def _student_summary(student):
    attendance = AttendanceRecord.objects.filter(student=student)
    invoices = student.invoices.annotate(paid_total=Sum("payments__amount", filter=Q(payments__reversal__isnull=True)))
    invoice_rows = []
    for invoice in invoices:
        paid = invoice.paid_total or 0
        invoice_rows.append({
            "number": invoice.number,
            "total": str(invoice.total),
            "paid": str(paid),
            "balance": str(invoice.total - paid),
            "status": invoice.status,
            "due_date": invoice.due_date.isoformat() if invoice.due_date else None,
        })
    return {
        "id": student.id,
        "name": student.user.get_full_name() or student.user.username,
        "admission_number": student.admission_number,
        "class": str(student.school_class),
        "attendance": {
            "present": attendance.filter(status="PRESENT").count(),
            "absent": attendance.filter(status="ABSENT").count(),
            "late": attendance.filter(status="LATE").count(),
            "excused": attendance.filter(status="EXCUSED").count(),
        },
        "grades": released_grades(student),
        "library": [
            {"title": loan.book.title, "due_date": loan.due_date.isoformat(), "status": loan.status}
            for loan in LibraryLoan.objects.filter(borrower=student.user).select_related("book").order_by("-borrowed_at")[:10]
        ],
        "transport": (
            {"route": student.transport.route.name, "pickup_stop": student.transport.pickup_stop}
            if hasattr(student, "transport") and student.transport.active else None
        ),
        "calendar": [
            {"weekday": entry.weekday, "subject": entry.subject.name, "start": entry.start_time.isoformat(), "end": entry.end_time.isoformat()}
            for entry in TimetableEntry.objects.filter(school_class=student.school_class, published=True).select_related("subject").order_by("weekday", "start_time")[:30]
        ],
    }


@require_http_methods(["GET"])
@jwt_login_required
def parent_portal_api(request):
    if not request.user.has_role(*PARENT_ROLES) or not hasattr(request.user, "parent_profile"):
        return JsonResponse({"error": "Only linked parents can view the family portal."}, status=403)
    students = request.user.parent_profile.students.select_related("user", "school_class").order_by("admission_number")
    return JsonResponse({"children": [_student_summary(student) for student in students]})


@csrf_exempt
@require_http_methods(["GET", "PATCH"])
@jwt_login_required
def parent_preferences_api(request):
    if not request.user.has_role(*PARENT_ROLES) or not hasattr(request.user, "parent_profile"):
        return JsonResponse({"error": "Only linked parents can manage notification preferences."}, status=403)
    preferences, _ = ParentNotificationPreference.objects.get_or_create(user=request.user)
    if request.method == "GET":
        return JsonResponse({"attendance": preferences.attendance, "results": preferences.results, "fees": preferences.fees, "calendar": preferences.calendar})
    try:
        import json
        payload = json.loads(request.body or "{}")
    except (ValueError, UnicodeDecodeError):
        return JsonResponse({"error": "Request body must be valid JSON."}, status=400)
    allowed = {"attendance", "results", "fees", "calendar"}
    for key, value in payload.items():
        if key in allowed:
            setattr(preferences, key, bool(value))
    preferences.save(update_fields=[*allowed, "updated_at"])
    return JsonResponse({"attendance": preferences.attendance, "results": preferences.results, "fees": preferences.fees, "calendar": preferences.calendar})


@require_http_methods(["GET"])
@jwt_login_required
def parent_notifications_api(request):
    if not request.user.has_role(*PARENT_ROLES) or not hasattr(request.user, "parent_profile"):
        return JsonResponse({"error": "Only linked parents can view family notifications."}, status=403)
    notifications = request.user.notifications.order_by("-created_at")[:50]
    return JsonResponse({"results": [{"id": item.id, "title": item.title, "body": item.body, "read": item.read_at is not None, "created_at": item.created_at.isoformat()} for item in notifications]})


@require_http_methods(["GET"])
@jwt_login_required
def practice_catalog_api(request):
    """Expose only published student results as the starting catalog for practice."""
    if not request.user.has_role("STUDENT") or not hasattr(request.user, "student_profile"):
        return JsonResponse({"error": "Only students can view the practice catalog."}, status=403)
    student = request.user.student_profile
    grades = (
        student.grades
        .filter(assessment__term__report_cards__student=student, assessment__term__report_cards__published=True)
        .select_related("assessment__subject", "assessment__term__session", "assessment__school_class")
        .order_by("assessment__subject__name", "assessment__date")
    )
    results = []
    seen = set()
    for grade in grades:
        assessment = grade.assessment
        if assessment.id in seen:
            continue
        seen.add(assessment.id)
        results.append({
            "id": assessment.id,
            "title": assessment.title,
            "subject": assessment.subject.name,
            "class_name": str(assessment.school_class or student.school_class),
            "term": str(assessment.term),
            "max_score": float(assessment.max_score),
            "date": assessment.date.isoformat() if assessment.date else None,
        })
    return JsonResponse({"results": results})


@require_http_methods(["GET"])
@jwt_login_required
def operations_api(request):
    if not request.user.has_role(*OPERATIONS_ROLES):
        return JsonResponse({"error": "You cannot view operational records."}, status=403)
    leave = LeaveRequest.objects.select_related("staff__user", "leave_type").order_by("-created_at")[:20]
    inventory = InventoryItem.objects.order_by("name")[:100]
    loans = LibraryLoan.objects.select_related("book", "borrower").order_by("-borrowed_at")[:20]
    response = {
        "leave": [
            {"id": item.id, "staff": item.staff.user.get_full_name() or item.staff.user.username,
             "type": item.leave_type.name, "start": item.start_date.isoformat(), "end": item.end_date.isoformat(),
             "status": item.status}
            for item in leave
        ],
        "performance": [
            {"id": item.id, "staff": item.staff.user.get_full_name() or item.staff.user.username, "period": item.period.isoformat(), "rating": item.rating, "status": item.status, "notes": item.notes}
            for item in StaffPerformanceRecord.objects.select_related("staff__user").order_by("-period")[:50]
        ],
        "inventory": [
            {"id": item.id, "name": item.name, "sku": item.sku, "quantity": item.quantity,
             "reorder_level": item.reorder_level, "unit": item.unit}
            for item in inventory
        ],
        "library": [
            {"id": loan.id, "title": loan.book.title, "borrower": loan.borrower.get_full_name() or loan.borrower.username,
             "due_date": loan.due_date.isoformat(), "status": loan.status}
            for loan in loans
        ],
    }
    if request.GET.get("workspace") == "1":
        response["staff"] = [{"id": item.id, "name": str(item)}
                             for item in StaffProfile.objects.filter(user__is_active=True).select_related("user")]
        response["leaveTypes"] = list(LeaveType.objects.values("id", "name"))
        response["routes"] = list(TransportRoute.objects.values("id", "name"))
        response["transport"] = [
            {"id": student.id, "name": student.admission_number,
             "route": getattr(getattr(student, "transport", None), "route_id", None),
             "stop": getattr(getattr(student, "transport", None), "pickup_stop", ""),
             "active": getattr(getattr(student, "transport", None), "active", False)}
            for student in StudentProfile.objects.filter(user__is_active=True).select_related("transport")
        ]
    if request.user.has_role("SUPER_ADMIN", "PRINCIPAL", "HR"):
        response["sensitive_counts"] = {
            "disciplinary": DisciplinaryIncident.objects.count(),
            "medical": MedicalRecord.objects.count(),
        }
    return JsonResponse(response)


@csrf_exempt
@require_http_methods(["POST"])
@jwt_login_required
def operations_performance_api(request):
    if not _operations_user(request):
        return JsonResponse({"error": "You cannot manage staff performance records."}, status=403)
    try:
        payload = json.loads(request.body or "{}")
        staff = StaffProfile.objects.get(pk=int(payload.get("staff_id")))
        from datetime import date
        period = date.fromisoformat(payload["period"])
        rating = int(payload["rating"])
        if rating < 1 or rating > 5:
            raise ValueError
    except (KeyError, TypeError, ValueError, json.JSONDecodeError, StaffProfile.DoesNotExist):
        return JsonResponse({"error": "staff_id, period and a rating from 1 to 5 are required."}, status=400)
    record, created = StaffPerformanceRecord.objects.update_or_create(
        staff=staff, period=period,
        defaults={"reviewer": request.user, "rating": rating, "notes": str(payload.get("notes", "")), "status": str(payload.get("status", "DRAFT")).upper()},
    )
    return JsonResponse({"id": record.id, "created": created, "status": record.status}, status=201 if created else 200)


def _operations_user(request):
    return request.user.has_role(*OPERATIONS_ROLES)


@csrf_exempt
@require_http_methods(["POST"])
@jwt_login_required
@transaction.atomic
def operations_leave_api(request):
    if not _operations_user(request):
        return JsonResponse({"error": "You cannot manage leave records."}, status=403)
    from datetime import date
    payload = json.loads(request.body or "{}")
    try:
        staff_id = int(payload.get("staff_id"))
        leave_type = LeaveType.objects.get(pk=int(payload.get("leave_type_id")))
        start = date.fromisoformat(payload["start_date"])
        end = date.fromisoformat(payload["end_date"])
        staff = StaffProfile.objects.select_for_update().get(pk=staff_id)
    except (KeyError, TypeError, ValueError, LeaveType.DoesNotExist, StaffProfile.DoesNotExist, json.JSONDecodeError):
        return JsonResponse({"error": "staff_id, leave_type_id and valid start/end dates are required."}, status=400)
    if end < start:
        return JsonResponse({"error": "Leave end date cannot precede its start date."}, status=400)
    conflict = LeaveRequest.objects.filter(staff=staff, start_date__lte=end, end_date__gte=start).exclude(status__in=["REJECTED", "CANCELLED"]).exists()
    if conflict:
        return JsonResponse({"error": "This staff member already has an overlapping leave request."}, status=409)
    leave = LeaveRequest.objects.create(staff=staff, leave_type=leave_type, start_date=start, end_date=end, reason=str(payload.get("reason", "")))
    return JsonResponse({"id": leave.id, "status": leave.status}, status=201)


@csrf_exempt
@require_http_methods(["POST"])
@jwt_login_required
def inventory_transaction_api(request):
    if not _operations_user(request):
        return JsonResponse({"error": "You cannot manage inventory."}, status=403)
    try:
        payload = json.loads(request.body or "{}")
        item_id = int(payload.get("item_id"))
        quantity = int(payload.get("quantity"))
        transaction_type = str(payload.get("transaction_type", "")).upper()
        if transaction_type not in {"IN", "OUT"} or quantity <= 0:
            raise ValueError
    except (TypeError, ValueError, json.JSONDecodeError):
        return JsonResponse({"error": "item_id, a positive quantity and IN or OUT are required."}, status=400)
    with transaction.atomic():
        item = InventoryItem.objects.select_for_update().filter(pk=item_id).first()
        if item is None:
            return JsonResponse({"error": "Inventory item not found."}, status=404)
        if transaction_type == "OUT" and item.quantity < quantity:
            return JsonResponse({"error": "Stock underflow: requested quantity exceeds current stock.", "available": item.quantity}, status=409)
        item.quantity += quantity if transaction_type == "IN" else -quantity
        item.save(update_fields=["quantity", "updated_at"])
        record = StockTransaction.objects.create(item=item, transaction_type=transaction_type, quantity=quantity, note=str(payload.get("note", "")), recorded_by=request.user)
    return JsonResponse({"id": record.id, "item_id": item.id, "quantity": item.quantity}, status=201)


@csrf_exempt
@require_http_methods(["POST"])
@jwt_login_required
@transaction.atomic
def library_return_api(request, loan_id):
    if not _operations_user(request):
        return JsonResponse({"error": "You cannot manage library loans."}, status=403)
    loan = LibraryLoan.objects.select_for_update().filter(pk=loan_id).first()
    if loan is None:
        return JsonResponse({"error": "Library loan not found."}, status=404)
    if loan.status == "RETURNED":
        return JsonResponse({"id": loan.id, "status": loan.status, "duplicate": True})
    with transaction.atomic():
        loan.status = "RETURNED"
        loan.returned_at = timezone.now()
        loan.save(update_fields=["status", "returned_at", "updated_at"])
        book = LibraryBook.objects.select_for_update().get(pk=loan.book_id)
        book.available_copies = min(book.copies, book.available_copies + 1)
        book.save(update_fields=["available_copies", "updated_at"])
    return JsonResponse({"id": loan.id, "status": loan.status})


@csrf_exempt
@require_http_methods(["POST"])
@jwt_login_required
def transport_assignment_api(request, student_id):
    if not _operations_user(request):
        return JsonResponse({"error": "You cannot manage transport assignments."}, status=403)
    try:
        payload = json.loads(request.body or "{}")
        student = StudentProfile.objects.get(pk=student_id)
        route = TransportRoute.objects.get(pk=int(payload.get("route_id")))
    except (StudentProfile.DoesNotExist, TransportRoute.DoesNotExist, TypeError, ValueError, json.JSONDecodeError):
        return JsonResponse({"error": "Student and route are required."}, status=400)
    assignment, created = StudentTransport.objects.update_or_create(student=student, defaults={"route": route, "pickup_stop": str(payload.get("pickup_stop", "")), "active": bool(payload.get("active", True))})
    return JsonResponse({"id": assignment.id, "route": route.name, "created": created})


@require_http_methods(["GET"])
@jwt_login_required
def sensitive_student_records_api(request, student_id):
    if not request.user.has_role("SUPER_ADMIN", "PRINCIPAL"):
        return JsonResponse({"error": "Sensitive records are restricted to operations roles."}, status=403)
    student = StudentProfile.objects.filter(pk=student_id).first()
    if student is None:
        return JsonResponse({"error": "Student not found."}, status=404)
    return JsonResponse({
        "disciplinary": list(DisciplinaryIncident.objects.filter(student=student).values("id", "incident_date", "category", "description", "action_taken", "resolved")),
        "medical": list(MedicalRecord.objects.filter(student=student).values("id", "visit_date", "complaint", "diagnosis", "treatment", "emergency_contacted")),
    })
