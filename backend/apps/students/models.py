from django.db import models
from django.db.models import Value
from django.db.models.functions import Lower, Replace, Trim

from apps.accounts.models import AccountProfile, TimestampedModel


class WorkspaceDocument(TimestampedModel):
    owner = models.ForeignKey(AccountProfile, on_delete=models.PROTECT)
    name = models.CharField(max_length=200)
    mime = models.CharField(max_length=120)
    content = models.BinaryField()


class WorkspaceStudentProfile(TimestampedModel):
    account = models.OneToOneField(AccountProfile, on_delete=models.CASCADE)
    sections = models.JSONField(default=dict)


class ProfileCorrection(TimestampedModel):
    student_profile = models.ForeignKey(WorkspaceStudentProfile, on_delete=models.CASCADE, related_name="corrections")
    actor = models.ForeignKey(AccountProfile, on_delete=models.PROTECT)
    request_id = models.UUIDField(db_index=True)
    section = models.CharField(max_length=24)
    field = models.CharField(max_length=80, blank=True)
    changes = models.JSONField(default=dict)

    class Meta:
        ordering = ("-created_at",)


class StudentUpdate(TimestampedModel):
    author = models.ForeignKey(AccountProfile, on_delete=models.PROTECT)
    content = models.JSONField(default=dict)
    document = models.ForeignKey(WorkspaceDocument, on_delete=models.PROTECT, null=True)
    acknowledged_by = models.ManyToManyField(AccountProfile, related_name="workspace_acknowledgments")


class ProfileNotification(TimestampedModel):
    recipient = models.ForeignKey(AccountProfile, on_delete=models.CASCADE)
    student = models.ForeignKey(AccountProfile, on_delete=models.CASCADE, related_name="profile_changes")
    section = models.CharField(max_length=20)


class Student(TimestampedModel):
    account = models.OneToOneField(
        AccountProfile,
        on_delete=models.SET_NULL,
        related_name="student",
        null=True,
        blank=True,
    )
    program = models.ForeignKey(
        "academics.Program", on_delete=models.PROTECT, related_name="students"
    )
    cohort = models.ForeignKey(
        "academics.Cohort", on_delete=models.PROTECT, related_name="students"
    )
    entry_term = models.ForeignKey(
        "academics.Term",
        on_delete=models.PROTECT,
        related_name="entering_students",
        null=True,
        blank=True,
    )
    prn = models.CharField(max_length=30)
    roll_number = models.CharField(max_length=20)
    full_name = models.CharField(max_length=120)
    date_of_birth = models.DateField(null=True, blank=True)
    phone = models.CharField(max_length=20, blank=True)
    email = models.EmailField(blank=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ("prn",)
        constraints = [
            models.UniqueConstraint(
                Replace(Lower(Trim("prn")), Value(" "), Value("")),
                name="uniq_student_prn_normalized",
            ),
            models.UniqueConstraint(
                fields=("cohort", "roll_number"), name="uniq_student_cohort_roll"
            ),
        ]
        indexes = [
            models.Index(fields=("program", "is_active"), name="student_program_active_idx"),
            models.Index(fields=("full_name",), name="student_name_idx"),
        ]

    def __str__(self):
        return f"{self.prn} · {self.full_name}"


class Guardian(TimestampedModel):
    full_name = models.CharField(max_length=120)
    phone = models.CharField(max_length=20)

    def __str__(self):
        return self.full_name


class StudentGuardian(TimestampedModel):
    class Relationship(models.TextChoices):
        PARENT = "parent", "Parent"
        GUARDIAN = "guardian", "Guardian"
        SPOUSE = "spouse", "Spouse"
        OTHER = "other", "Other"

    student = models.ForeignKey(
        Student, on_delete=models.CASCADE, related_name="guardian_links"
    )
    guardian = models.ForeignKey(
        Guardian, on_delete=models.PROTECT, related_name="student_links"
    )
    relationship = models.CharField(max_length=20, choices=Relationship.choices)
    is_primary = models.BooleanField(default=False)
    is_emergency_contact = models.BooleanField(default=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=("student", "guardian"), name="uniq_student_guardian"
            ),
            models.UniqueConstraint(
                fields=("student",),
                condition=models.Q(is_primary=True),
                name="uniq_primary_student_guardian",
            ),
        ]


class StudentAddress(TimestampedModel):
    student = models.OneToOneField(
        Student, on_delete=models.CASCADE, related_name="address"
    )
    address = models.TextField()
    city = models.CharField(max_length=100)
    state = models.CharField(max_length=100)
    pincode = models.CharField(max_length=6)


class PreviousEducation(TimestampedModel):
    student = models.OneToOneField(
        Student, on_delete=models.CASCADE, related_name="previous_education"
    )
    qualification = models.CharField(max_length=120)
    institution = models.CharField(max_length=160)
    passing_year = models.PositiveSmallIntegerField()

    class Meta:
        ordering = ("-passing_year",)


class CourseEnrollment(TimestampedModel):
    class Status(models.TextChoices):
        ACTIVE = "active", "Active"
        WITHDRAWN = "withdrawn", "Withdrawn"
        COMPLETED = "completed", "Completed"

    student = models.ForeignKey(
        Student, on_delete=models.PROTECT, related_name="course_enrollments"
    )
    section = models.ForeignKey(
        "academics.CourseSection",
        on_delete=models.PROTECT,
        related_name="student_enrollments",
    )
    status = models.CharField(
        max_length=16, choices=Status.choices, default=Status.ACTIVE
    )
    class Meta:
        ordering = ("section__course__code", "student__prn")
        constraints = [
            models.UniqueConstraint(
                fields=("student", "section"), name="uniq_student_course_section"
            ),
        ]
        indexes = [
            models.Index(fields=("section", "status"), name="enrollment_section_status_idx"),
            models.Index(fields=("student", "status"), name="enrollment_student_status_idx"),
        ]

    def __str__(self):
        return f"{self.student.prn} · {self.section}"
