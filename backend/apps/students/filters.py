from uuid import UUID

from django.db.models import Count, Q
from rest_framework import serializers
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response

from apps.academics.models import Cohort, Program
from apps.students.models import Student
from apps.students.services import student_queryset


def _related_id(model, value, label):
    try:
        identifier = UUID(str(value))
    except (ValueError, TypeError, AttributeError):
        raise serializers.ValidationError({label: f"Choose a valid {label}."})
    if not model.objects.filter(pk=identifier).exists():
        raise serializers.ValidationError({label: f"Choose a valid {label}."})
    return identifier


def filter_students(query_params):
    queryset = student_queryset()
    search = (query_params.get("search") or query_params.get("q") or "").strip()
    if search:
        queryset = queryset.filter(
            Q(full_name__icontains=search)
            | Q(prn__icontains=search)
            | Q(roll_number__icontains=search)
            | Q(email__icontains=search)
            | Q(phone__icontains=search)
        )
    if query_params.get("program"):
        queryset = queryset.filter(program_id=_related_id(Program, query_params["program"], "program"))
    if query_params.get("cohort"):
        queryset = queryset.filter(cohort_id=_related_id(Cohort, query_params["cohort"], "cohort"))
    if "is_active" in query_params:
        value = query_params["is_active"]
        if value not in ("true", "false"):
            raise serializers.ValidationError({"is_active": "is_active must be true or false."})
        queryset = queryset.filter(is_active=value == "true")

    return queryset


class StudentPagination(PageNumberPagination):
    page_size = 25
    page_size_query_param = "page_size"
    max_page_size = 100

    def get_paginated_response(self, data):
        count = self.page.paginator.count
        page_size = self.get_page_size(self.request) or self.page_size
        return Response({
            "count": count,
            "page": self.page.number,
            "page_size": page_size,
            "pages": (count + page_size - 1) // page_size,
            "results": data,
        })


def student_statistics():
    students = Student.objects.all()
    programs = students.values("program_id", "program__name").annotate(
        total=Count("id"), active=Count("id", filter=Q(is_active=True))
    ).order_by("program__name")
    return {
        "total": students.count(),
        "active": students.filter(is_active=True).count(),
        "inactive": students.filter(is_active=False).count(),
        "programs": [{"id": str(row["program_id"]), "name": row["program__name"],
                      "total": row["total"], "active": row["active"]} for row in programs],
    }
