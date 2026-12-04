from django.http import Http404
from rest_framework import status
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.authentication import SessionAuthentication

from apps.accounts.models import AccountProfile
from apps.students.filters import StudentPagination, filter_students, student_statistics
from apps.students.models import (
    CourseEnrollment,
    PreviousEducation,
    Student,
    StudentAddress,
    StudentGuardian,
)
from apps.students.permissions import IsDirectoryAdministrator, IsStudentOwnerOrAdministrator
from apps.students.serializers import (
    CourseEnrollmentCreateSerializer,
    CourseEnrollmentReadSerializer,
    CourseEnrollmentUpdateSerializer,
    GuardianLinkCreateSerializer,
    GuardianLinkReadSerializer,
    GuardianLinkUpdateSerializer,
    PreviousEducationSerializer,
    StudentAddressSerializer,
    StudentDetailSerializer,
    StudentSelfContactSerializer,
    StudentWriteSerializer,
)
from apps.students.services import (
    create_course_enrollment,
    create_guardian_link,
    create_student,
    deactivate_student,
    student_queryset,
    update_guardian_link,
    update_student,
    withdraw_course_enrollment,
)


class StudentAPIView(APIView):
    authentication_classes = (SessionAuthentication,)
    permission_classes = (IsAuthenticated,)

    def handle_exception(self, exc):
        response = super().handle_exception(exc)
        if response is None:
            return None

        def messages(value, prefix=""):
            if isinstance(value, dict):
                parts = []
                for field, detail in value.items():
                    label = "" if field in ("detail", "non_field_errors") else f"{field}: "
                    parts.extend(messages(detail, prefix + label))
                return parts
            if isinstance(value, (list, tuple)):
                return [message for item in value for message in messages(item, prefix)]
            return [prefix + str(value)]

        response.data = {"error": "; ".join(messages(response.data)) or "The request could not be completed."}
        return response

    @staticmethod
    def active_profile(request):
        profile = getattr(request.user, "erp_profile", None)
        if not profile or not profile.is_active:
            raise PermissionDenied("This account cannot perform that action.")
        return profile

    def get_student(self, student_id):
        try:
            student = student_queryset().get(pk=student_id)
        except (Student.DoesNotExist, ValueError, TypeError):
            raise Http404("Student not found.")
        self.check_object_permissions(self.request, student)
        return student


class StudentListCreateView(StudentAPIView):
    permission_classes = (IsDirectoryAdministrator,)

    def get(self, request):
        queryset = filter_students(request.query_params)
        paginator = StudentPagination()
        page = paginator.paginate_queryset(queryset, request, view=self)
        return paginator.get_paginated_response(StudentDetailSerializer(page, many=True).data)

    def post(self, request):
        serializer = StudentWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        student = create_student(serializer)
        return Response(StudentDetailSerializer(student_queryset().get(pk=student.pk)).data,
                        status=status.HTTP_201_CREATED)


class StudentStatisticsView(StudentAPIView):
    permission_classes = (IsDirectoryAdministrator,)

    def get(self, request):
        return Response(student_statistics())


