from django.urls import path

from apps.students.views import (
    StudentAddressView,
    StudentDetailView,
    StudentEnrollmentDetailView,
    StudentEnrollmentListCreateView,
    StudentGuardianDetailView,
    StudentGuardianListCreateView,
    StudentListCreateView,
    StudentPreviousEducationView,
    StudentStatisticsView,
)

app_name = "students"

urlpatterns = [
    path("", StudentListCreateView.as_view(), name="student-list"),
    path("stats/", StudentStatisticsView.as_view(), name="student-stats"),
    path("<uuid:student_id>/", StudentDetailView.as_view(), name="student-detail"),
    path("<uuid:student_id>/guardians/", StudentGuardianListCreateView.as_view(), name="student-guardians"),
    path("<uuid:student_id>/guardians/<uuid:link_id>/", StudentGuardianDetailView.as_view(), name="student-guardian-detail"),
    path("<uuid:student_id>/address/", StudentAddressView.as_view(), name="student-address"),
    path("<uuid:student_id>/previous-education/", StudentPreviousEducationView.as_view(), name="student-previous-education"),
    path("<uuid:student_id>/enrollments/", StudentEnrollmentListCreateView.as_view(), name="student-enrollments"),
    path("<uuid:student_id>/enrollments/<uuid:enrollment_id>/", StudentEnrollmentDetailView.as_view(), name="student-enrollment-detail"),
]
