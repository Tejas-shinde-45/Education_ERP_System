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
