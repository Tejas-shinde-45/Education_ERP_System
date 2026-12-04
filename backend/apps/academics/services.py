from django.db import transaction
from django.db.models.deletion import ProtectedError
from rest_framework.exceptions import APIException

from apps.academics.models import Department


class AcademicConflict(APIException):
    status_code = 409
    default_detail = "This academic record is referenced by another ERP record and cannot be deleted."
    default_code = "protected_academic_record"


def delete_or_deactivate(instance):
    """Use an existing active flag when present; otherwise honor protected FKs."""
    if hasattr(instance, "is_active"):
        if instance.is_active:
            if isinstance(instance, Department) and (
                instance.programs.filter(is_active=True).exists()
                or instance.courses.filter(is_active=True).exists()
            ):
                raise AcademicConflict("Deactivate active programs and courses before deactivating this department.")
            instance.is_active = False
            instance.save(update_fields=("is_active", "updated_at"))
        return
    try:
        with transaction.atomic():
            instance.delete()
    except ProtectedError as exc:
        raise AcademicConflict() from exc