class StudentDetailView(StudentAPIView):
    permission_classes = (IsStudentOwnerOrAdministrator,)

    def get(self, request, student_id):
        student = self.get_student(student_id)
        return Response(StudentDetailSerializer(student).data)

    def put(self, request, student_id):
        return self._update(request, student_id, partial=False)

    def patch(self, request, student_id):
        return self._update(request, student_id, partial=True)

    def _update(self, request, student_id, partial):
        student = self.get_student(student_id)
        profile = self.active_profile(request)
        if profile.role == AccountProfile.Role.STUDENT:
            if not set(request.data).issubset({"phone", "email"}):
                raise PermissionDenied("Students may update only their own phone and email.")
            serializer_class = StudentSelfContactSerializer
        else:
            serializer_class = StudentWriteSerializer
        serializer = serializer_class(student, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        updated = update_student(serializer)
        return Response(StudentDetailSerializer(student_queryset().get(pk=updated.pk)).data)

    def delete(self, request, student_id):
        student = self.get_student(student_id)
        if self.active_profile(request).role != AccountProfile.Role.SUPER_ADMIN:
            raise PermissionDenied("This account cannot perform that action.")
        return Response(StudentDetailSerializer(deactivate_student(student)).data)


class StudentGuardianListCreateView(StudentAPIView):
    permission_classes = (IsStudentOwnerOrAdministrator,)

    def get(self, request, student_id):
        student = self.get_student(student_id)
        rows = student.guardian_links.select_related("guardian").order_by("-is_primary", "guardian__full_name")
        return Response(GuardianLinkReadSerializer(rows, many=True).data)

    def post(self, request, student_id):
        student = self.get_student(student_id)
        serializer = GuardianLinkCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        link = create_guardian_link(student, serializer.validated_data)
        return Response(GuardianLinkReadSerializer(link).data, status=status.HTTP_201_CREATED)


class StudentGuardianDetailView(StudentAPIView):
    permission_classes = (IsStudentOwnerOrAdministrator,)

    def get_link(self, student, link_id):
        try:
            return student.guardian_links.select_related("guardian").get(pk=link_id)
        except (StudentGuardian.DoesNotExist, ValueError, TypeError):
            raise Http404("Guardian association not found.")

    def patch(self, request, student_id, link_id):
        student = self.get_student(student_id)
        link = self.get_link(student, link_id)
        serializer = GuardianLinkUpdateSerializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        link = update_guardian_link(link, serializer.validated_data)
        return Response(GuardianLinkReadSerializer(link).data)

    def delete(self, request, student_id, link_id):
        student = self.get_student(student_id)
        link = self.get_link(student, link_id)
        link.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class StudentAddressView(StudentAPIView):
    permission_classes = (IsStudentOwnerOrAdministrator,)

    def get(self, request, student_id):
        student = self.get_student(student_id)
        row = StudentAddress.objects.filter(student=student).first()
        return Response(StudentAddressSerializer(row).data if row else None)

    def put(self, request, student_id):
        return self._save(request, student_id, partial=False)

    def patch(self, request, student_id):
        return self._save(request, student_id, partial=True)

    def _save(self, request, student_id, partial):
        student = self.get_student(student_id)
        row = StudentAddress.objects.filter(student=student).first()
        serializer = StudentAddressSerializer(row, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        saved = serializer.save(student=student)
        return Response(StudentAddressSerializer(saved).data,
                        status=status.HTTP_200_OK if row else status.HTTP_201_CREATED)

    def delete(self, request, student_id):
        student = self.get_student(student_id)
        StudentAddress.objects.filter(student=student).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class StudentPreviousEducationView(StudentAPIView):
    permission_classes = (IsStudentOwnerOrAdministrator,)

    def get(self, request, student_id):
        student = self.get_student(student_id)
        row = PreviousEducation.objects.filter(student=student).first()
        return Response(PreviousEducationSerializer(row).data if row else None)

    def put(self, request, student_id):
        return self._save(request, student_id, partial=False)

    def patch(self, request, student_id):
        return self._save(request, student_id, partial=True)

    def _save(self, request, student_id, partial):
        student = self.get_student(student_id)
        row = PreviousEducation.objects.filter(student=student).first()
        serializer = PreviousEducationSerializer(row, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        saved = serializer.save(student=student)
        return Response(PreviousEducationSerializer(saved).data,
                        status=status.HTTP_200_OK if row else status.HTTP_201_CREATED)

    def delete(self, request, student_id):
        student = self.get_student(student_id)
        PreviousEducation.objects.filter(student=student).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class StudentEnrollmentListCreateView(StudentAPIView):
    permission_classes = (IsStudentOwnerOrAdministrator,)

    def get(self, request, student_id):
        student = self.get_student(student_id)
        rows = student.course_enrollments.select_related("section__course", "section__term__academic_year")
        return Response(CourseEnrollmentReadSerializer(rows, many=True).data)

    def post(self, request, student_id):
        if self.active_profile(request).role != AccountProfile.Role.SUPER_ADMIN:
            raise PermissionDenied("This account cannot perform that action.")
        student = Student.objects.filter(pk=student_id).first()
        if not student:
            raise Http404("Student not found.")
        serializer = CourseEnrollmentCreateSerializer(data=request.data, context={"student": student})
        serializer.is_valid(raise_exception=True)
        enrollment = create_course_enrollment(student, serializer)
        return Response(CourseEnrollmentReadSerializer(enrollment).data, status=status.HTTP_201_CREATED)


class StudentEnrollmentDetailView(StudentAPIView):
    permission_classes = (IsStudentOwnerOrAdministrator,)

    def get_enrollment(self, student_id, enrollment_id):
        try:
            return CourseEnrollment.objects.select_related("section__course", "section__term__academic_year").get(
                student_id=student_id, pk=enrollment_id)
        except (CourseEnrollment.DoesNotExist, ValueError, TypeError):
            raise Http404("Course enrollment not found.")

    def put(self, request, student_id, enrollment_id):
        return self._update(request, student_id, enrollment_id, partial=False)

    def patch(self, request, student_id, enrollment_id):
        return self._update(request, student_id, enrollment_id, partial=True)

    def _update(self, request, student_id, enrollment_id, partial):
        if self.active_profile(request).role != AccountProfile.Role.SUPER_ADMIN:
            raise PermissionDenied("This account cannot perform that action.")
        enrollment = self.get_enrollment(student_id, enrollment_id)
        serializer = CourseEnrollmentUpdateSerializer(enrollment, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        return Response(CourseEnrollmentReadSerializer(serializer.save()).data)

    def delete(self, request, student_id, enrollment_id):
        if self.active_profile(request).role != "super_admin":
            raise PermissionDenied("This account cannot perform that action.")
        enrollment = self.get_enrollment(student_id, enrollment_id)
        return Response(CourseEnrollmentReadSerializer(withdraw_course_enrollment(enrollment)).data)
