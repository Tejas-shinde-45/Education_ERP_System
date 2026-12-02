from django.db import models

from apps.accounts.models import AccountProfile, TimestampedModel


class Assessment(TimestampedModel):
    section = models.ForeignKey(
        "academics.CourseSection",
        on_delete=models.PROTECT,
        related_name="assessments",
    )
    title = models.CharField(max_length=140)
    maximum_marks = models.DecimalField(max_digits=7, decimal_places=2, default=100)
    held_on = models.DateField(null=True, blank=True)

    class Meta:
        ordering = ("section__course__code", "title")
        constraints = [
            models.UniqueConstraint(
                fields=("section", "title"), name="uniq_assessment_section_title"
            ),
            models.CheckConstraint(
                condition=models.Q(maximum_marks__gt=0), name="assessment_max_marks_positive"
            ),
        ]

    def __str__(self):
        return f"{self.section} · {self.title}"


class AssessmentMark(TimestampedModel):
    assessment = models.ForeignKey(
        Assessment, on_delete=models.PROTECT, related_name="marks"
    )
    enrollment = models.ForeignKey(
        "students.CourseEnrollment",
        on_delete=models.PROTECT,
        related_name="assessment_marks",
    )
    marks = models.DecimalField(max_digits=7, decimal_places=2)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=("assessment", "enrollment"), name="uniq_assessment_student_mark"
            ),
            models.CheckConstraint(condition=models.Q(marks__gte=0), name="assessment_mark_nonnegative"),
        ]
        indexes = [
            models.Index(fields=("enrollment", "assessment"), name="mark_enrollment_assess_idx"),
        ]


class SemesterResult(TimestampedModel):
    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        PUBLISHED = "published", "Published"
        SUPERSEDED = "superseded", "Superseded"

    student = models.ForeignKey(
        "students.Student", on_delete=models.PROTECT, related_name="semester_results"
    )
    term = models.ForeignKey(
        "academics.Term", on_delete=models.PROTECT, related_name="semester_results"
    )
    version = models.PositiveSmallIntegerField(default=1)
    status = models.CharField(
        max_length=12, choices=Status.choices, default=Status.DRAFT, db_index=True
    )
    replaces = models.ForeignKey(
        "self",
        on_delete=models.PROTECT,
        related_name="revisions",
        null=True,
        blank=True,
    )
    published_at = models.DateTimeField(null=True, blank=True)
    published_by = models.ForeignKey(
        AccountProfile,
        on_delete=models.SET_NULL,
        related_name="published_results",
        null=True,
        blank=True,
    )

    class Meta:
        ordering = ("student__prn", "term__semester_number", "version")
        constraints = [
            models.UniqueConstraint(
                fields=("student", "term", "version"), name="uniq_student_term_result_version"
            ),
            models.CheckConstraint(condition=models.Q(version__gte=1), name="result_version_positive"),
        ]


class ResultAttempt(TimestampedModel):
    result = models.ForeignKey(
        SemesterResult, on_delete=models.PROTECT, related_name="attempts"
    )
    enrollment = models.ForeignKey(
        "students.CourseEnrollment",
        on_delete=models.PROTECT,
        related_name="result_attempts",
    )
    attempt_number = models.PositiveSmallIntegerField(default=1)
    credits = models.PositiveSmallIntegerField()
    internal_marks = models.DecimalField(max_digits=5, decimal_places=2)
    external_marks = models.DecimalField(max_digits=5, decimal_places=2)
    lab_marks = models.DecimalField(
        max_digits=5, decimal_places=2, null=True, blank=True
    )
    total_marks = models.DecimalField(max_digits=6, decimal_places=2)
    grade = models.CharField(max_length=4)
    grade_points = models.DecimalField(max_digits=4, decimal_places=2)

    class Meta:
        ordering = ("enrollment__section__course__code", "attempt_number")
        constraints = [
            models.UniqueConstraint(
                fields=("result", "enrollment", "attempt_number"),
                name="uniq_result_enrollment_attempt",
            ),
            models.CheckConstraint(
                condition=models.Q(attempt_number__gte=1), name="result_attempt_number_positive"
            ),
            models.CheckConstraint(
                condition=models.Q(credits__gte=1, credits__lte=20),
                name="result_attempt_credit_range",
            ),
            models.CheckConstraint(
                condition=models.Q(internal_marks__gte=0, internal_marks__lte=30),
                name="result_internal_marks_range",
            ),
            models.CheckConstraint(
                condition=models.Q(external_marks__gte=0, external_marks__lte=70),
                name="result_external_marks_range",
            ),
            models.CheckConstraint(
                condition=models.Q(lab_marks__isnull=True)
                | models.Q(lab_marks__gte=0, lab_marks__lte=20),
                name="result_lab_marks_range",
            ),
            models.CheckConstraint(
                condition=models.Q(grade_points__gte=0, grade_points__lte=10),
                name="result_grade_points_range",
            ),
        ]
