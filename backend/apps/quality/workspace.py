from django.db import transaction

from apps.accounts.models import AccountProfile, AuditEvent
from apps.accounts.workspace import save_account, write_audit
from apps.quality.models import WorkspaceState
from apps.timetable.models import PlannerBook
from apps.timetable.workspace import save_plan
from education_erp.api import actor_data, check, endpoint, has, is_admin, permit


def collection(name):
    return WorkspaceState.objects.filter(pk=name).values_list("records", flat=True).first() or []


def parent_teacher_students(profile):
    if profile.role != "faculty" or not has(profile, "parent_teacher"):
        return set()
    return {row["studentId"] for row in collection("campus/mentors")
            if row.get("active") and row.get("facultyId") == profile.user.username}


def validate_parent_teacher_assignments(previous, incoming):
    previous_by_id = {record["id"]: record for record in previous}
    additions = [record for record in incoming if record.get("active") and
                 record.get("assignmentType") == "Parent-Teacher" and record != previous_by_id.get(record["id"])]
    if not additions:
        return
    identifiers = {record.get(field) for record in additions for field in ("facultyId", "studentId")
                   if isinstance(record.get(field), str)}
    active = AccountProfile.objects.filter(user__username__in=identifiers, is_active=True, user__is_active=True)
    faculty = set(active.filter(role="faculty", permission_addons__addon="parent_teacher").values_list("user__username", flat=True))
    students = set(active.filter(role="student").values_list("user__username", flat=True))
    check(all(isinstance(row.get("facultyId"), str) and row["facultyId"] in faculty and
              isinstance(row.get("studentId"), str) and row["studentId"] in students for row in additions),
          "Choose an active Parent-Teacher and active students.")


def subjects_for(profile):
    courses = collection("campus/courses")
    username = profile.user.username
    if is_admin(profile):
        return courses
    if profile.role == "student":
        return [c for c in courses if username in c.get("studentIds", [])]
    hod = has(profile, "hod")
    return [c for c in courses if c.get("facultyId") == username or hod and c.get("department") == profile.workspace_department]


def visible_rows(profile, name, rows):
    if is_admin(profile):
        return rows
    own = profile.user.username
    courses = subjects_for(profile)
    allowed_courses = {c["id"] for c in courses}
    students = {s for c in courses for s in c.get("studentIds", [])}
    if name == "campus/courses":
        return [{**course, "studentIds":[own]} for course in courses] if profile.role=="student" else courses
    if name in ("campus/attendance", "campus/assessments"):
        field = "entries" if name.endswith("attendance") else "marks"
        return [{**r, field: {own: r[field][own]}} if profile.role == "student" else r
                for r in rows if r.get("courseId") in allowed_courses and (profile.role != "student" or own in r.get(field, {}))]
    if name in ("campus/attendanceImports", "campus/semesterResults", "campus/support", "campus/mentors"):
        scoped_students = students
        if name in ("campus/support", "campus/mentors"):
            scoped_students = students | parent_teacher_students(profile)
        return [r for r in rows if r.get("studentId") == own or profile.role == "faculty" and r.get("studentId") in scoped_students]
    if name == "operations/schedule":
        return rows if profile.role == "faculty" else [r for r in rows if r.get("department") == profile.workspace_department]
    if name in ("register/activities-approvals", "operations/timetables"):
        return [r for r in rows if r.get("department") == profile.workspace_department]
    if name == "evidence" and profile.role == "faculty" and has(profile,"hod"):
        return [r for r in rows if r.get("department") == profile.workspace_department]
    if name.startswith("register/"):
        return [r for r in rows if r.get("owner") == profile.display_name]
    return []


