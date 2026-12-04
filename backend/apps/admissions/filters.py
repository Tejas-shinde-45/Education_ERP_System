from datetime import date
from uuid import UUID

from rest_framework.exceptions import ValidationError
from rest_framework.filters import SearchFilter
from rest_framework.pagination import PageNumberPagination

from apps.admissions.models import Application


class AdmissionsPagination(PageNumberPagination):
    page_size = 25
    page_size_query_param = "page_size"
    max_page_size = 100


class AdmissionsFilterBackend(SearchFilter):
    """Search plus validated, explicitly supported admissions query parameters."""

    def filter_queryset(self, request, queryset, view):
        queryset = super().filter_queryset(request, queryset, view)
        params = request.query_params
        model_name = queryset.model.__name__
        if params.get("status"):
            allowed = {value for value, _ in Application.Status.choices}
            statuses = params.getlist("status")
            if any(value not in allowed for value in statuses):
                raise ValidationError({"status": "Unsupported admissions status."})
            status_field = "application__status" if model_name == "EnrollmentDraft" else "status"
            queryset = queryset.filter(**{f"{status_field}__in": statuses})
        field_map = {
            "Application": {"program": "program_id", "intake_term": "intake_term_id"},
            "ApplicationDecision": {"application": "application_id", "program": "application__program_id",
                                     "intake_term": "application__intake_term_id"},
            "EnrollmentDraft": {"application": "application_id", "program": "application__program_id",
                                "intake_term": "application__intake_term_id", "cohort": "cohort_id"},
        }.get(model_name, {})
        for param, field in field_map.items():
            value = params.get(param)
            if value:
                try:
                    value = str(UUID(value))
                    queryset = queryset.filter(**{field: value})
                except (ValueError, TypeError):
                    raise ValidationError({param: "Enter a valid identifier."})
        academic_year = params.get("academic_year")
        if academic_year:
            try:
                academic_year = str(UUID(academic_year))
            except (ValueError, TypeError):
                raise ValidationError({"academic_year": "Enter a valid identifier."})
            if model_name != "Application":
                queryset = queryset.filter(application__intake_term__academic_year_id=academic_year)
            else:
                queryset = queryset.filter(intake_term__academic_year_id=academic_year)
        for param, lookup in (("created_after", "created_at__date__gte"), ("created_before", "created_at__date__lte")):
            value = params.get(param)
            if value:
                try:
                    date.fromisoformat(value)
                except ValueError:
                    raise ValidationError({param: "Use an ISO date (YYYY-MM-DD)."})
                queryset = queryset.filter(**{lookup: value})
        return queryset
