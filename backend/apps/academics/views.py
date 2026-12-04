from rest_framework.authentication import SessionAuthentication
from rest_framework.filters import OrderingFilter
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.viewsets import ModelViewSet

from apps.academics.filters import AcademicFilterBackend, AcademicPagination
from apps.academics.models import AcademicYear, Cohort, Course, CourseSection, Department, Program, Term
from apps.academics.permissions import AcademicAdministratorPermission, AcademicMasterDataPermission
from apps.academics.serializers import (
    AcademicYearSerializer,
    CohortStudentSerializer,
    CohortSerializer,
    CourseSectionSerializer,
    CourseSerializer,
    DepartmentSerializer,
    ProgramSerializer,
    TermSerializer,
)
from apps.academics.services import delete_or_deactivate
from apps.students.models import Student


class AcademicModelViewSet(ModelViewSet):
    authentication_classes = (SessionAuthentication,)
    permission_classes = (AcademicMasterDataPermission,)
    pagination_class = AcademicPagination
    filter_backends = (AcademicFilterBackend, OrderingFilter)
    academic_filters = {}
    search_fields = ()
    ordering_fields = ()
    ordering = ()

    def perform_destroy(self, instance):
        delete_or_deactivate(instance)


class DepartmentViewSet(AcademicModelViewSet):
    queryset = Department.objects.all()
    serializer_class = DepartmentSerializer
    academic_filters = {"is_active": ("boolean", "is_active")}
    search_fields = ("code", "name")
    ordering_fields = ("code", "name", "created_at")
    ordering = ("name",)


class ProgramViewSet(AcademicModelViewSet):
    queryset = Program.objects.select_related("department")
    serializer_class = ProgramSerializer
    academic_filters = {"department": ("relation", "department_id"),
                        "is_active": ("boolean", "is_active")}
    search_fields = ("code", "name", "department__name")
    ordering_fields = ("code", "name", "department__name", "created_at")
    ordering = ("name",)


class AcademicYearViewSet(AcademicModelViewSet):
    queryset = AcademicYear.objects.all()
    serializer_class = AcademicYearSerializer
    search_fields = ("label",)
    ordering_fields = ("label", "starts_on", "ends_on", "created_at")
    ordering = ("-starts_on",)


class TermViewSet(AcademicModelViewSet):
    queryset = Term.objects.select_related("academic_year")
    serializer_class = TermSerializer
    academic_filters = {"academic_year": ("relation", "academic_year_id"),
                        "semester_number": ("integer", "semester_number")}
    search_fields = ("name", "academic_year__label")
    ordering_fields = ("name", "semester_number", "academic_year__starts_on", "created_at")
    ordering = ("academic_year__starts_on", "semester_number")


class CohortViewSet(AcademicModelViewSet):
    queryset = Cohort.objects.select_related("program__department", "academic_year")
    serializer_class = CohortSerializer
    academic_filters = {
        "program": ("relation", "program_id"),
        "academic_year": ("relation", "academic_year_id"),
        "year_of_study": ("integer", "year_of_study"),
        "section": ("text", "section"),
    }
    search_fields = ("program__code", "program__name", "academic_year__label", "section")
    ordering_fields = ("program__name", "academic_year__starts_on", "year_of_study", "section", "created_at")
    ordering = ("program__name", "year_of_study", "section")

    @action(detail=True, methods=("get",), permission_classes=(AcademicAdministratorPermission,))
    def students(self, request, pk=None):
        cohort = self.get_object()
        queryset = Student.objects.filter(cohort=cohort).only(
            "id", "prn", "roll_number", "full_name", "is_active"
        ).order_by("prn")
        page = self.paginate_queryset(queryset)
        serializer = CohortStudentSerializer(page if page is not None else queryset, many=True)
        if page is not None:
            return self.get_paginated_response(serializer.data)
        return Response(serializer.data)


class CourseViewSet(AcademicModelViewSet):
    queryset = Course.objects.select_related("department", "program")
    serializer_class = CourseSerializer
    academic_filters = {"department": ("relation", "department_id"),
                        "program": ("relation", "program_id"),
                        "is_active": ("boolean", "is_active")}
    search_fields = ("code", "title", "department__name", "program__name")
    ordering_fields = ("code", "title", "department__name", "program__name", "created_at")
    ordering = ("code",)


class CourseSectionViewSet(AcademicModelViewSet):
    queryset = CourseSection.objects.select_related(
        "course__department", "course__program", "term__academic_year", "cohort__program", "cohort__academic_year"
    )
    serializer_class = CourseSectionSerializer
    academic_filters = {"course": ("relation", "course_id"),
                        "term": ("relation", "term_id"),
                        "cohort": ("relation", "cohort_id")}
    search_fields = ("course__code", "course__title", "term__name", "term__academic_year__label", "section_code")
    ordering_fields = ("course__code", "term__academic_year__starts_on", "term__semester_number",
                       "section_code", "created_at")
    ordering = ("term__academic_year__starts_on", "course__code", "section_code")
