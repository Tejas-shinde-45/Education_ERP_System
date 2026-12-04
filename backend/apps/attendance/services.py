from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.attendance.models import AttendanceImportBatch, AttendanceImportRecord, AttendanceRecord
from apps.students.models import CourseEnrollment


@transaction.atomic
def mark_attendance(session, items, actor):
    enrollment_ids = [item["enrollment_id"] for item in items]
    enrollments = {
        row.pk: row for row in CourseEnrollment.objects.select_for_update()
        .filter(pk__in=enrollment_ids, section_id=session.section_id, status="active")
        .select_related("student")
    }
    missing = [str(pk) for pk in enrollment_ids if pk not in enrollments]
    if missing:
        raise ValidationError({"enrollment_id": "Unknown, inactive, or not enrolled in this section: " + ", ".join(missing)})
    processed = []
    for item in items:
        record, created = AttendanceRecord.objects.update_or_create(
            session=session, enrollment=enrollments[item["enrollment_id"]],
            defaults={"status": item["status"]},
        )
        processed.append((record, created))
    if actor and session.recorded_by_id != actor.pk:
        session.recorded_by = actor
        session.save(update_fields=("recorded_by", "updated_at"))
    return processed


@transaction.atomic
def create_import_batch(validated_data, actor):
    from apps.academics.models import Term
    from apps.attendance.models import AttendanceImportBatch

    records = validated_data.pop("records")
    term = Term.objects.get(pk=validated_data.pop("term_id"))
    ids = [item["enrollment_id"] for item in records]
    enrollments = {row.pk: row for row in CourseEnrollment.objects.select_for_update()
                   .filter(pk__in=ids).select_related("section")}
    invalid = [str(pk) for pk in ids if pk not in enrollments or enrollments[pk].section.term_id != term.pk]
    if invalid:
        raise ValidationError({"enrollment_id": "Unknown or not enrolled in this term: " + ", ".join(invalid)})
    batch = AttendanceImportBatch.objects.create(term=term, imported_by=actor, **validated_data)
    AttendanceImportRecord.objects.bulk_create([
        AttendanceImportRecord(batch=batch, enrollment=enrollments[row.pop("enrollment_id")], **row)
        for row in records
    ])
    return batch


@transaction.atomic
def apply_import_batch(batch):
    if batch.status != AttendanceImportBatch.Status.REVIEWED:
        raise ValidationError({"status": "Only reviewed import batches can be applied."})
    batch.status = AttendanceImportBatch.Status.APPLIED
    batch.imported_at = timezone.now()
    batch.save(update_fields=("status", "imported_at", "updated_at"))
    return batch
