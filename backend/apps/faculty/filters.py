from uuid import UUID

from rest_framework.exceptions import ValidationError
from rest_framework.filters import SearchFilter
from rest_framework.pagination import PageNumberPagination


class FacultyPagination(PageNumberPagination):
    page_size = 25
    page_size_query_param = "page_size"
    max_page_size = 100


class FacultyFilterBackend(SearchFilter):
    """Search plus validated query filters for faculty and assignment endpoints."""

    def filter_queryset(self, request, queryset, view):
        queryset = super().filter_queryset(request, queryset, view)
        model_name = queryset.model.__name__
        if model_name == "FacultyProfile":
            fields = {"department": "department_id"}
            if request.query_params.get("designation"):
                queryset = queryset.filter(designation__icontains=request.query_params["designation"].strip())
            if request.query_params.get("employee_number"):
                queryset = queryset.filter(employee_number__icontains=request.query_params["employee_number"].strip())
            if request.query_params.get("is_active") is not None:
                value = request.query_params["is_active"].lower()
                if value not in ("true", "false", "1", "0"):
                    raise ValidationError({"is_active": "Use true or false."})
                queryset = queryset.filter(is_active=value in ("true", "1"))
        elif model_name == "CourseTeachingAssignment":
            fields = {
                "faculty": "faculty_id", "section": "section_id", "course": "section__course_id",
                "department": "section__course__department_id", "term": "section__term_id",
                "academic_year": "section__term__academic_year_id",
            }
            if request.query_params.get("is_primary") is not None:
                value = request.query_params["is_primary"].lower()
                if value not in ("true", "false", "1", "0"):
                    raise ValidationError({"is_primary": "Use true or false."})
                queryset = queryset.filter(is_primary=value in ("true", "1"))
        else:
            fields = {}

        for parameter, field in fields.items():
            value = request.query_params.get(parameter)
            if not value:
                continue
            try:
                value = str(UUID(value))
            except (TypeError, ValueError):
                raise ValidationError({parameter: "Enter a valid identifier."})
            queryset = queryset.filter(**{field: value})
        return queryset
