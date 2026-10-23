import json
from decimal import Decimal, InvalidOperation

from django.core.exceptions import ValidationError
from django.db.models import Sum
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods
from django.conf import settings

from accounts.authentication import jwt_login_required
from .finance_services import (
    initialize_paystack_transaction,
    invoice_id_from_reference,
    verify_paystack_transaction,
    verify_webhook_signature,
)
from .models import Invoice


FINANCE_ROLES = ("SUPER_ADMIN", "PRINCIPAL", "ACCOUNTANT")
PAYER_ROLES = ("STUDENT", "PARENT")


def _visible_invoices(user):
    if user.has_role(*FINANCE_ROLES):
        return Invoice.objects.all()
    if user.has_role("STUDENT"):
        return Invoice.objects.filter(student__user=user)
    if user.has_role("PARENT"):
        return Invoice.objects.filter(student__parents__user=user).distinct()
    return None


def _json_body(request):
    try:
        return json.loads(request.body or "{}")
    except (json.JSONDecodeError, UnicodeDecodeError):
        return None


@require_http_methods(["GET"])
@jwt_login_required
def invoices_api(request):
    """List only invoices the current student, parent, or finance role may see."""
    invoices = _visible_invoices(request.user)
    if invoices is None:
        return JsonResponse({"error": "You cannot view invoices."}, status=403)

    results = []
    for invoice in invoices.select_related("term").annotate(paid_amount=Sum("payments__amount")):
        paid_amount = invoice.paid_amount or Decimal("0")
        results.append(
            {
                "id": invoice.id,
                "number": invoice.number,
                "term": str(invoice.term),
                "status": invoice.status,
                "total": str(invoice.total),
                "paid": str(paid_amount),
                "balance": str(invoice.total - paid_amount),
                "due_date": invoice.due_date.isoformat() if invoice.due_date else None,
            }
        )

    return JsonResponse({"results": results})


@require_http_methods(["POST"])
@jwt_login_required
def paystack_initialize_api(request):
    """Initialize checkout only for an invoice owned by the signed-in payer."""
    if not request.user.has_role(*PAYER_ROLES):
        return JsonResponse({"error": "Only a student or parent can start invoice checkout."}, status=403)

    payload = _json_body(request)
    if not isinstance(payload, dict) or not payload.get("invoice_id"):
        return JsonResponse({"error": "A valid invoice_id is required."}, status=400)

    invoices = _visible_invoices(request.user)
    try:
        invoice = invoices.get(pk=payload["invoice_id"])
    except (Invoice.DoesNotExist, ValueError, TypeError):
        # Return 404 for invoices owned by another user to avoid leaking their existence.
        return JsonResponse({"error": "Invoice not found."}, status=404)

    try:
        amount = Decimal(str(payload["amount"])) if payload.get("amount") is not None else None
        origin = request.headers.get("Origin", "").rstrip("/")
        configured_frontend = getattr(settings, "FRONTEND_URL", "").rstrip("/")
        callback_origin = configured_frontend or (
            origin if origin and origin in settings.CORS_ALLOWED_ORIGINS else ""
        )
        if not callback_origin:
            return JsonResponse(
                {"error": "Set FRONTEND_URL or allow the frontend origin before enabling online payments."},
                status=503,
            )
        callback_url = f"{callback_origin}/finance/callback"
        result = initialize_paystack_transaction(
            invoice, email=request.user.email, callback_url=callback_url, amount=amount
        )
    except (InvalidOperation, ValueError):
        return JsonResponse({"error": "The payment amount is invalid."}, status=400)
    except ValidationError as error:
        return JsonResponse({"error": str(error)}, status=422)
    return JsonResponse(result)


@csrf_exempt
@require_http_methods(["POST"])
@jwt_login_required
def paystack_verify_api(request):
    """Verify the provider reference and record payment only for the caller's invoice."""
    if not request.user.has_role(*PAYER_ROLES):
        return JsonResponse({"error": "Only a student or parent can verify a checkout."}, status=403)
    payload = _json_body(request)
    reference = payload.get("reference") if isinstance(payload, dict) else None
    invoice_id = invoice_id_from_reference(reference) if isinstance(reference, str) else None
    if invoice_id is None:
        return JsonResponse({"error": "A valid payment reference is required."}, status=400)

    invoice = _visible_invoices(request.user).filter(pk=invoice_id).first()
    if invoice is None:
        return JsonResponse({"error": "Payment reference not found."}, status=404)
    try:
        result = verify_paystack_transaction(reference, invoice=invoice)
    except ValidationError as error:
        return JsonResponse({"error": str(error)}, status=422)
    return JsonResponse(result)


@csrf_exempt
@require_http_methods(["POST"])
def paystack_webhook_api(request):
    """Process signed Paystack charge-success events idempotently."""
    try:
        if not verify_webhook_signature(request.body, request.headers.get("x-paystack-signature")):
            return JsonResponse({"error": "Invalid Paystack webhook signature."}, status=401)
    except ValidationError as error:
        return JsonResponse({"error": str(error)}, status=503)

    payload = _json_body(request)
    if not isinstance(payload, dict):
        return JsonResponse({"error": "Invalid webhook payload."}, status=400)
    if payload.get("event") != "charge.success":
        return JsonResponse({"received": True, "processed": False})
    data = payload.get("data")
    reference = data.get("reference") if isinstance(data, dict) else None
    invoice_id = invoice_id_from_reference(reference) if isinstance(reference, str) else None
    if invoice_id is None:
        return JsonResponse({"error": "Unknown payment reference."}, status=400)
    invoice = Invoice.objects.filter(pk=invoice_id).first()
    if invoice is None:
        return JsonResponse({"error": "Invoice not found."}, status=404)
    try:
        result = verify_paystack_transaction(reference, invoice=invoice)
    except ValidationError as error:
        return JsonResponse({"error": str(error)}, status=422)
    return JsonResponse({"received": True, "processed": result["status"] in ("success", "already_recorded")})
