from rest_framework import serializers

from apps.academics.models import (
    AcademicYear,
    Cohort,
    Course,
    CourseSection,
    Department,
    Program,
    Term,
)
from apps.students.models import Student


class DepartmentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Department
        fields = ("id", "code", "name", "is_active", "created_at", "updated_at")
        read_only_fields = ("id", "created_at", "updated_at")

    def validate_is_active(self, value):
        if not value and self.instance and self.instance.is_active:
            has_active_programs = self.instance.programs.filter(is_active=True).exists()
            has_active_courses = self.instance.courses.filter(is_active=True).exists()
            if has_active_programs or has_active_courses:
                raise serializers.ValidationError("Deactivate active programs and courses before deactivating this department.")
        return value


class ProgramSerializer(serializers.ModelSerializer):
    department = serializers.PrimaryKeyRelatedField(queryset=Department.objects.all())
    department_name = serializers.CharField(source="department.name", read_only=True)

    class Meta:
        model = Program
        fields = ("id", "department", "department_name", "code", "name", "is_active", "created_at", "updated_at")
        read_only_fields = ("id", "department_name", "created_at", "updated_at")

    def validate(self, attrs):
        department = attrs.get("department", getattr(self.instance, "department", None))
        is_active = attrs.get("is_active", getattr(self.instance, "is_active", True))
        if is_active and department and not department.is_active:
            raise serializers.ValidationError({"department": "An active program must belong to an active department."})
        return attrs


class AcademicYearSerializer(serializers.ModelSerializer):
    class Meta:
        model = AcademicYear
        fields = ("id", "label", "starts_on", "ends_on", "created_at", "updated_at")
        read_only_fields = ("id", "created_at", "updated_at")

    def validate(self, attrs):
        starts_on = attrs.get("starts_on", getattr(self.instance, "starts_on", None))
        ends_on = attrs.get("ends_on", getattr(self.instance, "ends_on", None))
        if starts_on and ends_on and ends_on < starts_on:
            raise serializers.ValidationError({"ends_on": "Academic year end must be on or after its start."})
        return attrs


class TermSerializer(serializers.ModelSerializer):
    academic_year = serializers.PrimaryKeyRelatedField(queryset=AcademicYear.objects.all())
    academic_year_label = serializers.CharField(source="academic_year.label", read_only=True)

    class Meta:
        model = Term
        fields = ("id", "academic_year", "academic_year_label", "name", "semester_number",
                  "starts_on", "ends_on", "created_at", "updated_at")
        read_only_fields = ("id", "academic_year_label", "created_at", "updated_at")

    def validate(self, attrs):
        academic_year = attrs.get("academic_year", getattr(self.instance, "academic_year", None))
        starts_on = attrs.get("starts_on", getattr(self.instance, "starts_on", None))
        ends_on = attrs.get("ends_on", getattr(self.instance, "ends_on", None))
        semester = attrs.get("semester_number", getattr(self.instance, "semester_number", None))
        if semester is not None and not 1 <= semester <= 12:
            raise serializers.ValidationError({"semester_number": "Semester number must be between 1 and 12."})
        if (starts_on is None) != (ends_on is None):
            raise serializers.ValidationError("Provide both term dates, or leave both blank.")
        if starts_on and ends_on:
            if ends_on < starts_on:
                raise serializers.ValidationError({"ends_on": "Term end must be on or after its start."})
            if academic_year and (starts_on < academic_year.starts_on or ends_on > academic_year.ends_on):
                raise serializers.ValidationError("Term dates must fall within the selected academic year.")
        return attrs


class CohortSerializer(serializers.ModelSerializer):
    program = serializers.PrimaryKeyRelatedField(queryset=Program.objects.select_related("department"))
    program_name = serializers.CharField(source="program.name", read_only=True)
    academic_year = serializers.PrimaryKeyRelatedField(queryset=AcademicYear.objects.all())
    academic_year_label = serializers.CharField(source="academic_year.label", read_only=True)

    class Meta:
        model = Cohort
        fields = ("id", "program", "program_name", "academic_year", "academic_year_label",
                  "year_of_study", "section", "created_at", "updated_at")
        read_only_fields = ("id", "program_name", "academic_year_label", "created_at", "updated_at")

    def validate_year_of_study(self, value):
        if not 1 <= value <= 12:
            raise serializers.ValidationError("Year of study must be between 1 and 12.")
        return value


class CohortStudentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Student
        fields = ("id", "prn", "roll_number", "full_name", "is_active")


class CourseSerializer(serializers.ModelSerializer):
    department = serializers.PrimaryKeyRelatedField(queryset=Department.objects.all())
    department_name = serializers.CharField(source="department.name", read_only=True)
    program = serializers.PrimaryKeyRelatedField(queryset=Program.objects.all(), allow_null=True, required=False)
    program_name = serializers.CharField(source="program.name", read_only=True, allow_null=True)

    class Meta:
        model = Course
        fields = ("id", "department", "department_name", "program", "program_name", "code", "title",
                  "is_active", "created_at", "updated_at")
        read_only_fields = ("id", "department_name", "program_name", "created_at", "updated_at")

    def validate(self, attrs):
        department = attrs.get("department", getattr(self.instance, "department", None))
        program = attrs.get("program", getattr(self.instance, "program", None))
        is_active = attrs.get("is_active", getattr(self.instance, "is_active", True))
        if program and department and program.department_id != department.pk:
            raise serializers.ValidationError({"program": "The selected program must belong to the selected department."})
        if is_active and department and not department.is_active:
            raise serializers.ValidationError({"department": "An active course must belong to an active department."})
        if is_active and program and not program.is_active:
            raise serializers.ValidationError({"program": "An active course must belong to an active program."})
        return attrs


class CourseSectionSerializer(serializers.ModelSerializer):
    course = serializers.PrimaryKeyRelatedField(queryset=Course.objects.select_related("program"))
    course_code = serializers.CharField(source="course.code", read_only=True)
    course_title = serializers.CharField(source="course.title", read_only=True)
    term = serializers.PrimaryKeyRelatedField(queryset=Term.objects.select_related("academic_year"))
    term_name = serializers.CharField(source="term.name", read_only=True)
    academic_year = serializers.UUIDField(source="term.academic_year_id", read_only=True)
    cohort = serializers.PrimaryKeyRelatedField(queryset=Cohort.objects.select_related("program", "academic_year"),
                                                  allow_null=True, required=False)

    class Meta:
        model = CourseSection
        fields = ("id", "course", "course_code", "course_title", "term", "term_name", "academic_year",
                  "cohort", "section_code", "created_at", "updated_at")
        read_only_fields = ("id", "course_code", "course_title", "term_name", "academic_year", "created_at", "updated_at")

    def validate(self, attrs):
        course = attrs.get("course", getattr(self.instance, "course", None))
        term = attrs.get("term", getattr(self.instance, "term", None))
        cohort = attrs.get("cohort", getattr(self.instance, "cohort", None))
        if course and not course.is_active:
            raise serializers.ValidationError({"course": "Choose an active course for a new or updated section."})
        if cohort and term and cohort.academic_year_id != term.academic_year_id:
            raise serializers.ValidationError({"cohort": "The cohort and term must belong to the same academic year."})
        if cohort and course and course.program_id and cohort.program_id != course.program_id:
            raise serializers.ValidationError({"cohort": "The cohort must belong to the course program."})
        return attrs
