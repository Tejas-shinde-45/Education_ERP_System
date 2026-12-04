from django.db import IntegrityError, transaction
from django.db.models import Prefetch
from rest_framework.exceptions import APIException

from apps.students.models import CourseEnrollment, Guardian, Student, StudentGuardian


class ConflictError(APIException):
    status_code = 409
    default_detail = "The requested change conflicts with an existing record."
    default_code = "conflict"


def student_queryset():
    return Student.objects.select_related(
        "account__user", "program__department", "cohort__academic_year", "entry_term__academic_year"
    ).prefetch_related(
        Prefetch("guardian_links", queryset=StudentGuardian.objects.select_related("guardian").order_by("-is_primary", "guardian__full_name")),
        Prefetch("course_enrollments", queryset=CourseEnrollment.objects.select_related(
            "section__course", "section__term__academic_year", "section__cohort")),
        "address", "previous_education",
    )


def create_student(serializer):
    try:
        with transaction.atomic():
            return serializer.save()
    except IntegrityError as exc:
        raise ConflictError("PRN, roll number, or account is already assigned to another student.") from exc


def update_student(serializer):
    try:
        with transaction.atomic():
            return serializer.save()
    except IntegrityError as exc:
        raise ConflictError("PRN, roll number, or account is already assigned to another student.") from exc


def deactivate_student(student):
    student.is_active = False
    student.save(update_fields=("is_active", "updated_at"))
    return student


def create_guardian_link(student, values):
    values = dict(values)
    try:
        with transaction.atomic():
            if values["is_primary"] and student.guardian_links.filter(is_primary=True).exists():
                raise ConflictError("This student already has a primary guardian.")
            guardian = values.pop("guardian_id", None)
            if guardian:
                values.pop("full_name")
                values.pop("phone")
            else:
                guardian = Guardian.objects.create(full_name=values.pop("full_name"), phone=values.pop("phone"))
            return StudentGuardian.objects.create(student=student, guardian=guardian, **values)
    except IntegrityError as exc:
        raise ConflictError("That guardian is already linked, or a primary guardian already exists.") from exc


def update_guardian_link(link, values):
    values = dict(values)
    try:
        with transaction.atomic():
            if values.get("is_primary") and link.student.guardian_links.filter(is_primary=True).exclude(pk=link.pk).exists():
                raise ConflictError("This student already has a primary guardian.")
            guardian_fields = {}
            for name in ("full_name", "phone"):
                if name in values:
                    guardian_fields[name] = values.pop(name)
            for name, value in values.items():
                setattr(link, name, value)
            if guardian_fields:
                for name, value in guardian_fields.items():
                    setattr(link.guardian, name, value)
                link.guardian.save(update_fields=(*guardian_fields, "updated_at"))
            link.save()
            return link
    except IntegrityError as exc:
        raise ConflictError("This student already has a primary guardian.") from exc


def create_course_enrollment(student, serializer):
    if not student.is_active:
        raise ConflictError("Cannot enroll an inactive student.")
    try:
        with transaction.atomic():
            return serializer.save(student=student)
    except IntegrityError as exc:
        raise ConflictError("This student is already enrolled in that course section.") from exc


def withdraw_course_enrollment(enrollment):
    enrollment.status = CourseEnrollment.Status.WITHDRAWN
    enrollment.save(update_fields=("status", "updated_at"))
    return enrollment
