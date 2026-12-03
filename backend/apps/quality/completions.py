import csv
from uuid import UUID

from django.db import transaction
from django.db.models import Count, Q
from django.http import StreamingHttpResponse
from django.utils.dateparse import parse_date
from django.views.decorators.cache import never_cache

from apps.accounts.workspace import write_audit
from education_erp.api import check, endpoint, permit

from .models import CompletionItem

KINDS = {"gap": "Gap", "improvement": "Improvement", "idea": "Idea"}
STATUSES = {
    "proposed": "Proposed", "planned": "Planned", "in_progress": "In progress", "blocked": "Blocked",
    "review": "Ready to verify", "done": "Verified", "deferred": "Deferred",
}
PRIORITIES = {"high": "High", "medium": "Medium", "low": "Low"}
ENVIRONMENTS = {"local": "Local", "staging": "Staging", "production": "Production"}
PAGE_SIZE = 25
FIELDS = ("module", "submodule", "title", "description", "kind", "status", "priority", "owner", "milestone",
          "target_date", "checklist", "dependency", "environment", "verification", "revision")


def payload(item):
    return {**{field: getattr(item, field) for field in FIELDS}, "id": str(item.pk), "updated_at": item.updated_at,
            "updated_by": item.updated_by.display_name if item.updated_by else ""}


def text(body, name, limit, required=False):
    value = body.get(name, "")
    check(isinstance(value, str), f"Enter a valid {name.replace('_', ' ')}.")
    value = value.strip()
    check(len(value) <= limit and (value or not required), f"Check the {name.replace('_', ' ')} (up to {limit} characters).")
    return value


def validated(body):
    values = {name: text(body, name, limit, name in {"module", "title", "description", "kind", "status", "priority"})
              for name, limit in (
                  ("module", 100), ("submodule", 160), ("title", 160), ("description", 4000), ("kind", 16),
                  ("status", 20), ("priority", 12), ("owner", 120), ("milestone", 100), ("dependency", 500),
                  ("environment", 16), ("verification", 2000),
              )}
    for name, choices in (("kind", KINDS), ("status", STATUSES), ("priority", PRIORITIES),
                          ("environment", {"": "", **ENVIRONMENTS})):
        check(values[name] in choices, f"Choose a valid {name}.")
    raw_date = text(body, "target_date", 10)
    try:
        target_date = parse_date(raw_date) if raw_date else None
    except ValueError:
        target_date = None
    check(not raw_date or target_date, "Enter a valid target date.")
    checklist = body.get("checklist", [])
    check(isinstance(checklist, list) and len(checklist) <= 30, "Use at most 30 checklist steps.")
    steps = []
    for item in checklist:
        check(isinstance(item, dict) and type(item.get("done")) is bool, "Check each acceptance step.")
        steps.append({"text": text(item, "text", 300, required=True), "done": item["done"]})
    if values["status"] == "blocked":
        check(values["dependency"], "Record the blocker or dependency.")
    if values["status"] == "done":
        check(steps and all(step["done"] for step in steps) and values["environment"] and values["verification"],
              "Complete the checklist and record the verification environment and result before marking this item verified.")
    return {**values, "checklist": steps, "target_date": target_date}


def filtered(query):
    items = CompletionItem.objects.select_related("updated_by").order_by("-updated_at", "pk")
    for name in ("module", "kind", "status", "priority", "environment"):
        if value := query.get(name, "").strip()[:100]:
            items = items.filter(**{name: value})
    if search := query.get("q", "").strip()[:160]:
        items = items.filter(Q(title__icontains=search) | Q(description__icontains=search) | Q(submodule__icontains=search)
                             | Q(owner__icontains=search) | Q(milestone__icontains=search))
    return items


def module_counts():
    return list(CompletionItem.objects.values("module").annotate(
        remaining=Count("pk", filter=Q(status__in=("planned", "in_progress", "blocked", "review"))),
        verified=Count("pk", filter=Q(status="done")),
        blocked=Count("pk", filter=Q(status="blocked")),
        ideas=Count("pk", filter=Q(status="proposed", kind="idea")),
        proposed=Count("pk", filter=Q(status="proposed") & ~Q(kind="idea")),
    ).order_by("module"))


@never_cache
@endpoint("GET", "POST")
def completions(request, profile, body):
    permit(profile.role in {"super_admin", "system_admin"})
    if request.method == "GET":
        items = filtered(request.GET)
        total = items.count()
        try:
            page = int(request.GET.get("page", 1))
        except ValueError:
            page = 1
        last_page = max(1, (total + PAGE_SIZE - 1) // PAGE_SIZE)
        page = max(1, min(page, last_page))
        start = (page - 1) * PAGE_SIZE
        return {"items": [payload(item) for item in items[start:start + PAGE_SIZE]], "total": total,
                "pages": last_page, "page": page, "modules": module_counts()}

    values = validated(body)
    with transaction.atomic():
        item_id = body.get("id")
        if item_id:
            try:
                item_id = UUID(item_id)
            except (ValueError, AttributeError, TypeError):
                check(False, "Work item not found.", 404)
            item = CompletionItem.objects.select_for_update().filter(pk=item_id).first()
            check(item, "Work item not found.", 404)
            check(type(body.get("revision")) is int and body["revision"] == item.revision,
                  "Another administrator updated this item. Close the form and refresh before saving.", 409)
            before = {"status": item.status, "module": item.module}
            item.revision += 1
        else:
            item, before = CompletionItem(), None
        for field, value in values.items():
            setattr(item, field, value)
        item.updated_by = profile
        item.save()
        write_audit(profile, "Updated" if before else "Created", "Module completions", str(item.pk), before,
                    {"status": item.status, "module": item.module})
        return payload(item)


@never_cache
@endpoint("GET")
def export_completions(request, profile, body):
    permit(profile.role in {"super_admin", "system_admin"})
    return StreamingHttpResponse(
        csv_rows(filtered(request.GET)), content_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="erp-completions.csv"'},
    )


class CsvBuffer:
    def write(self, value):
        return value


def csv_rows(items):
    yield "\ufeff"
    writer = csv.writer(CsvBuffer())
    yield writer.writerow(("Module", "Submodule", "Work item", "Requirement", "Type", "Status", "Priority", "Owner",
                           "Milestone", "Target date", "Checklist", "Dependency", "Verified in", "Verification result",
                           "Updated by", "Updated at", "ID"))
    for item in items.iterator(chunk_size=500):
        steps = "\n".join(("[x] " if step["done"] else "[ ] ") + step["text"] for step in item.checklist)
        row = (item.module, item.submodule, item.title, item.description, KINDS[item.kind], STATUSES[item.status],
               PRIORITIES[item.priority], item.owner, item.milestone, item.target_date, steps, item.dependency,
               ENVIRONMENTS.get(item.environment), item.verification, item.updated_by.display_name if item.updated_by else "",
               item.updated_at.isoformat(), item.pk)
        yield writer.writerow("'" + value if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@"))
                              else value for value in row)
