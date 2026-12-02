from django.db import models

from apps.accounts.models import TimestampedModel


class StudentClub(TimestampedModel):
    owner = models.ForeignKey(
        "students.Student", on_delete=models.PROTECT, related_name="owned_clubs"
    )
    department = models.ForeignKey(
        "academics.Department", on_delete=models.PROTECT, related_name="student_clubs"
    )
    name = models.CharField(max_length=100)
    focus = models.CharField(max_length=200, blank=True)
    members = models.ManyToManyField(
        "students.Student", through="clubs.ClubMembership", related_name="clubs"
    )

    class Meta:
        ordering = ("name",)
        constraints = [
            models.UniqueConstraint(
                fields=("department", "name"), name="uniq_club_name_department"
            ),
        ]

    def __str__(self):
        return self.name


class ClubMembership(TimestampedModel):
    class Role(models.TextChoices):
        OWNER = "owner", "Owner"
        MEMBER = "member", "Member"

    club = models.ForeignKey(
        StudentClub, on_delete=models.CASCADE, related_name="memberships"
    )
    student = models.ForeignKey(
        "students.Student", on_delete=models.PROTECT, related_name="club_memberships"
    )
    role = models.CharField(max_length=10, choices=Role.choices, default=Role.MEMBER)
    joined_on = models.DateField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=("club", "student"), name="uniq_club_member"),
        ]
