from rest_framework.permissions import SAFE_METHODS, BasePermission

from apps.accounts.models import AccountProfile


def active_erp_profile(request):
    user = request.user
    profile = getattr(user, "erp_profile", None) if user.is_authenticated else None
    return profile if user.is_active and profile and profile.is_active else None


class FacultyProfilePermission(BasePermission):
    message = "This account cannot access or change that faculty profile."

    def has_permission(self, request, view):
        profile = active_erp_profile(request)
        if not profile:
            return False
        if request.method in SAFE_METHODS:
            return True
        if profile.role == AccountProfile.Role.SUPER_ADMIN:
            return True
        return profile.role == AccountProfile.Role.FACULTY and request.method == "PATCH"

    def has_object_permission(self, request, view, obj):
        profile = active_erp_profile(request)
        if not profile:
            return False
        if profile.role == AccountProfile.Role.SUPER_ADMIN:
            return True
        if request.method in SAFE_METHODS and profile.role == AccountProfile.Role.STUDENT:
            return True
        return profile.role == AccountProfile.Role.FACULTY and obj.account_id == profile.pk


class TeachingAssignmentPermission(BasePermission):
    message = "Only active administrators or faculty accounts may access teaching assignments."

    def has_permission(self, request, view):
        profile = active_erp_profile(request)
        if not profile:
            return False
        if profile.role == AccountProfile.Role.SUPER_ADMIN:
            return True
        return profile.role == AccountProfile.Role.FACULTY and request.method in SAFE_METHODS

    def has_object_permission(self, request, view, obj):
        profile = active_erp_profile(request)
        return bool(profile and (
            profile.role == AccountProfile.Role.SUPER_ADMIN
            or profile.role == AccountProfile.Role.FACULTY and obj.faculty.account_id == profile.pk
        ))


class FacultyAssignmentReadPermission(BasePermission):
    message = "Only administrators or the faculty member can view these assignments."

    def has_permission(self, request, view):
        profile = active_erp_profile(request)
        return bool(profile and request.method in SAFE_METHODS and profile.role in (
            AccountProfile.Role.SUPER_ADMIN, AccountProfile.Role.FACULTY
        ))

    def has_object_permission(self, request, view, obj):
        profile = active_erp_profile(request)
        return bool(profile and (
            profile.role == AccountProfile.Role.SUPER_ADMIN
            or profile.role == AccountProfile.Role.FACULTY and obj.account_id == profile.pk
        ))
