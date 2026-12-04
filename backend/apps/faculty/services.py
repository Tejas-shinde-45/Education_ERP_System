from django.db.models import Count
from rest_framework.exceptions import NotFound

from apps.faculty.models import CourseTeachingAssignment, FacultyProfile


def faculty_queryset():
    return FacultyProfile.objects.select_related("account", "department").annotate(
        assignment_count=Count("teaching_assignments", distinct=True)
    )


def assignment_queryset():
    return CourseTeachingAssignment.objects.select_related(
        "faculty__account", "faculty__department", "section__course__department",
        "section__course__program", "section__term__academic_year",
        "section__cohort__program",
    )


def workload_summary(faculty_id):
    faculty = faculty_queryset().filter(pk=faculty_id).first()
    if not faculty:
        raise NotFound("Faculty profile not found.")
    by_term = list(faculty.teaching_assignments.values(
        "section__term_id", "section__term__name", "section__term__academic_year__label"
    ).annotate(assignment_count=Count("id")).order_by(
        "section__term__academic_year__starts_on", "section__term__semester_number"
    ))
    return {
        "faculty": str(faculty.pk),
        "faculty_name": faculty.account.display_name if faculty.account_id else faculty.employee_number,
        "assignment_count": faculty.assignment_count,
        "assigned_sections": faculty.assignment_count,
        "by_term": [
            {
                "term": str(item["section__term_id"]),
                "term_name": item["section__term__name"],
                "academic_year": item["section__term__academic_year__label"],
                "assignment_count": item["assignment_count"],
            }
            for item in by_term
        ],
    }
