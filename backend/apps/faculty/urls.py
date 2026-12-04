from rest_framework.routers import DefaultRouter

from apps.faculty.views import FacultyProfileViewSet, TeachingAssignmentViewSet

router = DefaultRouter()
router.register("teaching-assignments", TeachingAssignmentViewSet, basename="faculty-teaching-assignment")
router.register("", FacultyProfileViewSet, basename="faculty-profile")

urlpatterns = router.urls
