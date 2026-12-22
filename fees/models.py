from django.db import models
from accounts.models import User
from school.models import Invoice, Payment


class Adjustment(models.Model):
    invoice = models.ForeignKey(Invoice, related_name="adjustments", on_delete=models.PROTECT)
    kind = models.CharField(max_length=16)
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    reversal_of = models.OneToOneField(Payment, on_delete=models.PROTECT, null=True, related_name="reversal")
    reason = models.CharField(max_length=200)
    approved_by = models.ForeignKey(User, on_delete=models.PROTECT)
    created = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["invoice", "kind"], condition=models.Q(reversal_of=None),
                                               name="one_credit_per_kind")]


class Instalment(models.Model):
    invoice = models.ForeignKey(Invoice, related_name="instalments", on_delete=models.CASCADE)
    due = models.DateField()
    amount = models.DecimalField(max_digits=12, decimal_places=2)

    class Meta:
        ordering = ["due"]
        constraints = [models.UniqueConstraint(fields=["invoice", "due"], name="distinct_due_dates")]
