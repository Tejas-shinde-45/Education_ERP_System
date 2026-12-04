from django.core.exceptions import ObjectDoesNotExist
from rest_framework.permissions import BasePermission


class AdmissionsAdminPermission(BasePermission):
    """Admissions records are restricted to active ERP administrators."""

    message = "An active Super Admin profile is required to manage admissions."

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated or not user.is_active:
            return False
        try:
            profile = user.erp_profile
        except ObjectDoesNotExist:
            return False
        return profile.is_active and profile.role == "super_admin"
