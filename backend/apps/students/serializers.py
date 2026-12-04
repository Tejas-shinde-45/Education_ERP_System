import re
from datetime import date

from django.core.exceptions import ObjectDoesNotExist
from django.utils import timezone
from rest_framework import serializers

from apps.accounts.models import AccountProfile
from apps.academics.models import Cohort, CourseSection, Program, Term
from apps.students.models import (
    CourseEnrollment,
    Guardian,
    PreviousEducation,
    Student,
    StudentAddress,
    StudentGuardian,
)


PHONE_RE = re.compile(r"^[+0-9() .-]{0,20}$")
PINCODE_RE = re.compile(r"^[0-9]{6}$")


class StrictInputMixin:
    def to_internal_value(self, data):
        if not hasattr(data, "keys"):
            raise serializers.ValidationError("Send a JSON object.")
        unknown = set(data.keys()) - set(self.fields.keys())
        if unknown:
            raise serializers.ValidationError("Unknown field: " + sorted(unknown)[0])
        return super().to_internal_value(data)


class StudentWriteSerializer(StrictInputMixin, serializers.ModelSerializer):
    program = serializers.PrimaryKeyRelatedField(queryset=Program.objects.filter(is_active=True))
    cohort = serializers.PrimaryKeyRelatedField(queryset=Cohort.objects.select_related("program"))
    entry_term = serializers.PrimaryKeyRelatedField(queryset=Term.objects.all(), allow_null=True, required=False)
    account = serializers.PrimaryKeyRelatedField(queryset=AccountProfile.objects.all(), allow_null=True, required=False)

    class Meta:
        model = Student
        fields = ("prn", "roll_number", "full_name", "date_of_birth", "phone", "email",
                  "program", "cohort", "entry_term", "account", "is_active")

    def validate_date_of_birth(self, value):
        if value and value > timezone.localdate():
            raise serializers.ValidationError("Date of birth cannot be in the future.")
        return value

    def validate_phone(self, value):
        if not PHONE_RE.fullmatch(value or ""):
            raise serializers.ValidationError("Enter a valid phone number.")
        return value

    def validate_account(self, value):
        if value and value.role != AccountProfile.Role.STUDENT:
            raise serializers.ValidationError("The linked account must have the Student role.")
        return value

    def validate(self, attrs):
        program = attrs.get("program", getattr(self.instance, "program", None))
        cohort = attrs.get("cohort", getattr(self.instance, "cohort", None))
        if cohort and program and cohort.program_id != program.pk:
            raise serializers.ValidationError({"cohort": "The cohort must belong to the selected program."})
        return attrs


class StudentSelfContactSerializer(StrictInputMixin, serializers.ModelSerializer):
    class Meta:
        model = Student
        fields = ("phone", "email")

    def validate_phone(self, value):
        if not PHONE_RE.fullmatch(value or ""):
            raise serializers.ValidationError("Enter a valid phone number.")
        return value


class ProgramSummarySerializer(serializers.ModelSerializer):
    department = serializers.CharField(source="department.name", read_only=True)

    class Meta:
        model = Program
        fields = ("id", "code", "name", "department")


class CohortSummarySerializer(serializers.ModelSerializer):
    academic_year = serializers.CharField(source="academic_year.label", read_only=True)

    class Meta:
        model = Cohort
        fields = ("id", "year_of_study", "section", "academic_year")


class EntryTermSerializer(serializers.ModelSerializer):
    academic_year = serializers.CharField(source="academic_year.label", read_only=True)

    class Meta:
        model = Term
        fields = ("id", "name", "academic_year")


class StudentAddressSerializer(serializers.ModelSerializer):
    class Meta:
        model = StudentAddress
        fields = ("id", "address", "city", "state", "pincode")

    def validate_city(self, value):
        if not value.strip():
            raise serializers.ValidationError("City is required.")
        return value.strip()

    def validate_state(self, value):
        if not value.strip():
            raise serializers.ValidationError("State is required.")
        return value.strip()

    def validate_pincode(self, value):
        if not PINCODE_RE.fullmatch(value or ""):
            raise serializers.ValidationError("Enter a valid 6-digit pincode.")
        return value

    def validate_address(self, value):
        if not value.strip():
            raise serializers.ValidationError("Address is required.")
        return value.strip()


class PreviousEducationSerializer(serializers.ModelSerializer):
    class Meta:
        model = PreviousEducation
        fields = ("id", "qualification", "institution", "passing_year")

    def validate_passing_year(self, value):
        if value < 1 or value > date.today().year:
            raise serializers.ValidationError("Enter a valid passing year.")
        return value

    def validate_qualification(self, value):
        if not value.strip():
            raise serializers.ValidationError("Qualification is required.")
        return value.strip()

    def validate_institution(self, value):
        if not value.strip():
            raise serializers.ValidationError("Institution is required.")
        return value.strip()


