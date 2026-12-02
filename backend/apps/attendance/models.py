from django.db import models

from apps.accounts.models import AccountProfile, TimestampedModel


class AttendanceSession(TimestampedModel):
    section = models.ForeignKey(
        "academics.CourseSection",
        on_delete=models.PROTECT,
        related_name="attendance_sessions",
    )
    held_on = models.DateField(db_index=True)
    topic = models.CharField(max_length=200, blank=True)
    recorded_by = models.ForeignKey(
        AccountProfile,
        on_delete=models.SET_NULL,
        related_name="attendance_sessions_recorded",
        null=True,
        blank=True,
    )

    class Meta:
        ordering = ("-held_on",)
        indexes = [
            models.Index(fields=("section", "held_on"), name="attendance_section_date_idx"),
        ]

    def __str__(self):
        return f"{self.section} · {self.held_on}"


class AttendanceRecord(TimestampedModel):
    class Status(models.TextChoices):
        PRESENT = "present", "Present"
        LATE = "late", "Late"
        ABSENT = "absent", "Absent"
        EXCUSED = "excused", "Excused"

    session = models.ForeignKey(
        AttendanceSession, on_delete=models.PROTECT, related_name="records"
    )
    enrollment = models.ForeignKey(
        "students.CourseEnrollment",
        on_delete=models.PROTECT,
        related_name="attendance_records",
    )
    status = models.CharField(max_length=12, choices=Status.choices)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=("session", "enrollment"), name="uniq_attendance_session_student"
            ),
        ]
        indexes = [
            models.Index(fields=("enrollment", "status"), name="attendance_student_status_idx"),
        ]


class AttendanceImportBatch(TimestampedModel):
    class Status(models.TextChoices):
        REVIEWED = "reviewed", "Reviewed"
        APPLIED = "applied", "Applied"
        REJECTED = "rejected", "Rejected"

    term = models.ForeignKey(
        "academics.Term", on_delete=models.PROTECT, related_name="attendance_imports"
    )
    source_filename = models.CharField(max_length=255)
    replace_existing = models.BooleanField(default=False)
    status = models.CharField(
        max_length=12, choices=Status.choices, default=Status.REVIEWED
    )
    imported_by = models.ForeignKey(
        AccountProfile,
        on_delete=models.SET_NULL,
        related_name="attendance_imports",
        null=True,
        blank=True,
    )
    imported_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ("-created_at",)


class AttendanceImportRecord(TimestampedModel):
    batch = models.ForeignKey(
        AttendanceImportBatch, on_delete=models.CASCADE, related_name="records"
    )
    enrollment = models.ForeignKey(
        "students.CourseEnrollment",
        on_delete=models.PROTECT,
        related_name="imported_attendance_totals",
    )
    attended_sessions = models.PositiveSmallIntegerField()
    conducted_sessions = models.PositiveSmallIntegerField()
    sheet_name = models.CharField(max_length=120)
    source_row = models.PositiveIntegerField()

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=("batch", "enrollment"), name="uniq_attendance_import_enrollment"
            ),
            models.CheckConstraint(
                condition=models.Q(attended_sessions__lte=models.F("conducted_sessions")),
                name="attendance_import_attended_le_conducted",
            ),
        ]
        indexes = [
            models.Index(fields=("enrollment", "batch"), name="import_record_enroll_batch_idx"),
        ]
