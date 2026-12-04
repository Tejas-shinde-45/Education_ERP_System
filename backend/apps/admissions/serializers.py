import re
from datetime import date

from django.utils import timezone
from rest_framework import serializers

from apps.academics.models import Cohort, Program, Term
from apps.admissions.models import Application, ApplicationDecision, EnrollmentDraft
from apps.students.models import Student


PHONE_RE = re.compile(r"^(?:\+91\s?)?[6-9]\d{9}$")
PRN_RE = re.compile(r"^[A-Z0-9-]{4,30}$")
PINCODE_RE = re.compile(r"^[1-9]\d{5}$")
DECISION_STATUSES = (
    Application.Status.UNDER_REVIEW,
    Application.Status.WAITLISTED,
    Application.Status.ADMITTED,
    Application.Status.REJECTED,
)


class StrictInputMixin:
    def to_internal_value(self, data):
        if not hasattr(data, "keys"):
            raise serializers.ValidationError("Send a JSON object.")
        unknown = set(data.keys()) - set(self.fields.keys())
        if unknown:
            raise serializers.ValidationError("Unknown field: " + sorted(unknown)[0])
        blank_as_none = getattr(self, "blank_as_none", ())
        if blank_as_none:
            data = data.copy()
            for field in blank_as_none:
                if data.get(field) == "":
                    data[field] = None
        return super().to_internal_value(data)


