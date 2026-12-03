import uuid

from django.db import models

from apps.accounts.models import AccountProfile, TimestampedModel


class FacultyProfile(TimestampedModel):
    account = models.OneToOneField(
        AccountProfile,
        on_delete=models.SET_NULL,
        related_name="faculty",
        null=True,
        blank=True,
    )
    department = models.ForeignKey(
        "academics.Department",
        on_delete=models.PROTECT,
        related_name="faculty_members",
    )
    employee_number = models.CharField(max_length=30, unique=True, null=True, blank=True)
    designation = models.CharField(max_length=100, blank=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ("department__name", "account__display_name")

    def __str__(self):
        return self.account.display_name if self.account_id else self.employee_number or str(self.pk)


class CourseTeachingAssignment(TimestampedModel):
    faculty = models.ForeignKey(
        FacultyProfile, on_delete=models.PROTECT, related_name="teaching_assignments"
    )
    section = models.ForeignKey(
        "academics.CourseSection",
        on_delete=models.PROTECT,
        related_name="teaching_assignments",
    )
    is_primary = models.BooleanField(default=False)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=("faculty", "section"), name="uniq_faculty_course_section"
            ),
        ]
        indexes = [
            models.Index(fields=("faculty", "section"), name="faculty_section_assign_idx"),
        ]

    def __str__(self):
        return f"{self.faculty} · {self.section}"


class FacultyPortfolio(TimestampedModel):
    account = models.OneToOneField(AccountProfile, on_delete=models.CASCADE)
    contact = models.JSONField(default=dict, blank=True)
    photo = models.OneToOneField("students.WorkspaceDocument", on_delete=models.SET_NULL, null=True, blank=True)


class FacultyContribution(TimestampedModel):
    class Category(models.TextChoices):
        QUALIFICATION = "qualification", "Qualification"
        APPOINTMENT = "appointment", "Appointment and teaching experience"
        MEMBERSHIP = "membership", "Professional membership"
        DEVELOPMENT = "development", "FDP or STTP"
        MOOC = "mooc", "MOOC certification"
        E_CONTENT = "e-content", "MOOC development and e-content"
        MENTORING = "mentoring", "Student innovation mentoring"
        INDUSTRY = "industry", "Industry training and collaboration"
        PUBLICATION = "publication", "Research publication, book or chapter"
        SUPERVISION = "supervision", "Ph.D. supervision"
        IP = "ip", "Patent or copyright"
        PROTOTYPE = "prototype", "Prototype or development work"
        GRANT = "grant", "Research grant or sponsored project"
        CONSULTANCY = "consultancy", "Consultancy"
        AWARD = "award", "Award or recognition"
        APPRAISAL = "appraisal", "Performance appraisal and development"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    portfolio = models.ForeignKey(FacultyPortfolio, on_delete=models.CASCADE)
    category = models.CharField(max_length=20, choices=Category.choices)
    title = models.CharField(max_length=200)
    date = models.DateField()
    details = models.JSONField(default=dict, blank=True)
    document = models.OneToOneField("students.WorkspaceDocument", on_delete=models.SET_NULL, null=True, blank=True)

    class Meta:
        ordering = ("-date", "-created_at", "id")
        indexes = [models.Index(fields=("portfolio", "category"), name="faculty_portfolio_category_idx")]
