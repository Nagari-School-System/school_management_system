import csv
import json
from contextlib import nullcontext
from datetime import date
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from threading import Lock

from django.core.exceptions import ValidationError
from django.db import connection, transaction, IntegrityError
from django.http import HttpResponse, JsonResponse
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods

from accounts.authentication import jwt_role_required
from school.models import AuditLog, Invoice, Payment, ParentStudent
from school.services import record_payment
from .models import Adjustment, Instalment

ROLES = ("SUPER_ADMIN", "PRINCIPAL", "ACCOUNTANT")
_local_lock = Lock()


def money(value):
    amount = Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    if not amount.is_finite() or not 0 < amount < 10**10:
        raise ValidationError("Enter a positive amount within the invoice limit.")
    return amount


def summary(invoice):
    payments = list(invoice.payments.select_related("reversal").order_by("pk"))
    paid = sum((p.amount for p in payments if not hasattr(p, "reversal")), Decimal("0"))
    schedule = list(invoice.instalments.all())
    today = timezone.localdate()
    due = sum((row.amount for row in schedule if row.due < today), Decimal("0"))
    if not schedule and invoice.due_date and invoice.due_date < today:
        due = invoice.total
    return dict(paid=str(paid), balance=str(invoice.total - paid if invoice.status != "VOID" else 0),
                arrears=str(max(0, due - paid) if invoice.status != "VOID" else 0),
                instalments=[dict(due=row.due, amount=row.amount) for row in schedule],
                adjustments=list(invoice.adjustments.values("kind", "amount")),
                receipts=[dict(number=f"NG-{p.pk:08d}", amount=p.amount, reversed=hasattr(p, "reversal"))
                          for p in payments])


def post(actor, invoice_id, data):
    if not actor.has_role(*ROLES):
        raise ValidationError("Finance access required.")
    with (_local_lock if connection.vendor == "sqlite" else nullcontext()), transaction.atomic():
        invoice = Invoice.objects.select_for_update().get(pk=invoice_id)
        if invoice.status == "VOID":
            raise ValidationError("Cancelled invoice.")
        kind = data["kind"]
        if kind == "payment":
            reference = str(data["reference"]).strip()
            method = data.get("method", "CASH")
            if not reference or len(reference) > 80 or method not in ("BANK", "CARD", "CASH"):
                raise ValidationError("Invalid reference or method.")
            payment = record_payment(invoice, money(data["amount"]), method, reference, actor)
            return {"receipt": f"NG-{payment.pk:08d}"}
        if kind == "plan":
            rows = [Instalment(invoice=invoice, due=date.fromisoformat(row["due"]), amount=money(row["amount"]))
                    for row in data["instalments"]]
            if not rows or sum(row.amount for row in rows) != invoice.total:
                raise ValidationError("Instalments must match the net invoice total.")
            invoice.instalments.all().delete()
            Instalment.objects.bulk_create(rows)
        elif kind in ("sibling", "scholarship", "reverse"):
            reason = data.get("reason")
            if not isinstance(reason, str) or not reason.strip():
                raise ValidationError("Enter the reason for this adjustment.")
            payment = None
            if kind == "reverse":
                payment = invoice.payments.get(pk=int(str(data["receipt"]).removeprefix("NG-")))
                amount = payment.amount
            else:
                if kind == "scholarship" and not actor.has_role("SUPER_ADMIN", "PRINCIPAL"):
                    raise ValidationError("School leadership must approve scholarships.")
                if kind == "sibling" and not ParentStudent.objects.filter(
                        parent__in=invoice.student.parents.all()).exclude(student=invoice.student).exists():
                    raise ValidationError("No linked sibling.")
                amount = money(data["amount"])
                if amount > Decimal(summary(invoice)["balance"]):
                    raise ValidationError("Credit exceeds remaining balance.")
                invoice.total -= amount
                # Apply credits to the last unpaid amounts first.
                remaining = amount
                for part in invoice.instalments.order_by("-due"):
                    if remaining <= 0:
                        break
                    used = min(part.amount, remaining)
                    part.amount -= used
                    remaining -= used
                    if part.amount:
                        part.save()
                    else:
                        part.delete()
            Adjustment.objects.create(invoice=invoice, kind=kind, amount=amount, reversal_of=payment,
                                      approved_by=actor, reason=reason.strip()[:200])
            paid = Decimal(summary(invoice)["paid"])
            invoice.status = "PAID" if paid == invoice.total else "PARTIAL" if paid else "OPEN"
            invoice.save()
        else:
            raise ValidationError("Unknown action.")
        AuditLog.objects.create(actor=actor, model_name="Invoice", action="UPDATE",
                                object_id=str(invoice.pk), details={"kind": kind, "changes": "[redacted]"})
        return summary(invoice)


@csrf_exempt
@require_http_methods(["POST"])
@jwt_role_required(*ROLES)
def change(request, invoice_id):
    try:
        return JsonResponse(post(request.user, invoice_id, json.loads(request.body)))
    except ValidationError as exc:
        return JsonResponse({"error": exc.messages[0]}, status=400)
    except IntegrityError:
        return JsonResponse({"error": "Duplicate posting, credit, reversal or due date."}, status=409)
    except (KeyError, TypeError, ValueError, InvalidOperation, Invoice.DoesNotExist, Payment.DoesNotExist):
        return JsonResponse({"error": "Invalid invoice or entry."}, status=400)


@require_http_methods(["GET"])
@jwt_role_required(*ROLES)
def arrears(request):
    response = HttpResponse(content_type="text/csv")
    response["Content-Disposition"] = 'attachment; filename="arrears.csv"'
    writer = csv.writer(response)
    writer.writerow(["invoice_id", "student_id", "arrears", "balance"])
    for invoice in Invoice.objects.exclude(status__in=["VOID", "PAID"]):
        row = summary(invoice)
        if Decimal(row["arrears"]) > 0:
            writer.writerow([invoice.pk, invoice.student_id, row["arrears"], row["balance"]])
    return response
