from django.db import models
from django.db.models.functions import Lower, Trim

from apps.accounts.models import TimestampedModel


class PlannerBook(TimestampedModel):
    """A timetable editor book with board definitions and weekly lesson placements."""
    name = models.CharField(max_length=32, unique=True, default="campus")
    boards = models.JSONField(default=list)
    lessons = models.JSONField(default=list)
    revision = models.PositiveIntegerField(default=0)


class Room(TimestampedModel):
    name = models.CharField(max_length=80)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ("name",)
        constraints = [
            models.UniqueConstraint(Lower(Trim("name")), name="uniq_room_name_ci"),
        ]

    def __str__(self):
        return self.name


class TimetableEntry(TimestampedModel):
    class Weekday(models.TextChoices):
        MONDAY = "monday", "Monday"
        TUESDAY = "tuesday", "Tuesday"
        WEDNESDAY = "wednesday", "Wednesday"
        THURSDAY = "thursday", "Thursday"
        FRIDAY = "friday", "Friday"
        SATURDAY = "saturday", "Saturday"

    section = models.ForeignKey(
        "academics.CourseSection",
        on_delete=models.PROTECT,
        related_name="timetable_entries",
    )
    faculty = models.ForeignKey(
        "faculty.FacultyProfile",
        on_delete=models.PROTECT,
        related_name="timetable_entries",
    )
    room = models.ForeignKey(Room, on_delete=models.PROTECT, related_name="timetable_entries")
    weekday = models.CharField(max_length=12, choices=Weekday.choices)
    starts_at = models.TimeField()
    ends_at = models.TimeField()

    class Meta:
        ordering = ("weekday", "starts_at")
        indexes = [
            models.Index(fields=("section", "weekday", "starts_at"), name="timetable_section_day_idx"),
            models.Index(fields=("faculty", "weekday", "starts_at"), name="timetable_faculty_day_idx"),
            models.Index(fields=("room", "weekday", "starts_at"), name="timetable_room_day_idx"),
        ]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(ends_at__gt=models.F("starts_at")),
                name="timetable_entry_time_order",
            ),
        ]

    def __str__(self):
        return f"{self.section} · {self.get_weekday_display()} {self.starts_at}"
