from rest_framework.routers import DefaultRouter

from apps.academics.views import (
    AcademicYearViewSet,
    CohortViewSet,
    CourseSectionViewSet,
    CourseViewSet,
    DepartmentViewSet,
    ProgramViewSet,
    TermViewSet,
)


app_name = "academics"
router = DefaultRouter()
router.register("departments", DepartmentViewSet, basename="department")
router.register("programs", ProgramViewSet, basename="program")
router.register("academic-years", AcademicYearViewSet, basename="academic-year")
router.register("terms", TermViewSet, basename="term")
router.register("cohorts", CohortViewSet, basename="cohort")
router.register("courses", CourseViewSet, basename="course")
router.register("course-sections", CourseSectionViewSet, basename="course-section")

urlpatterns = router.urls
