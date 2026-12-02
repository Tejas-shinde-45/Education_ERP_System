from django.db import models

from apps.accounts.models import AccountProfile, TimestampedModel


class WorkspaceActivity(TimestampedModel):
    source_key = models.CharField(max_length=150, unique=True)
    data = models.JSONField(default=dict)
    deleted = models.BooleanField(default=False)


class WorkspaceAllocation(TimestampedModel):
    event = models.ForeignKey(WorkspaceActivity, on_delete=models.PROTECT)
    kind = models.CharField(max_length=40)
    target = models.CharField(max_length=150)
    data = models.JSONField(default=dict)


class WorkspaceAudit(TimestampedModel):
    entry = models.JSONField(default=dict)


class Activity(TimestampedModel):
    class ActivityType(models.TextChoices):
        SEMINAR = "seminar", "Seminar"
        WORKSHOP = "workshop", "Workshop"
        GUEST_LECTURE = "guest_lecture", "Guest lecture"
        CONFERENCE = "conference", "Conference"
        INDUSTRIAL_VISIT = "industrial_visit", "Industrial visit"
        FACULTY_DEVELOPMENT = "faculty_development", "Faculty development"
        CLUB_EVENT = "club_event", "Club event"
        OTHER = "other", "Other"

    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        SUBMITTED = "submitted", "Submitted"
        HOD_APPROVED = "hod_approved", "HOD approved"
        IQAC_APPROVED = "iqac_approved", "IQAC approved"
        APPROVED = "approved", "Approved"
        REJECTED = "rejected", "Rejected"
        COMPLETED = "completed", "Completed"

    class ScheduleStatus(models.TextChoices):
        SCHEDULED = "scheduled", "Scheduled"
        CANCELLED = "cancelled", "Cancelled"
        POSTPONED = "postponed", "Postponed"

    title = models.CharField(max_length=120)
    activity_type = models.CharField(max_length=24, choices=ActivityType.choices)
    department = models.ForeignKey(
        "academics.Department", on_delete=models.PROTECT, related_name="activities"
    )
    program = models.ForeignKey(
        "academics.Program",
        on_delete=models.PROTECT,
        related_name="activities",
        null=True,
        blank=True,
    )
    term = models.ForeignKey("academics.Term", on_delete=models.PROTECT, related_name="activities")
    coordinator = models.ForeignKey(
        "faculty.FacultyProfile",
        on_delete=models.PROTECT,
        related_name="coordinated_activities",
    )
    owner = models.ForeignKey(
        AccountProfile, on_delete=models.PROTECT, related_name="owned_activities"
    )
    club = models.ForeignKey(
        "clubs.StudentClub",
        on_delete=models.PROTECT,
        related_name="activities",
        null=True,
        blank=True,
    )
    room = models.ForeignKey(
        "timetable.Room",
        on_delete=models.PROTECT,
        related_name="activities",
        null=True,
        blank=True,
    )
    target_cohorts = models.ManyToManyField(
        "academics.Cohort",
        through="activities.ActivityCohort",
        related_name="targeted_activities",
    )
    event_date = models.DateField(null=True, blank=True, db_index=True)
    starts_at = models.TimeField(null=True, blank=True)
    ends_at = models.TimeField(null=True, blank=True)
    venue = models.CharField(max_length=100, blank=True)
    expected_participants = models.PositiveIntegerField(default=0)
    planned_budget = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    description = models.CharField(max_length=500, blank=True)
    learning_objectives = models.CharField(max_length=500, blank=True)
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.DRAFT, db_index=True
    )
    schedule_status = models.CharField(
        max_length=12,
        choices=ScheduleStatus.choices,
        default=ScheduleStatus.SCHEDULED,
    )

    class Meta:
        ordering = ("event_date", "starts_at", "title")
        indexes = [
            models.Index(fields=("department", "event_date"), name="activity_dept_date_idx"),
            models.Index(fields=("term", "status"), name="activity_term_status_idx"),
        ]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(planned_budget__gte=0), name="activity_budget_nonnegative"
            ),
            models.CheckConstraint(
                condition=models.Q(ends_at__isnull=True)
                | models.Q(starts_at__isnull=True)
                | models.Q(ends_at__gt=models.F("starts_at")),
                name="activity_time_order",
            ),
        ]

    def __str__(self):
        return self.title


