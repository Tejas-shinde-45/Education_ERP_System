from django.db import IntegrityError, transaction
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.authentication import SessionAuthentication

from apps.admissions.filters import AdmissionsFilterBackend, AdmissionsPagination
from apps.admissions.models import Application, ApplicationDecision, EnrollmentDraft
from apps.admissions.permissions import AdmissionsAdminPermission
from apps.admissions.serializers import (
    ApplicationDecisionSerializer,
    ApplicationDecisionWriteSerializer,
    ApplicationSerializer,
    ApplicationWriteSerializer,
    CompleteEnrollmentSerializer,
    EnrollmentDraftSerializer,
    EnrollmentDraftWriteSerializer,
    StudentEnrollmentSummarySerializer,
)
from apps.admissions.services import Conflict, complete_enrollment, record_decision


class AdmissionsViewSet(viewsets.GenericViewSet):
    authentication_classes = (SessionAuthentication,)
    permission_classes = (AdmissionsAdminPermission,)
    filter_backends = (AdmissionsFilterBackend,)
    pagination_class = AdmissionsPagination


class ApplicationViewSet(
    mixins.ListModelMixin,
    mixins.CreateModelMixin,
    mixins.RetrieveModelMixin,
    mixins.UpdateModelMixin,
    AdmissionsViewSet,
):
    queryset = Application.objects.all()
    serializer_class = ApplicationSerializer
    search_fields = ("application_number", "applicant_name", "program__name", "program__code")
    ordering_fields = ("created_at", "updated_at", "application_number", "applicant_name", "status")
    http_method_names = ("get", "post", "put", "patch", "head", "options")

    def get_queryset(self):
        return Application.objects.select_related(
            "program", "intake_term__academic_year", "enrolled_student"
        ).prefetch_related("decision_history__recorded_by")

    def get_serializer_class(self):
        if self.action in ("create", "update", "partial_update"):
            return ApplicationWriteSerializer
        return ApplicationSerializer

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            with transaction.atomic():
                application = serializer.save(status=Application.Status.SUBMITTED)
        except IntegrityError as exc:
            raise Conflict("That application number is already in use.") from exc
        output = ApplicationSerializer(application, context=self.get_serializer_context())
        return Response(output.data, status=status.HTTP_201_CREATED)

    def perform_update(self, serializer):
        try:
            with transaction.atomic():
                serializer.save()
        except IntegrityError as exc:
            raise Conflict("That application number is already in use.") from exc

    def _make_decision(self, request, application, decision_status):
        serializer = ApplicationDecisionWriteSerializer(data={
            "status": decision_status,
            "reason": request.data.get("reason", ""),
        })
        serializer.is_valid(raise_exception=True)
        updated, decision = record_decision(
            application.pk,
            serializer.validated_data["status"],
            serializer.validated_data["reason"],
            request.user.erp_profile,
        )
        return Response({
            "application": ApplicationSerializer(updated, context=self.get_serializer_context()).data,
            "decision": ApplicationDecisionSerializer(decision, context=self.get_serializer_context()).data,
        }, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=("post",), url_path="decisions")
    def decisions(self, request, pk=None):
        serializer = ApplicationDecisionWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return self._make_decision(
            request, self.get_object(), serializer.validated_data["status"]
        )

    @action(detail=True, methods=("post",), url_path="review")
    def review(self, request, pk=None):
        return self._make_decision(request, self.get_object(), Application.Status.UNDER_REVIEW)

    @action(detail=True, methods=("post",), url_path="approve")
    def approve(self, request, pk=None):
        return self._make_decision(request, self.get_object(), Application.Status.ADMITTED)

    @action(detail=True, methods=("post",), url_path="reject")
    def reject(self, request, pk=None):
        return self._make_decision(request, self.get_object(), Application.Status.REJECTED)

    @action(detail=True, methods=("get",), url_path="decision-history")
    def decision_history(self, request, pk=None):
        application = self.get_object()
        decisions = application.decision_history.select_related("recorded_by").all()
        return Response(ApplicationDecisionSerializer(decisions, many=True).data)

    @action(detail=True, methods=("post",), url_path="enrollment-draft")
    def enrollment_draft(self, request, pk=None):
        application = self.get_object()
        if application.status != Application.Status.ADMITTED:
            raise Conflict("An enrollment draft can only be opened for an admitted applicant.")
        draft, created = EnrollmentDraft.objects.get_or_create(application=application)
        data = EnrollmentDraftSerializer(draft, context=self.get_serializer_context()).data
        return Response(data, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)


class ApplicationDecisionViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, AdmissionsViewSet):
    serializer_class = ApplicationDecisionSerializer
    search_fields = ("application__application_number", "application__applicant_name", "reason")
    ordering_fields = ("recorded_at", "created_at", "status")
    queryset = ApplicationDecision.objects.all()

    def get_queryset(self):
        return ApplicationDecision.objects.select_related(
            "application__program", "application__intake_term__academic_year", "recorded_by"
        )


class EnrollmentDraftViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.UpdateModelMixin,
    AdmissionsViewSet,
):
    serializer_class = EnrollmentDraftSerializer
    search_fields = ("application__application_number", "application__applicant_name", "full_name", "prn")
    ordering_fields = ("created_at", "updated_at", "current_step")
    queryset = EnrollmentDraft.objects.all()
    http_method_names = ("get", "put", "patch", "post", "head", "options")

    def get_queryset(self):
        return EnrollmentDraft.objects.select_related(
            "application__program", "application__intake_term__academic_year",
            "application__enrolled_student", "cohort__program",
        )

    def get_serializer_class(self):
        if self.action in ("update", "partial_update"):
            return EnrollmentDraftWriteSerializer
        return EnrollmentDraftSerializer

    def get_serializer(self, *args, **kwargs):
        if self.action in ("update", "partial_update"):
            kwargs.setdefault("context", self.get_serializer_context())
            return self.get_serializer_class()(*args, **kwargs)
        return super().get_serializer(*args, **kwargs)

    def get_serializer_context(self):
        context = super().get_serializer_context()
        if self.action in ("update", "partial_update") and getattr(self, "_draft_for_validation", None):
            context["application"] = self._draft_for_validation.application
        return context

    def update(self, request, *args, **kwargs):
        instance = self.get_object()
        if instance.application.enrolled_student_id:
            raise Conflict("A completed enrollment cannot be edited.")
        self._draft_for_validation = instance
        partial = kwargs.pop("partial", False)
        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        try:
            self.perform_update(serializer)
        except IntegrityError as exc:
            raise Conflict("The enrollment draft conflicts with existing data.") from exc
        return Response(EnrollmentDraftSerializer(serializer.instance, context=self.get_serializer_context()).data)

    @action(detail=True, methods=("post",), url_path="complete")
    def complete(self, request, pk=None):
        serializer = CompleteEnrollmentSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        draft, student, created = complete_enrollment(
            self.get_object().pk,
            existing_student_id=serializer.validated_data.get("student_id"),
        )
        return Response({
            "draft": EnrollmentDraftSerializer(draft, context=self.get_serializer_context()).data,
            "student": StudentEnrollmentSummarySerializer(student).data,
        }, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)
