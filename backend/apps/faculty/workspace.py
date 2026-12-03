from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils.dateparse import parse_date

from apps.faculty.models import FacultyContribution, FacultyPortfolio, FacultyProfile
from apps.students.models import WorkspaceStudentProfile
from education_erp.api import check, endpoint, key, permit
from education_erp.documents import store_document


CONTACT_FIELDS = ("Personal email", "Phone", "Specialization", "ORCID", "Biography")
IMAGES = {"jpg", "jpeg", "png"}


@endpoint("GET")
def profile_avatar(request, profile, body):
    if profile.role == "student":
        sections = WorkspaceStudentProfile.objects.filter(account=profile).values_list("sections", flat=True).first() or {}
        return {"photo": sections.get("identity", {}).get("photo")}
    photo = FacultyPortfolio.objects.filter(account=profile).values_list("photo_id", flat=True).first()
    return {"photo": str(photo) if photo else None}


@endpoint("GET", "POST")
@transaction.atomic
def faculty_portfolio(request, profile, body):
    permit(profile.role == "faculty")
    portfolios = FacultyPortfolio.objects.filter(account=profile)
    if request.method == "GET":
        portfolio = portfolios.first()
        employment = FacultyProfile.objects.filter(account=profile).first()
        return {
            "identity": {
                "Full name": profile.display_name,
                "Department": profile.workspace_department or (employment.department.name if employment else ""),
                "Employee number": employment.employee_number if employment else profile.user.username,
                "Designation": employment.designation if employment else "",
                "Institutional email": profile.user.email,
                **(portfolio.contact if portfolio else {}),
            },
            "photo": str(portfolio.photo_id) if portfolio and portfolio.photo_id else None,
            "entries": [
                {"id": str(row.pk), "category": row.category, "title": row.title,
                 "date": row.date.isoformat(), "details": row.details,
                 "file": str(row.document_id) if row.document_id else None,
                 "fileName": row.document.name if row.document_id else ""}
                for row in FacultyContribution.objects.filter(portfolio=portfolio).select_related("document")
            ] if portfolio else [],
        }

    portfolio, _ = portfolios.select_for_update().get_or_create(account=profile)
    if body.get("action") == "identity":
        values = body.get("values")
        check(isinstance(values, dict), "Enter profile details.")
        portfolio.contact = {name: key(values.get(name))[:1000] for name in CONTACT_FIELDS}
        old_photo = portfolio.photo
        if body.get("file"):
            portfolio.photo = store_document(profile, body["file"], IMAGES)
        portfolio.save()
        if old_photo and old_photo.pk != portfolio.photo_id:
            old_photo.delete()
        return {"ok": True}

    entries = FacultyContribution.objects.filter(portfolio=portfolio)
    row = FacultyContribution(portfolio=portfolio)
    if body.get("id"):
        try:
            row = entries.filter(pk=body["id"]).first()
        except (ValidationError, ValueError):
            row = None
        check(row is not None, "Evidence unavailable.", 404)
    old_document = row.document
    if body.get("action") == "delete":
        check(body.get("id"), "Choose an evidence record.")
        row.delete()
        if old_document:
            old_document.delete()
        return {"ok": True}

    check(body.get("action") == "evidence", "Unknown profile action.")
    category, title = key(body.get("category")), key(body.get("title"))
    check(category in FacultyContribution.Category.values, "Choose an evidence category.")
    check(0 < len(title) <= 200, "Enter a title up to 200 characters.")
    try:
        date = parse_date(key(body.get("date")))
    except ValueError:
        date = None
    check(date is not None, "Enter a valid date.")
    details = body.get("details", {})
    check(isinstance(details, dict) and len(details) <= 12 and
          all(len(name) <= 80 and isinstance(value, str) and len(value) <= 1000
              for name, value in details.items()), "Enter valid evidence details.")
    row.category, row.title, row.date, row.details = category, title, date, details
    if body.get("file"):
        row.document = store_document(profile, body["file"], {"pdf"})
    row.save()
    if old_document and old_document.pk != row.document_id:
        old_document.delete()
    return {"id": str(row.pk)}
