from uuid import UUID

from rest_framework import serializers
from rest_framework.filters import SearchFilter
from rest_framework.pagination import PageNumberPagination

from apps.academics.models import AcademicYear, Cohort, Course, Department, Program, Term


RELATION_FILTERS = {
    "department": Department,
    "program": Program,
    "academic_year": AcademicYear,
    "course": Course,
    "term": Term,
    "cohort": Cohort,
}


class AcademicPagination(PageNumberPagination):
    page_size = 25
    page_size_query_param = "page_size"
    max_page_size = 100


class AcademicFilterBackend(SearchFilter):
    """Apply validated relationship and exact filters declared by each viewset."""

    def filter_queryset(self, request, queryset, view):
        queryset = super().filter_queryset(request, queryset, view)
        for name, spec in getattr(view, "academic_filters", {}).items():
            if name not in request.query_params or request.query_params[name] == "":
                continue
            value = request.query_params[name]
            kind, field = spec
            if kind == "relation":
                try:
                    identifier = UUID(str(value))
                except (ValueError, TypeError, AttributeError):
                    raise serializers.ValidationError({name: f"Choose a valid {name.replace('_', ' ')}."})
                if not RELATION_FILTERS[name].objects.filter(pk=identifier).exists():
                    raise serializers.ValidationError({name: f"Choose a valid {name.replace('_', ' ')}."})
                value = identifier
            elif kind == "boolean":
                if value.lower() not in ("true", "false"):
                    raise serializers.ValidationError({name: f"{name} must be true or false."})
                value = value.lower() == "true"
            elif kind == "integer":
                try:
                    value = int(value)
                except (TypeError, ValueError):
                    raise serializers.ValidationError({name: f"{name} must be a whole number."})
            queryset = queryset.filter(**{field: value})
        return queryset