class ActivityCohort(TimestampedModel):
    activity = models.ForeignKey(
        Activity, on_delete=models.CASCADE, related_name="cohort_links"
    )
    cohort = models.ForeignKey(
        "academics.Cohort", on_delete=models.PROTECT, related_name="activity_links"
    )

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=("activity", "cohort"), name="uniq_activity_target_cohort"
            ),
        ]


class ActivityOutcomeMapping(TimestampedModel):
    activity = models.ForeignKey(
        Activity, on_delete=models.CASCADE, related_name="outcome_mappings"
    )
    outcome_code = models.CharField(max_length=24)
    mapping_level = models.PositiveSmallIntegerField()

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=("activity", "outcome_code"), name="uniq_activity_outcome_code"
            ),
            models.CheckConstraint(
                condition=models.Q(mapping_level__gte=1, mapping_level__lte=3),
                name="activity_mapping_level_range",
            ),
        ]


class ActivityApproval(TimestampedModel):
    class Stage(models.TextChoices):
        HOD = "hod", "HOD"
        IQAC = "iqac", "IQAC"
        PRINCIPAL = "principal", "Principal"

    class Decision(models.TextChoices):
        APPROVE = "approve", "Approve"
        RETURN = "return", "Return"
        REJECT = "reject", "Reject"

    activity = models.ForeignKey(
        Activity, on_delete=models.PROTECT, related_name="approvals"
    )
    stage = models.CharField(max_length=12, choices=Stage.choices)
    decision = models.CharField(max_length=12, choices=Decision.choices)
    reason = models.CharField(max_length=300)
    reviewer = models.ForeignKey(
        AccountProfile,
        on_delete=models.PROTECT,
        related_name="activity_approvals",
    )
    reviewed_at = models.DateTimeField(db_index=True)

    class Meta:
        ordering = ("reviewed_at",)
        indexes = [
            models.Index(fields=("activity", "stage"), name="activity_approval_stage_idx"),
        ]


class ActivityCompletion(TimestampedModel):
    class Status(models.TextChoices):
        SUBMITTED = "submitted", "Submitted"
        VERIFIED = "verified", "Verified"
        RETURNED = "returned", "Returned"

    activity = models.OneToOneField(
        Activity, on_delete=models.PROTECT, related_name="completion"
    )
    actual_participants = models.PositiveIntegerField(default=0)
    actual_spend = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    proceedings = models.TextField()
    outcomes = models.TextField()
    feedback = models.TextField(blank=True)
    recommendations = models.TextField(blank=True)
    status = models.CharField(
        max_length=12, choices=Status.choices, default=Status.SUBMITTED, db_index=True
    )
    certificates_issued = models.BooleanField(default=False)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=models.Q(actual_spend__gte=0), name="activity_spend_nonnegative"
            ),
        ]


class ActivityParticipant(TimestampedModel):
    completion = models.ForeignKey(
        ActivityCompletion, on_delete=models.CASCADE, related_name="participant_links"
    )
    student = models.ForeignKey(
        "students.Student", on_delete=models.PROTECT, related_name="activity_participations"
    )

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=("completion", "student"), name="uniq_activity_participant"
            ),
        ]


class CompletionReview(TimestampedModel):
    class Decision(models.TextChoices):
        VERIFIED = "verified", "Verified"
        RETURNED = "returned", "Returned"

    completion = models.ForeignKey(
        ActivityCompletion, on_delete=models.PROTECT, related_name="reviews"
    )
    decision = models.CharField(max_length=12, choices=Decision.choices)
    comment = models.CharField(max_length=300, blank=True)
    reviewer = models.ForeignKey(
        AccountProfile,
        on_delete=models.PROTECT,
        related_name="activity_completion_reviews",
    )
    reviewed_at = models.DateTimeField(db_index=True)

    class Meta:
        ordering = ("reviewed_at",)


class ActivityAttachment(TimestampedModel):
    completion = models.ForeignKey(
        ActivityCompletion, on_delete=models.CASCADE, related_name="attachments"
    )
    storage_key = models.CharField(max_length=500, unique=True)
    original_filename = models.CharField(max_length=255)
    content_type = models.CharField(max_length=100)
    uploaded_by = models.ForeignKey(
        AccountProfile,
        on_delete=models.SET_NULL,
        related_name="activity_attachments",
        null=True,
        blank=True,
    )
