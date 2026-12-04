from django.urls import path, re_path

from apps.accounts.workspace import session
from apps.academics import workspace as academics
from apps.activities import workspace as activities
from apps.clubs.workspace import clubs
from apps.quality.workspace import workspace
from apps.students import workspace as students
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

urlpatterns = [
    path("session", session),
    path("state", workspace),
    path("bootstrap", activities.activity_feed),
    path("notices", students.notices),
    path("receipt", students.receipt),
    path("notifications", students.notifications),
    path("cohort-summary", students.cohort_summary),
    path("emergency/<str:username>", students.emergency),
    path("profile/<str:username>", students.student_profile),
    path("profile/<str:username>/<str:section>", students.student_profile),
    path("students", StudentListCreateView.as_view()),
    path("students/stats", StudentStatisticsView.as_view()),
    path("students/<uuid:student_id>", StudentDetailView.as_view()),
    path("students/<uuid:student_id>/guardians", StudentGuardianListCreateView.as_view()),
    path("students/<uuid:student_id>/guardians/<uuid:link_id>", StudentGuardianDetailView.as_view()),
    path("students/<uuid:student_id>/address", StudentAddressView.as_view()),
    path("students/<uuid:student_id>/previous-education", StudentPreviousEducationView.as_view()),
    path("students/<uuid:student_id>/enrollments", StudentEnrollmentListCreateView.as_view()),
    path("students/<uuid:student_id>/enrollments/<uuid:enrollment_id>", StudentEnrollmentDetailView.as_view()),
    path("file/<uuid:document_id>", students.file),
    path("audit", activities.audit_log),
    path("activity-photos", activities.upload_photo),
    path("activity-photos/<uuid:document_id>", activities.activity_photo),
    path("events/<str:event_id>", activities.event),
    path("events/<str:event_id>/<str:action>", activities.event),
    path("academics/subjects", academics.subjects),
    path("academics/subjects/<str:course_id>/materials", academics.materials),
    path("academics/materials/<uuid:material_id>/<str:action>", academics.material),
    re_path(r"^clubs/(?P<resource>[^/]+)(?:/(?P<key_id>[^/]+))?(?:/(?P<action>[^/]+))?(?:/(?P<record>[^/]+))?$", clubs),
]
