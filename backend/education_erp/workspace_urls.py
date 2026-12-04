from django.urls import path, re_path

from apps.accounts.workspace import session
from apps.academics import workspace as academics
from apps.activities import workspace as activities
from apps.clubs.workspace import clubs
from apps.faculty import workspace as faculty
from apps.quality.completions import completions, export_completions
from apps.quality.workspace import workspace
from apps.students import workspace as students

urlpatterns = [
    path("session", session),
    path("state", workspace),
    path("completions", completions),
    path("completions/export", export_completions),
    path("bootstrap", activities.activity_feed),
    path("notices", students.notices),
    path("receipt", students.receipt),
    path("notifications", students.notifications),
    path("cohort-summary", students.cohort_summary),
    path("profile-change-requests", students.profile_change_queue),
    path("profile-avatar", faculty.profile_avatar),
    path("faculty-portfolio", faculty.faculty_portfolio),
    path("profile-request-notifications", students.profile_request_notifications),
    path("emergency/<str:username>", students.emergency),
    path("profile/<str:username>", students.student_profile),
    path("profile/<str:username>/<str:section>", students.student_profile),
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
