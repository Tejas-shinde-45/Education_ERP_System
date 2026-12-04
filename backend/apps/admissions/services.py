from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework.exceptions import APIException, ValidationError

from apps.admissions.models import Application, ApplicationDecision, EnrollmentDraft
from apps.students.models import (
    Guardian,
    PreviousEducation,
    Student,
    StudentAddress,
    StudentGuardian,
)


class Conflict(APIException):
    status_code = 409
    default_code = "conflict"
    default_detail = "The requested admissions change conflicts with existing records."


ALLOWED_TRANSITIONS = {
    Application.Status.SUBMITTED: {
        Application.Status.UNDER_REVIEW,
        Application.Status.WAITLISTED,
        Application.Status.ADMITTED,
        Application.Status.REJECTED,
    },
    Application.Status.UNDER_REVIEW: {
        Application.Status.WAITLISTED,
        Application.Status.ADMITTED,
        Application.Status.REJECTED,
    },
    Application.Status.WAITLISTED: {
        Application.Status.UNDER_REVIEW,
        Application.Status.ADMITTED,
        Application.Status.REJECTED,
    },
}


@transaction.atomic
def record_decision(application_id, status, reason, recorded_by):
    application = Application.objects.select_for_update().get(pk=application_id)
    if status not in ALLOWED_TRANSITIONS.get(application.status, set()):
        raise Conflict(f"Cannot change an application from {application.status} to {status}.")
    decision = ApplicationDecision.objects.create(
        application=application,
        status=status,
        reason=reason,
        recorded_by=recorded_by,
        recorded_at=timezone.now(),
    )
    application.status = status
    application.save(update_fields=("status", "updated_at"))
    return application, decision


def _required(draft, field, label):
    value = getattr(draft, field)
    if value is None or (isinstance(value, str) and not value.strip()):
        raise ValidationError({field: f"{label} is required to complete enrollment."})
    return value


@transaction.atomic
def complete_enrollment(draft_id, existing_student_id=None):
    draft = EnrollmentDraft.objects.select_for_update().select_related(
        "application__program", "application__intake_term", "cohort"
    ).get(pk=draft_id)
    application = Application.objects.select_for_update().get(pk=draft.application_id)
    if application.enrolled_student_id:
        return draft, application.enrolled_student, False
    if application.status != Application.Status.ADMITTED:
        raise Conflict("Only an admitted applicant can be enrolled.")

    if existing_student_id:
        student = Student.objects.select_for_update().select_related(
            "program", "cohort__academic_year"
        ).filter(pk=existing_student_id).first()
        if student is None:
            raise ValidationError({"student_id": "The selected student does not exist."})
        if student.program_id != application.program_id:
            raise ValidationError({"student_id": "The student must belong to the application's program."})
        if student.cohort.academic_year_id != application.intake_term.academic_year_id:
            raise ValidationError({"student_id": "The student cohort must match the application's intake academic year."})
        if draft.cohort_id and draft.cohort_id != student.cohort_id:
            raise ValidationError({"student_id": "The selected student does not match the draft cohort."})
        if draft.prn and "".join(draft.prn.split()).casefold() != "".join(student.prn.split()).casefold():
            raise ValidationError({"student_id": "The selected student does not match the draft PRN."})
        if student.entry_term_id and student.entry_term_id != application.intake_term_id:
            raise ValidationError({"student_id": "The student's entry term does not match the application."})
        if Application.objects.filter(enrolled_student_id=student.pk).exclude(pk=application.pk).exists():
            raise Conflict("This student is already linked to another application.")
        application.enrolled_student = student
        application.save(update_fields=("enrolled_student", "updated_at"))
        draft.current_step = 4
        draft.save(update_fields=("current_step", "updated_at"))
        return draft, student, False

    required = {
        "full_name": "Student name",
        "prn": "PRN",
        "roll_number": "Roll number",
        "cohort": "Cohort",
        "date_of_birth": "Date of birth",
        "phone": "Student phone",
        "email": "Student email",
        "guardian_name": "Guardian name",
        "guardian_relationship": "Guardian relationship",
        "guardian_phone": "Guardian phone",
        "address": "Address",
        "city": "City",
        "state": "State",
        "pincode": "PIN code",
        "previous_qualification": "Previous qualification",
        "previous_institution": "Previous institution",
        "passing_year": "Passing year",
    }
    values = {field: _required(draft, field, label) for field, label in required.items()}
    cohort = values["cohort"]
    if cohort.program_id != application.program_id:
        raise ValidationError({"cohort": "The cohort must belong to the application's program."})
    if cohort.academic_year_id != application.intake_term.academic_year_id:
        raise ValidationError({"cohort": "The cohort must belong to the application's intake academic year."})

    # Check common conflicts before writing; database uniqueness remains the final guard.
    if Student.objects.filter(prn__iexact=values["prn"]).exists():
        raise Conflict("A student with this PRN already exists.")
    if Student.objects.filter(cohort=cohort, roll_number__iexact=values["roll_number"]).exists():
        raise Conflict("This roll number is already used in the cohort.")

    try:
        student = Student.objects.create(
            account=None,
            program=application.program,
            cohort=cohort,
            entry_term=application.intake_term,
            prn=values["prn"],
            roll_number=values["roll_number"],
            full_name=values["full_name"],
            date_of_birth=values["date_of_birth"],
            phone=values["phone"],
            email=draft.email,
        )
        guardian = Guardian.objects.filter(
            full_name__iexact=values["guardian_name"].strip(),
            phone__iexact=values["guardian_phone"].strip(),
        ).first()
        if guardian is None:
            guardian = Guardian.objects.create(
                full_name=values["guardian_name"].strip(),
                phone=values["guardian_phone"].strip(),
            )
        relationship = draft.guardian_relationship.strip().lower()
        relationship = "parent" if relationship in {"parent", "father", "mother"} else relationship
        if relationship not in StudentGuardian.Relationship.values:
            relationship = "other"
        StudentGuardian.objects.create(
            student=student, guardian=guardian, relationship=relationship,
            is_primary=True, is_emergency_contact=True,
        )
        StudentAddress.objects.create(
            student=student, address=draft.address, city=draft.city,
            state=draft.state, pincode=draft.pincode,
        )
        PreviousEducation.objects.create(
            student=student, qualification=draft.previous_qualification,
            institution=draft.previous_institution, passing_year=draft.passing_year,
        )
        application.enrolled_student = student
        application.save(update_fields=("enrolled_student", "updated_at"))
        draft.current_step = 4
        draft.save(update_fields=("current_step", "updated_at"))
    except IntegrityError as exc:
        raise Conflict("The PRN, roll number, or linked enrollment information conflicts with an existing record.") from exc
    return draft, student, True
