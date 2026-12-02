from django.db import models

from apps.accounts.models import TimestampedModel


class WorkspaceClub(TimestampedModel):
    source_key = models.CharField(max_length=150, unique=True)
    name = models.CharField(max_length=110)
    short_code = models.CharField(max_length=150, unique=True)
    department = models.CharField(max_length=120, blank=True)
    description = models.TextField(blank=True)
    notify_hod = models.BooleanField(default=False)


class WorkspaceClubRole(TimestampedModel):
    club = models.ForeignKey(WorkspaceClub, on_delete=models.PROTECT)
    account = models.ForeignKey("accounts.AccountProfile", on_delete=models.PROTECT)
    designation = models.CharField(max_length=90)

    class Meta:
        constraints = [models.UniqueConstraint(fields=("club","account"), name="uniq_workspace_club_role")]


class WorkspaceClubEvent(TimestampedModel):
    source_key = models.CharField(max_length=150, unique=True)
    club = models.ForeignKey(WorkspaceClub, on_delete=models.PROTECT)
    creator = models.ForeignKey("accounts.AccountProfile",on_delete=models.PROTECT,null=True)
    poster = models.ForeignKey("students.WorkspaceDocument",on_delete=models.PROTECT,null=True)
    status = models.CharField(max_length=24,db_index=True)
    date = models.DateField(db_index=True)
    details = models.JSONField(default=dict)
    deleted = models.BooleanField(default=False)
    registered = models.ManyToManyField("accounts.AccountProfile", related_name="workspace_club_registrations")


class WorkspaceClubAttendance(TimestampedModel):
    event = models.ForeignKey(WorkspaceClubEvent, on_delete=models.PROTECT)
    student = models.ForeignKey("accounts.AccountProfile", on_delete=models.PROTECT)
    prn = models.CharField(max_length=40)
    role = models.CharField(max_length=16)
    status = models.CharField(max_length=8)
    certificate = models.ForeignKey("students.WorkspaceDocument",on_delete=models.PROTECT,null=True)
    certificate_url = models.URLField(max_length=2000,blank=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=("event","prn"),name="uniq_workspace_event_prn")]


class WorkspaceClubAlert(TimestampedModel):
    account = models.ForeignKey("accounts.AccountProfile", on_delete=models.PROTECT)
    event = models.ForeignKey(WorkspaceClubEvent, on_delete=models.PROTECT)
    message = models.TextField()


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
