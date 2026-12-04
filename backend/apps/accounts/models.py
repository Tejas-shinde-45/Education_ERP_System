import uuid

from django.conf import settings
from django.db import models


class TimestampedModel(models.Model):
    """Abstract base for records that need stable IDs and lifecycle timestamps."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


class AccountProfile(TimestampedModel):
    class Role(models.TextChoices):
        SUPER_ADMIN = "super_admin", "Super Admin"
        SYSTEM_ADMIN = "system_admin", "System Admin"
        FACULTY = "faculty", "Faculty"
        STUDENT = "student", "Student"

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="erp_profile",
    )
    display_name = models.CharField(max_length=120)
    role = models.CharField(max_length=20, choices=Role.choices)
    is_active = models.BooleanField(default=True)
    workspace_department = models.CharField(max_length=120, blank=True)

    class Meta:
        ordering = ("display_name",)

    def __str__(self):
        return self.display_name


class AccountPermission(TimestampedModel):
    class Addon(models.TextChoices):
        HOD = "hod", "HOD"
        IQAC = "iqac", "IQAC"
        PRINCIPAL = "principal", "Principal"
        PARENT_TEACHER = "parent_teacher", "Parent-Teacher"
        CLASS_TEACHER = "class_teacher", "Class Teacher"
        CLUB_AUTHORITY = "club_authority", "Club Authority"
        FACULTY_COORDINATOR = "faculty_coordinator", "Faculty Coordinator"

    account = models.ForeignKey(
        AccountProfile, on_delete=models.CASCADE, related_name="permission_addons"
    )
    addon = models.CharField(max_length=24, choices=Addon.choices)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=("account", "addon"), name="uniq_account_addon"),
        ]

    def __str__(self):
        return f"{self.account}: {self.get_addon_display()}"


class AuditEvent(TimestampedModel):
    actor = models.ForeignKey(
        AccountProfile,
        on_delete=models.SET_NULL,
        related_name="audit_events",
        null=True,
        blank=True,
    )
    action = models.CharField(max_length=100)
    area = models.CharField(max_length=80)
    target = models.CharField(max_length=160)
    occurred_at = models.DateTimeField(db_index=True)
    before = models.JSONField(null=True, blank=True)
    after = models.JSONField(null=True, blank=True)

    class Meta:
        ordering = ("-occurred_at",)
        indexes = [
            models.Index(fields=("area", "occurred_at"), name="audit_area_time_idx"),
            models.Index(fields=("actor", "occurred_at"), name="audit_actor_time_idx"),
        ]

    def __str__(self):
        return f"{self.action} · {self.area} · {self.target}"
