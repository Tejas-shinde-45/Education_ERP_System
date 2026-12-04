from rest_framework.permissions import BasePermission, SAFE_METHODS


def profile_for(user):
    if not user or not user.is_authenticated:
        return None
    try:
        profile = user.erp_profile
    except Exception:
        return None
    return profile if profile.is_active else None


def is_admin(profile):
    return bool(profile and profile.role == "super_admin")


def faculty_sections(profile):
    if not profile or profile.role != "faculty":
        return None
    return profile.faculty.teaching_assignments.values_list("section_id", flat=True)


def can_access_section(profile, section_id):
    if is_admin(profile):
        return True
    sections = faculty_sections(profile)
    if sections is not None:
        return sections.filter(section_id=section_id).exists()
    if profile and profile.role == "student":
        return profile.student.course_enrollments.filter(section_id=section_id, status="active").exists()
    return False


class AttendancePermission(BasePermission):
    def has_permission(self, request, view):
        profile = profile_for(request.user)
        return bool(profile and (profile.role in {"super_admin", "faculty", "student"}))