def snapshot(profile):
    from apps.activities.workspace import event_rows
    data = {"version": 4, "campus": {}, "operations": {}, "registers": {}, "evidence": []}
    for row in WorkspaceState.objects.exclude(pk__in=("meta", "demo-fixtures")):
        if row.collection == "evidence":
            data["evidence"] = visible_rows(profile, row.collection, row.records)
            continue
        group, key = row.collection.split("/", 1)
        destination = "registers" if group == "register" else group
        data[destination][key] = visible_rows(profile, row.collection, row.records)
    people = {row["id"]: row for row in collection("campus/accounts")}
    data["campus"]["accounts"] = [
        {**(people.get(p.user.username, {}) if is_admin(profile) or p.pk == profile.pk else {}), **actor_data(p)}
        for p in AccountProfile.objects.select_related("user").prefetch_related("permission_addons")
        if profile.role!="student" or p.role=="faculty" or p.pk==profile.pk
    ]
    planner = PlannerBook.objects.filter(name="campus").first()
    if planner:
        data["operations"]["timetables"] = visible_rows(profile, "operations/timetables", planner.boards)
        data["operations"]["schedule"] = visible_rows(profile, "operations/schedule", planner.lessons)
    data["registers"]["activities-approvals"] = event_rows(profile)
    if is_admin(profile):
        data["campus"]["audit"] = [
            {"id": str(row.pk), "date": row.occurred_at.isoformat(),
             "actor": row.actor.display_name if row.actor else "System",
             "actorId": row.actor.user.username if row.actor else "",
             "action": row.action, "area": row.area, "target": row.target,
             "before": row.before, "after": row.after}
            for row in AuditEvent.objects.select_related("actor__user").order_by("-occurred_at")[:500]
        ] + data["campus"].get("audit", [])
    return data


def save_scoped(profile, row, incoming):
    if is_admin(profile):
        return incoming
    permit(profile.role == "faculty" and row.collection in
           {"campus/attendance", "campus/assessments", "campus/attendanceImports", "campus/support"})
    original = visible_rows(profile, row.collection, row.records)
    owned_keys = {record["id"] for record in original}
    unrelated = [record for record in row.records if record["id"] not in owned_keys]
    other_keys = {record["id"] for record in unrelated}
    permit(not any(record["id"] in other_keys for record in incoming))
    permit(len(visible_rows(profile, row.collection, incoming)) == len(incoming))
    return unrelated + incoming


@endpoint("GET", "POST")
@transaction.atomic
def workspace(request, profile, body):
    meta, _ = WorkspaceState.objects.select_for_update().get_or_create(collection="meta")
    if request.method == "GET":
        return {"revision": meta.revision, "data": snapshot(profile)}
    changes = body.get("changes")
    check(isinstance(changes, dict) and len(changes)<=100, "Invalid workspace changes.")
    check(body.get("revision") == meta.revision, "The workspace changed in another session. Reload before saving.", 409)
    plan = {}
    for name, rows in changes.items():
        check(isinstance(rows, list) and len(rows)<25000 and all(isinstance(r,dict) and isinstance(r.get("id"),str) for r in rows), "Invalid workspace records.")
        check(len({r["id"] for r in rows}) == len(rows), "Duplicate record IDs.")
        if name in {"campus/audit", "register/activities-approvals"}:
            continue
        if name.startswith("operations/") and name.split("/", 1)[1] in {"timetables", "schedule"}:
            plan[name.split("/",1)[1]] = rows
            continue
        row = WorkspaceState.objects.filter(collection=name).first()
        check(row is not None and name not in ("meta", "demo-fixtures"), "Unknown workspace collection.", 404)
        if name == "campus/accounts":
            permit(is_admin(profile))
            before = {r["id"]: r for r in row.records}
            for account in rows:
                if account != before.get(account["id"]):
                    save_account(profile, account)
        if name == "campus/mentors":
            permit(is_admin(profile))
            validate_parent_teacher_assignments(row.records, rows)
        row.records = save_scoped(profile, row, rows)
        row.revision += 1
        row.save(update_fields=["records", "revision"])
        write_audit(profile, "Updated", "Workspace", name)
    if plan:
        save_plan(profile, plan)
        write_audit(profile, "Updated", "Timetable", "Planner")
    meta.revision += 1
    meta.save(update_fields=["revision"])
    return {"revision": meta.revision}
