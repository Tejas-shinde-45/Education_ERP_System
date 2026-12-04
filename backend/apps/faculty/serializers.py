from django.db.models import Q
from rest_framework import serializers

from apps.accounts.models import AccountProfile
from apps.academics.models import CourseSection, Department
from apps.faculty.models import CourseTeachingAssignment, FacultyProfile


class StrictInputMixin:
    def to_internal_value(self, data):
        if not hasattr(data, "keys"):
            raise serializers.ValidationError("Send a JSON object.")
        unknown = set(data.keys()) - set(self.fields.keys())
        if unknown:
            raise serializers.ValidationError("Unknown field: " + sorted(unknown)[0])
        return super().to_internal_value(data)


class FacultyProfileSerializer(serializers.ModelSerializer):
    account_name = serializers.CharField(source="account.display_name", read_only=True, allow_null=True)
    account_active = serializers.BooleanField(source="account.is_active", read_only=True, allow_null=True)
    department_name = serializers.CharField(source="department.name", read_only=True)
    department_code = serializers.CharField(source="department.code", read_only=True)
    assignment_count = serializers.SerializerMethodField()
    account = serializers.PrimaryKeyRelatedField(
        queryset=AccountProfile.objects.filter(
            role=AccountProfile.Role.FACULTY, is_active=True, user__is_active=True
        ), allow_null=True, required=False,
    )
    department = serializers.PrimaryKeyRelatedField(
        queryset=Department.objects.filter(is_active=True)
    )

    class Meta:
        model = FacultyProfile
        fields = (
            "id", "account", "account_name", "account_active", "department",
            "department_name", "department_code", "employee_number", "designation",
            "is_active", "assignment_count", "created_at", "updated_at",
        )
        read_only_fields = ("id", "account_name", "account_active", "department_name",
                            "department_code", "assignment_count", "created_at", "updated_at")

    def validate_employee_number(self, value):
        if value is None:
            return None
        value = value.strip()
        if value and FacultyProfile.objects.filter(employee_number__iexact=value).exclude(
            pk=getattr(self.instance, "pk", None)
        ).exists():
            raise serializers.ValidationError("This employee number is already assigned.")
        return value or None

    def get_assignment_count(self, obj):
        if hasattr(obj, "assignment_count"):
            return obj.assignment_count
        return obj.teaching_assignments.count()

    def validate(self, attrs):
        account = attrs.get("account", getattr(self.instance, "account", None))
        if account and account.role != AccountProfile.Role.FACULTY:
            raise serializers.ValidationError({"account": "Link an active Faculty account."})
        return attrs


class FacultySelfProfileSerializer(StrictInputMixin, serializers.ModelSerializer):
    class Meta:
        model = FacultyProfile
        fields = ("designation",)


class TeachingAssignmentReadSerializer(serializers.ModelSerializer):
    faculty_name = serializers.SerializerMethodField()
    faculty_department = serializers.CharField(source="faculty.department.name", read_only=True)
    section_id = serializers.UUIDField(read_only=True)
    section_code = serializers.CharField(source="section.section_code", read_only=True)
    course_id = serializers.UUIDField(source="section.course_id", read_only=True)
    course_code = serializers.CharField(source="section.course.code", read_only=True)
    course_title = serializers.CharField(source="section.course.title", read_only=True)
    term_id = serializers.UUIDField(source="section.term_id", read_only=True)
    term_name = serializers.CharField(source="section.term.name", read_only=True)
    academic_year_id = serializers.UUIDField(source="section.term.academic_year_id", read_only=True)
    academic_year = serializers.CharField(source="section.term.academic_year.label", read_only=True)
    cohort_id = serializers.UUIDField(source="section.cohort_id", read_only=True, allow_null=True)

    class Meta:
        model = CourseTeachingAssignment
        fields = (
            "id", "faculty", "faculty_name", "faculty_department", "section", "section_id",
            "section_code", "course_id", "course_code", "course_title", "term_id",
            "term_name", "academic_year_id", "academic_year", "cohort_id", "is_primary",
            "created_at", "updated_at",
        )
        read_only_fields = fields

    def get_faculty_name(self, obj):
        return obj.faculty.account.display_name if obj.faculty.account_id else obj.faculty.employee_number


class TeachingAssignmentWriteSerializer(StrictInputMixin, serializers.ModelSerializer):
    faculty = serializers.PrimaryKeyRelatedField(
        queryset=FacultyProfile.objects.filter(is_active=True).filter(
            Q(account__isnull=True) | Q(
                account__role=AccountProfile.Role.FACULTY,
                account__is_active=True,
                account__user__is_active=True,
            )
        ).select_related("department", "account")
    )
    section = serializers.PrimaryKeyRelatedField(
        queryset=CourseSection.objects.select_related(
            "course__department", "course__program", "term__academic_year",
            "cohort__program__department", "cohort__academic_year",
        )
    )

    class Meta:
        model = CourseTeachingAssignment
        fields = ("faculty", "section", "is_primary")

    def validate(self, attrs):
        faculty = attrs.get("faculty", getattr(self.instance, "faculty", None))
        section = attrs.get("section", getattr(self.instance, "section", None))
        if not faculty or not section:
            return attrs
        if not faculty.is_active or (
            faculty.account_id and (not faculty.account.is_active or not faculty.account.user.is_active)
        ):
            raise serializers.ValidationError({"faculty": "Inactive faculty cannot receive new assignments."})
        course = section.course
        if not course.is_active or not course.department.is_active:
            raise serializers.ValidationError({"section": "The section's course and department must be active."})
        if course.program_id and not course.program.is_active:
            raise serializers.ValidationError({"section": "The course's program must be active."})
        if faculty.department_id != course.department_id:
            raise serializers.ValidationError({"faculty": "Faculty and course must belong to the same department."})
        if course.program_id and course.program.department_id != course.department_id:
            raise serializers.ValidationError({"section": "The course program must belong to the course department."})
        if section.cohort_id:
            if not section.cohort.program.is_active:
                raise serializers.ValidationError({"section": "The section's cohort program must be active."})
            if section.cohort.academic_year_id != section.term.academic_year_id:
                raise serializers.ValidationError({"section": "The cohort year must match the section term's academic year."})
            if section.cohort.program.department_id != course.department_id:
                raise serializers.ValidationError({"section": "The section cohort must belong to the course department."})
        duplicate = CourseTeachingAssignment.objects.filter(faculty=faculty, section=section)
        if self.instance:
            duplicate = duplicate.exclude(pk=self.instance.pk)
        if duplicate.exists():
            raise serializers.ValidationError({"section": "This faculty member is already assigned to the section."})
        return attrs