class GuardianLinkCreateSerializer(StrictInputMixin, serializers.Serializer):
    guardian_id = serializers.PrimaryKeyRelatedField(queryset=Guardian.objects.all(), required=False, write_only=True)
    full_name = serializers.CharField(max_length=120)
    phone = serializers.CharField(max_length=20)
    relationship = serializers.ChoiceField(choices=StudentGuardian.Relationship.choices,
                                            default=StudentGuardian.Relationship.GUARDIAN)
    is_primary = serializers.BooleanField(default=False)
    is_emergency_contact = serializers.BooleanField(default=True)

    def validate_full_name(self, value):
        if not value.strip():
            raise serializers.ValidationError("Guardian name is required.")
        return value.strip()

    def validate_phone(self, value):
        if not value.strip() or not PHONE_RE.fullmatch(value):
            raise serializers.ValidationError("Enter a valid phone number.")
        return value.strip()

    def validate(self, attrs):
        guardian = attrs.get("guardian_id")
        if guardian and (guardian.full_name != attrs.get("full_name") or guardian.phone != attrs.get("phone")):
            raise serializers.ValidationError("The selected guardian details do not match.")
        return attrs


class GuardianLinkUpdateSerializer(StrictInputMixin, serializers.Serializer):
    full_name = serializers.CharField(max_length=120, required=False)
    phone = serializers.CharField(max_length=20, required=False)
    relationship = serializers.ChoiceField(choices=StudentGuardian.Relationship.choices, required=False)
    is_primary = serializers.BooleanField(required=False)
    is_emergency_contact = serializers.BooleanField(required=False)

    def validate_full_name(self, value):
        if not value.strip():
            raise serializers.ValidationError("Guardian name is required.")
        return value.strip()

    def validate_phone(self, value):
        if not value.strip() or not PHONE_RE.fullmatch(value):
            raise serializers.ValidationError("Enter a valid phone number.")
        return value.strip()


class GuardianLinkReadSerializer(serializers.ModelSerializer):
    guardian_id = serializers.UUIDField(read_only=True)
    full_name = serializers.CharField(source="guardian.full_name", read_only=True)
    phone = serializers.CharField(source="guardian.phone", read_only=True)

    class Meta:
        model = StudentGuardian
        fields = ("id", "guardian_id", "full_name", "phone", "relationship", "is_primary", "is_emergency_contact")


class CourseEnrollmentCreateSerializer(StrictInputMixin, serializers.ModelSerializer):
    section = serializers.PrimaryKeyRelatedField(queryset=CourseSection.objects.select_related("course"))

    class Meta:
        model = CourseEnrollment
        fields = ("section", "status")
        extra_kwargs = {"status": {"required": False}}

    def validate_section(self, section):
        student = self.context["student"]
        if section.cohort_id and section.cohort_id != student.cohort_id:
            raise serializers.ValidationError("The course section is assigned to a different cohort.")
        if section.course.program_id and section.course.program_id != student.program_id:
            raise serializers.ValidationError("The course section belongs to a different program.")
        return section


class CourseEnrollmentUpdateSerializer(StrictInputMixin, serializers.ModelSerializer):
    class Meta:
        model = CourseEnrollment
        fields = ("status",)


class CourseEnrollmentReadSerializer(serializers.ModelSerializer):
    section = serializers.UUIDField(source="section_id", read_only=True)
    section_code = serializers.CharField(source="section.section_code", read_only=True)
    course = serializers.SerializerMethodField()
    term = serializers.SerializerMethodField()

    class Meta:
        model = CourseEnrollment
        fields = ("id", "section", "section_code", "course", "term", "status")

    def get_course(self, instance):
        return {"id": str(instance.section.course_id), "code": instance.section.course.code,
                "title": instance.section.course.title}

    def get_term(self, instance):
        return {"id": str(instance.section.term_id), "name": instance.section.term.name,
                "academic_year": instance.section.term.academic_year.label}


class StudentDetailSerializer(serializers.ModelSerializer):
    account = serializers.UUIDField(read_only=True, allow_null=True)
    username = serializers.CharField(source="account.user.username", read_only=True, allow_null=True)
    program = ProgramSummarySerializer(read_only=True)
    cohort = CohortSummarySerializer(read_only=True)
    entry_term = EntryTermSerializer(read_only=True, allow_null=True)
    guardians = serializers.SerializerMethodField()
    address = serializers.SerializerMethodField()
    previous_education = serializers.SerializerMethodField()
    course_enrollments = serializers.SerializerMethodField()

    class Meta:
        model = Student
        fields = ("id", "account", "username", "prn", "roll_number", "full_name", "date_of_birth",
                  "phone", "email", "is_active", "program", "cohort", "entry_term", "guardians",
                  "address", "previous_education", "course_enrollments", "created_at", "updated_at")

    def get_guardians(self, instance):
        links = instance.guardian_links.all()
        return GuardianLinkReadSerializer(links, many=True).data

    def get_address(self, instance):
        try:
            return StudentAddressSerializer(instance.address).data
        except ObjectDoesNotExist:
            return None

    def get_previous_education(self, instance):
        try:
            return PreviousEducationSerializer(instance.previous_education).data
        except ObjectDoesNotExist:
            return None

    def get_course_enrollments(self, instance):
        enrollments = instance.course_enrollments.all()
        return CourseEnrollmentReadSerializer(enrollments, many=True).data
