from django.utils import timezone
from rest_framework import serializers

from apps.academics.models import CourseSection, Term
from apps.attendance.models import (
    AttendanceImportBatch, AttendanceImportRecord, AttendanceRecord, AttendanceSession,
)
from apps.students.models import CourseEnrollment


class AttendanceSessionSerializer(serializers.ModelSerializer):
    section_label = serializers.CharField(source="section.__str__", read_only=True)
    course_code = serializers.CharField(source="section.course.code", read_only=True)
    course_title = serializers.CharField(source="section.course.title", read_only=True)
    term_id = serializers.UUIDField(source="section.term_id", read_only=True)

    class Meta:
        model = AttendanceSession
        fields = ("id", "section", "section_label", "course_code", "course_title", "term_id",
                  "held_on", "topic", "recorded_by", "created_at", "updated_at")
        read_only_fields = ("id", "recorded_by", "created_at", "updated_at")

    def validate(self, attrs):
        section = attrs.get("section", getattr(self.instance, "section", None))
        held_on = attrs.get("held_on", getattr(self.instance, "held_on", None))
        if section and not section.course.is_active:
            raise serializers.ValidationError({"section": "The course is inactive."})
        if section and not section.term.academic_year:
            raise serializers.ValidationError({"section": "The section must belong to an academic term."})
        if section and held_on:
            qs = AttendanceSession.objects.filter(section=section, held_on=held_on)
            if self.instance:
                qs = qs.exclude(pk=self.instance.pk)
            if qs.exists():
                raise serializers.ValidationError({"held_on": "A session already exists for this section and date."})
        return attrs


class AttendanceRecordSerializer(serializers.ModelSerializer):
    student_id = serializers.UUIDField(source="enrollment.student_id", read_only=True)
    student_name = serializers.CharField(source="enrollment.student.full_name", read_only=True)
    prn = serializers.CharField(source="enrollment.student.prn", read_only=True)
    roll_number = serializers.CharField(source="enrollment.student.roll_number", read_only=True)
    session_date = serializers.DateField(source="session.held_on", read_only=True)
    section_id = serializers.UUIDField(source="session.section_id", read_only=True)

    class Meta:
        model = AttendanceRecord
        fields = ("id", "session", "session_date", "section_id", "enrollment", "student_id",
                  "student_name", "prn", "roll_number", "status", "created_at", "updated_at")
        read_only_fields = ("id", "created_at", "updated_at")


class MarkAttendanceSerializer(serializers.Serializer):
    enrollment_id = serializers.UUIDField()
    status = serializers.ChoiceField(choices=AttendanceRecord.Status.choices)


class BulkAttendanceSerializer(serializers.Serializer):
    records = MarkAttendanceSerializer(many=True, allow_empty=False)

    def validate_records(self, records):
        ids = [item["enrollment_id"] for item in records]
        if len(ids) != len(set(ids)):
            raise serializers.ValidationError("Each enrollment may appear only once in a bulk request.")
        return records


class AttendanceImportRecordInputSerializer(serializers.Serializer):
    enrollment_id = serializers.UUIDField()
    attended_sessions = serializers.IntegerField(min_value=0, max_value=32767)
    conducted_sessions = serializers.IntegerField(min_value=0, max_value=32767)
    sheet_name = serializers.CharField(max_length=120)
    source_row = serializers.IntegerField(min_value=1)

    def validate(self, attrs):
        if attrs["attended_sessions"] > attrs["conducted_sessions"]:
            raise serializers.ValidationError({"attended_sessions": "Cannot exceed conducted sessions."})
        return attrs


class AttendanceImportBatchInputSerializer(serializers.Serializer):
    term_id = serializers.UUIDField()
    source_filename = serializers.CharField(max_length=255)
    replace_existing = serializers.BooleanField(required=False, default=False)
    records = AttendanceImportRecordInputSerializer(many=True, allow_empty=False)

    def validate_records(self, records):
        ids = [item["enrollment_id"] for item in records]
        if len(ids) != len(set(ids)):
            raise serializers.ValidationError("An enrollment may appear only once per import batch.")
        return records


class AttendanceImportRecordSerializer(serializers.ModelSerializer):
    student_name = serializers.CharField(source="enrollment.student.full_name", read_only=True)
    prn = serializers.CharField(source="enrollment.student.prn", read_only=True)

    class Meta:
        model = AttendanceImportRecord
        fields = ("id", "enrollment", "student_name", "prn", "attended_sessions",
                  "conducted_sessions", "sheet_name", "source_row")


class AttendanceImportBatchSerializer(serializers.ModelSerializer):
    records = AttendanceImportRecordSerializer(many=True, read_only=True)

    class Meta:
        model = AttendanceImportBatch
        fields = ("id", "term", "source_filename", "replace_existing", "status",
                  "imported_by", "imported_at", "created_at", "records")
        read_only_fields = fields

