from django.db import models

from apps.accounts.models import TimestampedModel


class StudyMaterial(TimestampedModel):
    course_key = models.CharField(max_length=100, db_index=True)
    owner = models.ForeignKey("accounts.AccountProfile", on_delete=models.PROTECT)
    document = models.ForeignKey("students.WorkspaceDocument", on_delete=models.PROTECT)
    details = models.JSONField(default=dict)
    divisions = models.JSONField(default=list)
    deleted = models.BooleanField(default=False)
    views = models.PositiveIntegerField(default=0)
    downloads = models.PositiveIntegerField(default=0)


class MaterialAccess(TimestampedModel):
    material = models.ForeignKey(StudyMaterial, on_delete=models.CASCADE)
    student = models.ForeignKey("accounts.AccountProfile", on_delete=models.CASCADE)
    viewed = models.BooleanField(default=False)
    bookmarked = models.BooleanField(default=False)

    class Meta:
        constraints = [models.UniqueConstraint(fields=("material", "student"), name="unique_material_access")]


class Department(TimestampedModel):
    code = models.CharField(max_length=20, unique=True)
    name = models.CharField(max_length=120, unique=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ("name",)

    def __str__(self):
        return self.name


class Program(TimestampedModel):
    department = models.ForeignKey(
        Department, on_delete=models.PROTECT, related_name="programs"
    )
    code = models.CharField(max_length=30, unique=True)
    name = models.CharField(max_length=140)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ("name",)
        constraints = [
            models.UniqueConstraint(
                fields=("department", "name"), name="uniq_program_department_name"
            ),
        ]

    def __str__(self):
        return self.name


class AcademicYear(TimestampedModel):
    label = models.CharField(max_length=20, unique=True)
    starts_on = models.DateField()
    ends_on = models.DateField()

    class Meta:
        ordering = ("-starts_on",)
        constraints = [
            models.CheckConstraint(
                condition=models.Q(ends_on__gte=models.F("starts_on")),
                name="academic_year_dates_valid",
            ),
        ]

    def __str__(self):
        return self.label


class Term(TimestampedModel):
    academic_year = models.ForeignKey(
        AcademicYear, on_delete=models.PROTECT, related_name="terms"
    )
    name = models.CharField(max_length=40)
    semester_number = models.PositiveSmallIntegerField()
    starts_on = models.DateField(null=True, blank=True)
    ends_on = models.DateField(null=True, blank=True)

    class Meta:
        ordering = ("academic_year__starts_on", "semester_number")
        constraints = [
            models.UniqueConstraint(
                fields=("academic_year", "semester_number"), name="uniq_term_year_sem"
            ),
            models.CheckConstraint(
                condition=models.Q(semester_number__gte=1, semester_number__lte=12),
                name="term_semester_range",
            ),
            models.CheckConstraint(
                condition=(
                    models.Q(starts_on__isnull=True, ends_on__isnull=True)
                    | models.Q(ends_on__gte=models.F("starts_on"))
                ),
                name="term_dates_valid",
            ),
        ]

    def __str__(self):
        return self.name


class Cohort(TimestampedModel):
    program = models.ForeignKey(
        Program, on_delete=models.PROTECT, related_name="cohorts"
    )
    academic_year = models.ForeignKey(
        AcademicYear, on_delete=models.PROTECT, related_name="cohorts"
    )
    year_of_study = models.PositiveSmallIntegerField()
    section = models.CharField(max_length=12)

    class Meta:
        ordering = ("program__name", "year_of_study", "section")
        constraints = [
            models.UniqueConstraint(
                fields=("program", "academic_year", "year_of_study", "section"),
                name="uniq_cohort_program_year_section",
            ),
            models.CheckConstraint(
                condition=models.Q(year_of_study__gte=1, year_of_study__lte=12),
                name="cohort_year_range",
            ),
        ]

    def __str__(self):
        return f"Year {self.year_of_study} · {self.section}"


class Course(TimestampedModel):
    department = models.ForeignKey(
        Department, on_delete=models.PROTECT, related_name="courses"
    )
    program = models.ForeignKey(
        Program,
        on_delete=models.PROTECT,
        related_name="courses",
        null=True,
        blank=True,
    )
    code = models.CharField(max_length=24, unique=True)
    title = models.CharField(max_length=140)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ("code",)

    def __str__(self):
        return f"{self.code} · {self.title}"


class CourseSection(TimestampedModel):
    course = models.ForeignKey(
        Course, on_delete=models.PROTECT, related_name="sections"
    )
    term = models.ForeignKey(Term, on_delete=models.PROTECT, related_name="sections")
    cohort = models.ForeignKey(
        Cohort,
        on_delete=models.PROTECT,
        related_name="course_sections",
        null=True,
        blank=True,
    )
    section_code = models.CharField(max_length=20, default="A")

    class Meta:
        ordering = ("term__academic_year__starts_on", "course__code", "section_code")
        constraints = [
            models.UniqueConstraint(
                fields=("course", "term", "section_code"),
                name="uniq_course_section_term_code",
            ),
        ]

    def __str__(self):
        return f"{self.course.code} · {self.section_code}"
