from django.db import models

from apps.accounts.models import AccountProfile, TimestampedModel


class Application(TimestampedModel):
    class Status(models.TextChoices):
        UNDER_REVIEW = "under_review", "Under review"
        SUBMITTED = "submitted", "Submitted"
        WAITLISTED = "waitlisted", "Waitlisted"
        ADMITTED = "admitted", "Admitted"
        REJECTED = "rejected", "Rejected"

    application_number = models.CharField(max_length=30, unique=True)
    applicant_name = models.CharField(max_length=120)
    program = models.ForeignKey(
        "academics.Program", on_delete=models.PROTECT, related_name="applications"
    )
    intake_term = models.ForeignKey(
        "academics.Term", on_delete=models.PROTECT, related_name="applications"
    )
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.SUBMITTED, db_index=True
    )
    enrolled_student = models.OneToOneField(
        "students.Student",
        on_delete=models.PROTECT,
        related_name="source_application",
        null=True,
        blank=True,
    )

    class Meta:
        ordering = ("-created_at",)
        indexes = [
            models.Index(fields=("program", "status"), name="application_program_status_idx"),
            models.Index(fields=("intake_term", "status"), name="application_term_status_idx"),
        ]

    def __str__(self):
        return f"{self.application_number} · {self.applicant_name}"


class ApplicationDecision(TimestampedModel):
    application = models.ForeignKey(
        Application, on_delete=models.PROTECT, related_name="decision_history"
    )
    status = models.CharField(max_length=20, choices=Application.Status.choices)
    reason = models.CharField(max_length=240)
    recorded_by = models.ForeignKey(
        AccountProfile,
        on_delete=models.SET_NULL,
        related_name="admission_decisions",
        null=True,
        blank=True,
    )
    recorded_at = models.DateTimeField(db_index=True)

    class Meta:
        ordering = ("recorded_at",)
        indexes = [
            models.Index(
                fields=("application", "recorded_at"), name="decision_history_time_idx"
            ),
        ]

    def __str__(self):
        return f"{self.application.application_number} · {self.get_status_display()}"


class EnrollmentDraft(TimestampedModel):
    application = models.OneToOneField(
        Application, on_delete=models.CASCADE, related_name="enrollment_draft"
    )
    current_step = models.PositiveSmallIntegerField(default=0)
    full_name = models.CharField(max_length=120, blank=True)
    prn = models.CharField(max_length=30, blank=True)
    roll_number = models.CharField(max_length=20, blank=True)
    cohort = models.ForeignKey(
        "academics.Cohort",
        on_delete=models.PROTECT,
        related_name="enrollment_drafts",
        null=True,
        blank=True,
    )
    date_of_birth = models.DateField(null=True, blank=True)
    phone = models.CharField(max_length=20, blank=True)
    email = models.EmailField(blank=True)
    guardian_name = models.CharField(max_length=120, blank=True)
    guardian_relationship = models.CharField(max_length=40, blank=True)
    guardian_phone = models.CharField(max_length=20, blank=True)
    address = models.TextField(blank=True)
    city = models.CharField(max_length=100, blank=True)
    state = models.CharField(max_length=100, blank=True)
    pincode = models.CharField(max_length=6, blank=True)
    previous_qualification = models.CharField(max_length=120, blank=True)
    previous_institution = models.CharField(max_length=160, blank=True)
    passing_year = models.PositiveSmallIntegerField(null=True, blank=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=models.Q(current_step__gte=0, current_step__lte=4),
                name="enrollment_draft_step_range",
            ),
        ]
