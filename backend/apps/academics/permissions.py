from rest_framework.permissions import BasePermission, SAFE_METHODS

from apps.accounts.models import AccountProfile


class AcademicMasterDataPermission(BasePermission):
    """Active ERP accounts may read academic data; Super Admins may manage it."""

    message = "This account cannot perform that academic action."

    def has_permission(self, request, view):
        user = request.user
        profile = getattr(user, "erp_profile", None)
        if not (user.is_authenticated and user.is_active and profile and profile.is_active):
            return False
        return request.method in SAFE_METHODS or profile.role == AccountProfile.Role.SUPER_ADMIN

    def has_object_permission(self, request, view, obj):
        return request.method in SAFE_METHODS or request.user.erp_profile.role == AccountProfile.Role.SUPER_ADMIN


class AcademicAdministratorPermission(AcademicMasterDataPermission):
    def has_permission(self, request, view):
        return (super().has_permission(request, view)
                and request.user.erp_profile.role == AccountProfile.Role.SUPER_ADMIN)
