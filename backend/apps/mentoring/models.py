from django.db import models

from apps.accounts.models import AccountProfile, TimestampedModel


class MentorAssignment(TimestampedModel):
    student = models.ForeignKey(
        "students.Student", on_delete=models.PROTECT, related_name="mentor_assignments"
    )
    faculty = models.ForeignKey(
        "faculty.FacultyProfile", on_delete=models.PROTECT, related_name="menteeships"
    )
    academic_year = models.ForeignKey(
        "academics.AcademicYear",
        on_delete=models.PROTECT,
        related_name="mentor_assignments",
    )
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ("student__prn", "faculty__account__display_name")
        constraints = [
            models.UniqueConstraint(
                fields=("student", "faculty", "academic_year"),
                name="uniq_mentor_student_faculty_year",
            ),
        ]
        indexes = [
            models.Index(fields=("faculty", "is_active"), name="mentor_faculty_active_idx"),
            models.Index(fields=("student", "is_active"), name="mentor_student_active_idx"),
        ]


class SupportRecord(TimestampedModel):
    class RecordType(models.TextChoices):
        CHECK_IN = "check_in", "Check-in"
        FOLLOW_UP = "follow_up", "Follow-up"
        EVIDENCE = "evidence", "Evidence"
        ACTIVITY = "activity", "Activity"
        PARENT_TEACHER = "parent_teacher", "Parent–teacher meeting"

    class Status(models.TextChoices):
        RECORDED = "recorded", "Recorded"
        OPEN = "open", "Open"
        SUBMITTED = "submitted", "Submitted"
        VERIFIED = "verified", "Verified"
        REJECTED = "rejected", "Rejected"
        COMPLETED = "completed", "Completed"

    student = models.ForeignKey(
        "students.Student", on_delete=models.PROTECT, related_name="support_records"
    )
    author = models.ForeignKey(
        AccountProfile,
        on_delete=models.SET_NULL,
        related_name="student_support_records",
        null=True,
        blank=True,
    )
    record_type = models.CharField(max_length=24, choices=RecordType.choices)
    title = models.CharField(max_length=120)
    details = models.CharField(max_length=500)
    record_date = models.DateField()
    status = models.CharField(
        max_length=12, choices=Status.choices, default=Status.RECORDED, db_index=True
    )

    class Meta:
        ordering = ("-record_date", "-created_at")
        indexes = [
            models.Index(fields=("student", "record_date"), name="support_student_date_idx"),
        ]
