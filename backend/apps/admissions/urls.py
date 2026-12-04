from rest_framework.routers import DefaultRouter

from apps.admissions.views import (
    ApplicationDecisionViewSet,
    ApplicationViewSet,
    EnrollmentDraftViewSet,
)

router = DefaultRouter()
router.register("applications", ApplicationViewSet, basename="admissions-application")
router.register("decisions", ApplicationDecisionViewSet, basename="admissions-decision")
router.register("enrollment-drafts", EnrollmentDraftViewSet, basename="admissions-enrollment-draft")

urlpatterns = router.urls
