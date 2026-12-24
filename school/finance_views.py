from decimal import Decimal

from django.db.models import Sum
from django.http import JsonResponse
from django.views.decorators.http import require_http_methods

from accounts.authentication import jwt_login_required
from .models import Invoice


FINANCE_ROLES = ("SUPER_ADMIN", "PRINCIPAL", "ACCOUNTANT")


def _visible_invoices(user):
    if user.has_role(*FINANCE_ROLES):
        return Invoice.objects.all()
    if user.has_role("STUDENT"):
        return Invoice.objects.filter(student__user=user)
    if user.has_role("PARENT"):
        return Invoice.objects.filter(student__parents__user=user).distinct()
    return None


@require_http_methods(["GET"])
@jwt_login_required
def invoices_api(request):
    """List only invoices the current student, parent, or finance role may see."""
    invoices = _visible_invoices(request.user)
    if invoices is None:
        return JsonResponse({"error": "You cannot view invoices."}, status=403)

    results = []
    for invoice in invoices.select_related("term", "student__user", "student__school_class").annotate(paid_amount=Sum("payments__amount")):
        paid_amount = invoice.paid_amount or Decimal("0")
        row = {
            "id": invoice.id,
            "number": invoice.number,
            "term": str(invoice.term),
            "status": invoice.status,
            "total": str(invoice.total),
            "paid": str(paid_amount),
            "balance": str(invoice.total - paid_amount),
            "due_date": invoice.due_date.isoformat() if invoice.due_date else None,
        }
        if request.user.has_role(*FINANCE_ROLES):
            row["student"] = invoice.student.user.get_full_name() or invoice.student.user.username
            row["class_name"] = str(invoice.student.school_class) if invoice.student.school_class_id else "Class not assigned"
        results.append(row)

    return JsonResponse({"results": results})