class ApplicationWriteSerializer(StrictInputMixin, serializers.ModelSerializer):
    program = serializers.PrimaryKeyRelatedField(queryset=Program.objects.filter(is_active=True))
    intake_term = serializers.PrimaryKeyRelatedField(queryset=Term.objects.select_related("academic_year"))

    class Meta:
        model = Application
        fields = ("application_number", "applicant_name", "program", "intake_term")

    def validate_application_number(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Application number is required.")
        return value

    def validate_applicant_name(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Applicant name is required.")
        return value

    def validate(self, attrs):
        if self.instance and (self.instance.enrolled_student_id or self.instance.status in (
            Application.Status.ADMITTED, Application.Status.REJECTED
        )):
            raise serializers.ValidationError("A finalized application cannot be edited.")
        return attrs


class ApplicationDecisionWriteSerializer(StrictInputMixin, serializers.Serializer):
    status = serializers.ChoiceField(choices=DECISION_STATUSES)
    reason = serializers.CharField(max_length=240, trim_whitespace=True)

    def validate_reason(self, value):
        if not value:
            raise serializers.ValidationError("A decision reason is required.")
        return value


class CompleteEnrollmentSerializer(StrictInputMixin, serializers.Serializer):
    student_id = serializers.UUIDField(required=False)


class ApplicationDecisionSerializer(serializers.ModelSerializer):
    application_number = serializers.CharField(source="application.application_number", read_only=True)
    applicant_name = serializers.CharField(source="application.applicant_name", read_only=True)
    recorded_by_name = serializers.CharField(source="recorded_by.display_name", read_only=True, allow_null=True)

    class Meta:
        model = ApplicationDecision
        fields = ("id", "application", "application_number", "applicant_name", "status", "reason",
                  "recorded_by", "recorded_by_name", "recorded_at", "created_at")
        read_only_fields = fields


class ApplicationSerializer(serializers.ModelSerializer):
    program_name = serializers.CharField(source="program.name", read_only=True)
    program_code = serializers.CharField(source="program.code", read_only=True)
    intake_term_name = serializers.CharField(source="intake_term.name", read_only=True)
    academic_year = serializers.UUIDField(source="intake_term.academic_year_id", read_only=True)
    academic_year_label = serializers.CharField(source="intake_term.academic_year.label", read_only=True)
    enrolled_student_prn = serializers.CharField(source="enrolled_student.prn", read_only=True, allow_null=True)
    decision_history = serializers.SerializerMethodField()

    class Meta:
        model = Application
        fields = ("id", "application_number", "applicant_name", "program", "program_name", "program_code",
                  "intake_term", "intake_term_name", "academic_year", "academic_year_label", "status",
                  "enrolled_student", "enrolled_student_prn", "decision_history", "created_at", "updated_at")
        read_only_fields = fields

    def get_decision_history(self, instance):
        return ApplicationDecisionSerializer(
            instance.decision_history.all(), many=True, context=self.context
        ).data


class EnrollmentDraftWriteSerializer(StrictInputMixin, serializers.ModelSerializer):
    blank_as_none = ("cohort", "date_of_birth", "passing_year")
    cohort = serializers.PrimaryKeyRelatedField(queryset=Cohort.objects.select_related("program", "academic_year"),
                                                 allow_null=True, required=False)

    class Meta:
        model = EnrollmentDraft
        fields = ("current_step", "full_name", "prn", "roll_number", "cohort", "date_of_birth",
                  "phone", "email", "guardian_name", "guardian_relationship", "guardian_phone",
                  "address", "city", "state", "pincode", "previous_qualification",
                  "previous_institution", "passing_year")
        extra_kwargs = {name: {"required": False} for name in fields}

    def validate_current_step(self, value):
        if not 0 <= value <= 4:
            raise serializers.ValidationError("Enrollment step must be between 0 and 4.")
        return value

    def validate_prn(self, value):
        normalized = "".join(value.split()).upper()
        if normalized and not PRN_RE.fullmatch(normalized):
            raise serializers.ValidationError("Enter a PRN containing 4–30 letters, digits, or hyphens.")
        return normalized

    def validate_date_of_birth(self, value):
        if value and value >= timezone.localdate():
            raise serializers.ValidationError("Date of birth must be before today.")
        return value

    def validate_phone(self, value):
        if value and not PHONE_RE.fullmatch(value.strip()):
            raise serializers.ValidationError("Enter a valid Indian mobile number.")
        return value.strip()

    def validate_guardian_phone(self, value):
        if value and not PHONE_RE.fullmatch(value.strip()):
            raise serializers.ValidationError("Enter a valid Indian guardian mobile number.")
        return value.strip()

    def validate_pincode(self, value):
        if value and not PINCODE_RE.fullmatch(value.strip()):
            raise serializers.ValidationError("Enter a valid six-digit PIN code.")
        return value.strip()

    def validate_passing_year(self, value):
        if value is not None and not 1950 <= value <= date.today().year:
            raise serializers.ValidationError("Enter a valid passing year.")
        return value

    def validate(self, attrs):
        draft = self.instance
        application = draft.application if draft else self.context["application"]
        cohort = attrs.get("cohort", getattr(draft, "cohort", None))
        if cohort and cohort.program_id != application.program_id:
            raise serializers.ValidationError({"cohort": "The cohort must belong to the application's program."})
        if cohort and cohort.academic_year_id != application.intake_term.academic_year_id:
            raise serializers.ValidationError({"cohort": "The cohort must belong to the application's intake academic year."})
        return attrs


class StudentEnrollmentSummarySerializer(serializers.ModelSerializer):
    class Meta:
        model = Student
        fields = ("id", "account", "program", "cohort", "entry_term", "prn", "roll_number",
                  "full_name", "date_of_birth", "phone", "email", "is_active")
        read_only_fields = fields


class EnrollmentDraftSerializer(serializers.ModelSerializer):
    application_number = serializers.CharField(source="application.application_number", read_only=True)
    applicant_name = serializers.CharField(source="application.applicant_name", read_only=True)
    application_status = serializers.CharField(source="application.status", read_only=True)
    program = serializers.UUIDField(source="application.program_id", read_only=True)
    intake_term = serializers.UUIDField(source="application.intake_term_id", read_only=True)
    completed = serializers.SerializerMethodField()
    student = serializers.SerializerMethodField()
    cohort_label = serializers.SerializerMethodField()

    class Meta:
        model = EnrollmentDraft
        fields = ("id", "application", "application_number", "applicant_name", "application_status",
                  "program", "intake_term", "current_step", "full_name", "prn", "roll_number", "cohort",
                  "cohort_label", "date_of_birth", "phone", "email", "guardian_name", "guardian_relationship",
                  "guardian_phone", "address", "city", "state", "pincode", "previous_qualification",
                  "previous_institution", "passing_year", "completed", "student", "created_at", "updated_at")
        read_only_fields = fields

    def get_completed(self, instance):
        return bool(instance.application.enrolled_student_id)

    def get_student(self, instance):
        student = instance.application.enrolled_student
        return StudentEnrollmentSummarySerializer(student).data if student else None

    def get_cohort_label(self, instance):
        if not instance.cohort_id:
            return None
        return f"{instance.cohort.program.name} · Year {instance.cohort.year_of_study} · {instance.cohort.section}"
