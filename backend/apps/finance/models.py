from django.db import models
from django.db.models.functions import Lower, Trim

from apps.accounts.models import AccountProfile, TimestampedModel


class Invoice(TimestampedModel):
    invoice_number = models.CharField(max_length=40, unique=True)
    student = models.ForeignKey(
        "students.Student", on_delete=models.PROTECT, related_name="invoices"
    )
    academic_year = models.ForeignKey(
        "academics.AcademicYear", on_delete=models.PROTECT, related_name="invoices"
    )
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    due_date = models.DateField()

    class Meta:
        ordering = ("due_date", "invoice_number")
        indexes = [
            models.Index(fields=("student", "due_date"), name="invoice_student_due_idx"),
        ]
        constraints = [
            models.CheckConstraint(condition=models.Q(amount__gt=0), name="invoice_amount_positive"),
        ]

    def __str__(self):
        return self.invoice_number


class Payment(TimestampedModel):
    class Method(models.TextChoices):
        UPI = "upi", "UPI"
        BANK_TRANSFER = "bank_transfer", "Bank transfer"
        CARD = "card", "Card"
        CASH = "cash", "Cash"
        CHEQUE = "cheque", "Cheque"

    invoice = models.ForeignKey(
        Invoice, on_delete=models.PROTECT, related_name="payments"
    )
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    method = models.CharField(max_length=20, choices=Method.choices)
    reference = models.CharField(max_length=80)
    paid_on = models.DateField()
    statement_reference = models.CharField(max_length=80, null=True, blank=True)
    statement_date = models.DateField(null=True, blank=True)

    class Meta:
        ordering = ("-paid_on",)
        indexes = [
            models.Index(fields=("invoice", "paid_on"), name="payment_invoice_date_idx"),
        ]
        constraints = [
            models.UniqueConstraint(
                Lower(Trim("reference")), name="uniq_payment_reference_ci"
            ),
            models.UniqueConstraint(
                Lower(Trim("statement_reference")),
                condition=models.Q(statement_reference__isnull=False),
                name="uniq_statement_reference_ci",
            ),
            models.CheckConstraint(condition=models.Q(amount__gt=0), name="payment_amount_positive"),
            models.CheckConstraint(
                condition=(
                    models.Q(statement_reference__isnull=True, statement_date__isnull=True)
                    | models.Q(statement_reference__isnull=False, statement_date__isnull=False)
                ),
                name="payment_statement_fields_together",
            ),
        ]

    def __str__(self):
        return self.reference


class Refund(TimestampedModel):
    class Status(models.TextChoices):
        REQUESTED = "requested", "Requested"
        PROCESSED = "processed", "Processed"
        REJECTED = "rejected", "Rejected"

    payment = models.ForeignKey(Payment, on_delete=models.PROTECT, related_name="refunds")
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    reason = models.CharField(max_length=240)
    status = models.CharField(
        max_length=12, choices=Status.choices, default=Status.REQUESTED, db_index=True
    )
    requested_on = models.DateField()
    reference = models.CharField(max_length=80, null=True, blank=True)
    decided_at = models.DateTimeField(null=True, blank=True)
    decision_note = models.CharField(max_length=240, blank=True)
    decided_by = models.ForeignKey(
        AccountProfile,
        on_delete=models.SET_NULL,
        related_name="refund_decisions",
        null=True,
        blank=True,
    )

    class Meta:
        ordering = ("-requested_on",)
        constraints = [
            models.UniqueConstraint(
                Lower(Trim("reference")),
                condition=models.Q(reference__isnull=False),
                name="uniq_refund_reference_ci",
            ),
            models.CheckConstraint(condition=models.Q(amount__gt=0), name="refund_amount_positive"),
        ]


class FinancialAward(TimestampedModel):
    class AwardType(models.TextChoices):
        SCHOLARSHIP = "scholarship", "Scholarship"
        FINANCIAL_AID = "financial_aid", "Financial aid"

    class Status(models.TextChoices):
        AWARDED = "awarded", "Awarded"
        APPLIED = "applied", "Applied"
        CANCELLED = "cancelled", "Cancelled"

    invoice = models.ForeignKey(
        Invoice, on_delete=models.PROTECT, related_name="awards"
    )
    title = models.CharField(max_length=100)
    award_type = models.CharField(max_length=20, choices=AwardType.choices)
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    status = models.CharField(
        max_length=12, choices=Status.choices, default=Status.AWARDED, db_index=True
    )
    awarded_on = models.DateField()

    class Meta:
        ordering = ("-awarded_on",)
        constraints = [
            models.CheckConstraint(condition=models.Q(amount__gt=0), name="award_amount_positive"),
        ]
