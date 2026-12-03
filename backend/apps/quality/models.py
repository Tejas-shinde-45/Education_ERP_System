from django.db import models


class WorkspaceState(models.Model):
    """Versioned compatibility state for the React registers, split by collection."""
    collection = models.CharField(max_length=128, primary_key=True)
    records = models.JSONField(default=list)
    revision = models.PositiveIntegerField(default=0)

from apps.accounts.models import AccountProfile, TimestampedModel


class AcademicRegisterRecord(TimestampedModel):
    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        PENDING = "pending", "Pending"
        ACTIVE = "active", "Active"
        IN_REVIEW = "in_review", "In review"
        COMPLETED = "completed", "Completed"
        REJECTED = "rejected", "Rejected"

    register_key = models.SlugField(max_length=80, db_index=True)
    title = models.CharField(max_length=180)
    owner_name = models.CharField(max_length=100)
    department = models.ForeignKey(
        "academics.Department",
        on_delete=models.PROTECT,
        related_name="quality_register_records",
    )
    academic_year = models.ForeignKey(
        "academics.AcademicYear",
        on_delete=models.PROTECT,
        related_name="quality_register_records",
    )
    status = models.CharField(
        max_length=12, choices=Status.choices, default=Status.DRAFT, db_index=True
    )
    metric_value = models.DecimalField(
        max_digits=12, decimal_places=2, null=True, blank=True
    )
    notes = models.TextField(blank=True)

    class Meta:
        ordering = ("register_key", "title")
        indexes = [
            models.Index(
                fields=("register_key", "academic_year", "department"),
                name="quality_register_scope_idx",
            ),
        ]

    def __str__(self):
        return f"{self.register_key} · {self.title}"


class QualityEvidence(TimestampedModel):
    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        SUBMITTED = "submitted", "Submitted"
        IN_REVIEW = "in_review", "In review"
        VERIFIED = "verified", "Verified"
        REJECTED = "rejected", "Rejected"

    criterion_key = models.CharField(max_length=40, db_index=True)
    title = models.CharField(max_length=180)
    department = models.ForeignKey(
        "academics.Department", on_delete=models.PROTECT, related_name="quality_evidence"
    )
    academic_year = models.ForeignKey(
        "academics.AcademicYear", on_delete=models.PROTECT, related_name="quality_evidence"
    )
    owner_name = models.CharField(max_length=100)
    status = models.CharField(
        max_length=12, choices=Status.choices, default=Status.DRAFT, db_index=True
    )
    source_url = models.URLField(max_length=500, blank=True)
    notes = models.TextField(blank=True)
    activity = models.ForeignKey(
        "activities.Activity",
        on_delete=models.SET_NULL,
        related_name="quality_evidence",
        null=True,
        blank=True,
    )
    reviewed_by = models.ForeignKey(
        AccountProfile,
        on_delete=models.SET_NULL,
        related_name="reviewed_quality_evidence",
        null=True,
        blank=True,
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ("criterion_key", "title")
        indexes = [
            models.Index(
                fields=("criterion_key", "academic_year", "department"),
                name="evidence_criterion_scope_idx",
            ),
        ]

    def __str__(self):
        return f"{self.criterion_key} · {self.title}"


class CompletionItem(TimestampedModel):
    module = models.CharField(max_length=100)
    submodule = models.CharField(max_length=160, blank=True)
    title = models.CharField(max_length=160)
    description = models.TextField()
    kind = models.CharField(max_length=16)
    status = models.CharField(max_length=20, default="proposed", db_index=True)
    priority = models.CharField(max_length=12, default="medium")
    owner = models.CharField(max_length=120, blank=True)
    milestone = models.CharField(max_length=100, blank=True)
    target_date = models.DateField(null=True, blank=True)
    checklist = models.JSONField(default=list)
    dependency = models.CharField(max_length=500, blank=True)
    environment = models.CharField(max_length=16, blank=True)
    verification = models.TextField(blank=True)
    revision = models.PositiveIntegerField(default=1)
    updated_by = models.ForeignKey(AccountProfile, null=True, on_delete=models.SET_NULL)

    class Meta:
        indexes = [
            models.Index(fields=("module", "status"), name="completion_module_status_idx"),
        ]
