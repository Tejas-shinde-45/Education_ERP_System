from django.db import IntegrityError, transaction
from rest_framework import status, viewsets
from rest_framework.authentication import SessionAuthentication
from rest_framework.decorators import action
from rest_framework.exceptions import APIException
from rest_framework.filters import OrderingFilter
from rest_framework.response import Response

from apps.accounts.models import AccountProfile
from apps.faculty.filters import FacultyFilterBackend, FacultyPagination
from apps.faculty.permissions import (
    FacultyAssignmentReadPermission,
    FacultyProfilePermission,
    TeachingAssignmentPermission,
    active_erp_profile,
)
from apps.faculty.serializers import (
    FacultyProfileSerializer,
    FacultySelfProfileSerializer,
    TeachingAssignmentReadSerializer,
    TeachingAssignmentWriteSerializer,
)
from apps.faculty.services import assignment_queryset, faculty_queryset, workload_summary


class Conflict(APIException):
    status_code = 409
    default_code = "conflict"
    default_detail = "The requested faculty change conflicts with existing records."


class FacultyProfileViewSet(viewsets.ModelViewSet):
    authentication_classes = (SessionAuthentication,)
    permission_classes = (FacultyProfilePermission,)
    pagination_class = FacultyPagination
    filter_backends = (FacultyFilterBackend, OrderingFilter)
    search_fields = ("employee_number", "designation", "account__display_name", "department__name", "department__code")
    ordering_fields = ("employee_number", "designation", "department__name", "account__display_name", "is_active", "created_at")
    ordering = ("department__name", "account__display_name")
    http_method_names = ("get", "post", "put", "patch", "delete", "head", "options")

    def get_queryset(self):
        queryset = faculty_queryset()
        profile = active_erp_profile(self.request)
        if profile and profile.role == AccountProfile.Role.FACULTY:
            return queryset.filter(account=profile)
        if profile and profile.role == AccountProfile.Role.STUDENT:
            return queryset.filter(is_active=True)
        return queryset

    def get_serializer_class(self):
        profile = active_erp_profile(self.request)
        if profile and profile.role == AccountProfile.Role.FACULTY and self.action in ("update", "partial_update"):
            return FacultySelfProfileSerializer
        return FacultyProfileSerializer

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            with transaction.atomic():
                instance = serializer.save()
        except IntegrityError as exc:
            raise Conflict("The account or employee number is already linked to a faculty profile.") from exc
        return Response(FacultyProfileSerializer(instance, context=self.get_serializer_context()).data,
                        status=status.HTTP_201_CREATED)

    def perform_update(self, serializer):
        try:
            with transaction.atomic():
                serializer.save()
        except IntegrityError as exc:
            raise Conflict("The account or employee number is already linked to a faculty profile.") from exc

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop("partial", False)
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        self.perform_update(serializer)
        return Response(FacultyProfileSerializer(serializer.instance, context=self.get_serializer_context()).data)

    def perform_destroy(self, instance):
        if instance.is_active:
            instance.is_active = False
            instance.save(update_fields=("is_active", "updated_at"))

    @action(detail=True, methods=("get",), url_path="assignments", permission_classes=(FacultyAssignmentReadPermission,))
    def assignments(self, request, pk=None):
        faculty = self.get_object()
        queryset = assignment_queryset().filter(faculty=faculty)
        page = self.paginate_queryset(queryset)
        data = TeachingAssignmentReadSerializer(
            page if page is not None else queryset, many=True, context=self.get_serializer_context()
        ).data
        if page is not None:
            return self.get_paginated_response(data)
        return Response(data)

    @action(detail=True, methods=("get",), url_path="workload", permission_classes=(FacultyAssignmentReadPermission,))
    def workload(self, request, pk=None):
        faculty = self.get_object()
        return Response(workload_summary(faculty.pk))


class TeachingAssignmentViewSet(viewsets.ModelViewSet):
    authentication_classes = (SessionAuthentication,)
    permission_classes = (TeachingAssignmentPermission,)
    pagination_class = FacultyPagination
    filter_backends = (FacultyFilterBackend, OrderingFilter)
    search_fields = (
        "faculty__employee_number", "faculty__account__display_name", "faculty__department__name",
        "section__course__code", "section__course__title", "section__section_code",
        "section__term__name", "section__term__academic_year__label",
    )
    ordering_fields = (
        "faculty__account__display_name", "faculty__employee_number", "section__course__code",
        "section__section_code", "section__term__semester_number", "is_primary", "created_at",
    )
    ordering = ("section__term__academic_year__starts_on", "section__term__semester_number", "section__course__code")
    serializer_class = TeachingAssignmentReadSerializer
    http_method_names = ("get", "post", "put", "patch", "delete", "head", "options")

    def get_queryset(self):
        queryset = assignment_queryset()
        profile = active_erp_profile(self.request)
        if profile and profile.role == AccountProfile.Role.FACULTY:
            return queryset.filter(faculty__account=profile)
        return queryset

    def get_serializer_class(self):
        if self.action in ("create", "update", "partial_update"):
            return TeachingAssignmentWriteSerializer
        return TeachingAssignmentReadSerializer

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            with transaction.atomic():
                assignment = serializer.save()
        except IntegrityError as exc:
            raise Conflict("This faculty member is already assigned to the section.") from exc
        return Response(TeachingAssignmentReadSerializer(
            assignment_queryset().get(pk=assignment.pk), context=self.get_serializer_context()
        ).data, status=status.HTTP_201_CREATED)

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop("partial", False)
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        try:
            with transaction.atomic():
                assignment = serializer.save()
        except IntegrityError as exc:
            raise Conflict("This faculty member is already assigned to the section.") from exc
        return Response(TeachingAssignmentReadSerializer(
            assignment_queryset().get(pk=assignment.pk), context=self.get_serializer_context()
        ).data)

    def perform_destroy(self, instance):
        instance.delete()
