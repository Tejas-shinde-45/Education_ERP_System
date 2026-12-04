from rest_framework.permissions import BasePermission

from apps.accounts.models import AccountProfile


class HasActiveAccountProfile(BasePermission):
    message = "This account cannot perform that action."

    def has_permission(self, request, view):
        profile = getattr(request.user, "erp_profile", None)
        return bool(request.user.is_authenticated and request.user.is_active and profile and profile.is_active)


class StudentAPIViewPermission(BasePermission):
    """Require an authenticated Django user with an active ERP profile."""

    message = "Authentication with an active ERP account is required."

    def has_permission(self, request, view):
        return bool(HasActiveAccountProfile().has_permission(request, view))


class IsDirectoryAdministrator(StudentAPIViewPermission):
    message = "This account cannot perform that action."

    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False
        return request.user.erp_profile.role == AccountProfile.Role.SUPER_ADMIN


class IsStudentOwnerOrAdministrator(StudentAPIViewPermission):
    message = "This account cannot access that student record."

    def has_object_permission(self, request, view, obj):
        profile = request.user.erp_profile
        return profile.role == AccountProfile.Role.SUPER_ADMIN or (
            profile.role == AccountProfile.Role.STUDENT and obj.account_id == profile.pk
        )
