from copy import deepcopy
from datetime import date
from uuid import uuid4

from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from apps.accounts.models import AccountProfile
from apps.activities.workspace import participant_events
from apps.quality.workspace import collection, parent_teacher_students as assigned_students, subjects_for
from apps.students.models import ProfileCorrection, ProfileNotification, StudentUpdate, WorkspaceDocument, WorkspaceStudentProfile
from education_erp.api import check, endpoint, has, is_admin, key, permit
from education_erp.documents import respond, store_document

IDENTITY_KEYS = {"Full name","Roll number","PRN","University eligibility number","ABC ID","Institutional email","Personal email",
                 "Mobile number","Program / branch","Department","Admission year","Current year","Semester","Division","Lab sub-batch",
                 "Admission quota","Residential status"}
CONTACT_KEYS = {"Personal email","Mobile number"}
FAMILY_KEYS = {f"{who} {field}" for who in ("Father","Mother","Local guardian") for field in ("name","occupation","mobile","email")} | {
    "Permanent address","Correspondence address","Emergency contact priority"}
HEALTH_KEYS={"Blood group","Height (cm)","Weight (kg)","Known allergies","Chronic conditions","Regular medications","PwD status",
             "Health insurance policy","Emergency medical notes"}
CAREER_KEYS={"GitHub","LinkedIn","Portfolio","LeetCode","Codeforces","Career pathway"}
CREST_IMAGES={"png","jpg","jpeg"}
PROFILE_FIELDS = {"identity": IDENTITY_KEYS, "family": FAMILY_KEYS, "health": HEALTH_KEYS, "career": CAREER_KEYS}
PROFILE_SECTIONS = (*PROFILE_FIELDS, "achievement", "resume")
REQUIRED_IDENTITY = ("Full name", "Roll number", "PRN", "Program / branch", "Department",
                     "Current year", "Division", "Personal email", "Mobile number")
GUARDIANS = ("Father", "Mother", "Local guardian")
OPEN_REQUESTS = {"Pending", "Needs information"}
FILE_FIELDS = {"identity": "Profile photo", "achievement": "Achievement record", "resume": "Resume version"}


def locked_sections(data):
    stored = {"achievement": "achievements", "resume": "resumes"}
    return [section for section in PROFILE_SECTIONS
            if section in data.get("initialEntries", []) or bool(data.get(stored.get(section, section)))]


def completion(identity_values, family):
    contact = family.get("Emergency contact priority")
    required = [("identity", name, bool(key(identity_values.get(name)))) for name in REQUIRED_IDENTITY]
    required.extend(("family", name, filled) for name, filled in (
        ("Permanent address", bool(key(family.get("Permanent address")))),
        ("Emergency contact priority", contact in GUARDIANS),
        ("Emergency contact name", contact in GUARDIANS and bool(key(family.get(contact + " name")))),
        ("Emergency contact mobile", contact in GUARDIANS and bool(key(family.get(contact + " mobile")))),
    ))
    missing = [{"section": section, "label": name} for section, name, filled in required if not filled]
    return {"total": len(required), "completed": len(required) - len(missing), "missing": missing}


def learner(username):
    return AccountProfile.objects.filter(user__username=username,role="student",is_active=True).first()


def base(person, old=None):
    if old is None:
        old = next((r for r in collection("campus/accounts") if r["id"]==person.user.username),{})
    group = old.get("cohort","").split(" · ")
    year=old.get("year") or group[0]
    return {
        "Full name":person.display_name,"Department":person.workspace_department,"Roll number":old.get("rollNumber"),
        "PRN":old.get("prn"),"Program / branch":old.get("program"),"Personal email": old.get("email"),
        "Institutional email":old.get("institutionalEmail") or person.user.email,"Mobile number":old.get("phone"),
        "Division":old.get("division") or (group[1] if len(group)>1 else ""),
        "Current year":{"Year 1":"FE","Year 2":"SE","Year 3":"TE","Year 4":"BE"}.get(year,year),"Lab sub-batch":old.get("batch"),
    }


def identity(profile):
    saved=WorkspaceStudentProfile.objects.filter(account=profile).values_list("sections",flat=True).first() or {}
    return {**base(profile),**saved.get("identity",{})}


def audience(profile, notice):
    values=identity(profile)
    return all(not target or values.get(field)==target for field,target in notice.content["targets"].items())


def notice_access(profile, notice):
    expires_on = notice.content.get("expiresOn")
    if expires_on and expires_on < timezone.localdate().isoformat():
        return False
    if profile.role=="student":
        return audience(profile,notice)
    department=notice.content["targets"].get("Department")
    return is_admin(profile) or notice.author_id==profile.pk or not department or department==profile.workspace_department


def teachers(person):
    own=person.user.username
    ids={r["facultyId"] for r in collection("campus/mentors") if r["studentId"]==own and r.get("active")}
    ids.update(c["facultyId"] for c in subjects_for(person))
    return AccountProfile.objects.filter(user__username__in=ids).filter(
        Q(permission_addons__addon__in=("class_teacher","parent_teacher"))).distinct()


def parent_teacher_contacts(student):
    usernames = {row["facultyId"] for row in collection("campus/mentors")
                 if row.get("active") and row["studentId"] == student.user.username}
    profiles = AccountProfile.objects.filter(role="faculty", user__username__in=usernames, is_active=True,
                                             user__is_active=True, permission_addons__addon="parent_teacher")
    return [{"name": teacher.display_name, "phone": "+91 00000 00000", "email": "parent-teacher@example.org"}
            for teacher in profiles]


def request_value(section, field, student, data):
    if field == FILE_FIELDS.get(section):
        if section == "identity":
            return "Photo on file" if data.get("identity", {}).get("photo") else "No photo on file"
        storage = "achievements" if section == "achievement" else "resumes"
        return f"{len(data.get(storage, []))} on file"
    values = {**base(student), **data.get(section, {})} if section == "identity" else data.get(section, {})
    return values.get(field, "")


def handle_profile_request(student, profile, body, data, own, assigned):
    requests = data.setdefault("changeRequests", [])
    row = next((item for item in requests if item["id"] == body.get("id")), None)
    now = timezone.now().isoformat()
    if own and row:
        reply = key(body.get("reply"))
        check(row["status"] == "Needs information" and 0 < len(reply) <= 2000,
              "This request is not waiting for a reply, or the reply is empty.")
        row.setdefault("replies", []).append({"text": reply, "created": now})
        row.update(status="Pending", updatedAt=now)
    elif own:
        section, field = body.get("section"), key(body.get("field"))
        details, proposed = key(body.get("details")), key(body.get("proposed"))
        check(section in PROFILE_SECTIONS, "Choose a profile section.")
        file_field = field and field == FILE_FIELDS.get(section)
        check(field in PROFILE_FIELDS.get(section, set()) or file_field, "Choose the field that needs to change.")
        check(0 < len(details) <= 2000 and len(proposed) <= 4000 and (proposed or file_field or body.get("clear") is True),
              "Describe the reason and provide the proposed value, or choose to clear the field.")
        check(not any(item["section"] == section and item["status"] in OPEN_REQUESTS for item in requests),
              "Finish the open request for this section before starting another.", 409)
        requests.append({"id": str(uuid4()), "section": section, "field": field,
                         "current": request_value(section, field, student, data),
                         "proposed": "" if body.get("clear") is True else proposed,
                         "clear": body.get("clear") is True, "details": details, "status": "Pending",
                         "created": now, "updatedAt": now})
    else:
        permit(assigned)
        decision, note = body.get("decision"), key(body.get("note"))
        check(row and row["status"] in OPEN_REQUESTS, "This request is no longer open.", 409)
        valid = (decision == "Resolved" and row.get("updated")) or (decision in ("Rejected", "Needs information") and note)
        check(valid and len(note) <= 1000, "Save a correction to resolve, or provide a note for the student.")
        row.update(status=decision, reviewedBy=profile.display_name, reviewed=now, updatedAt=now, note=note)


@endpoint("GET","POST")
@transaction.atomic
def notices(request, profile, body):
    if request.method=="GET":
        return [{**row.content,"id":str(row.pk),"pdf":str(row.document_id) if row.document_id else None,
                 "created":row.created_at.isoformat(),"read":row.acknowledged_by.filter(pk=profile.pk).exists()}
                for row in StudentUpdate.objects.order_by("-created_at") if notice_access(profile,row)]
    permit(profile.role!="student")
    title,category,priority=key(body.get("title")),body.get("category"),body.get("priority")
    check(title and category in ("Academic","Exam","NBA/Survey","General") and priority in ("Normal","Pinned","Urgent"),"Choose a title, category and priority.")
    expires_on = key(body.get("expiresOn"))
    if expires_on:
        try:
            expiry = date.fromisoformat(expires_on)
        except ValueError:
            expiry = None
        check(expiry and expiry.isoformat() == expires_on and expiry >= timezone.localdate(),
              "Choose an expiry date of today or later.")
    targets={k:v for k,v in (body.get("targets") or {}).items() if k in ("Department","Current year","Division","Lab sub-batch")}
    if profile.role=="faculty":
        targets["Department"]=profile.workspace_department
    doc=store_document(profile,body["file"],{"pdf"}) if body.get("file") else None
    StudentUpdate.objects.create(author=profile,document=doc,content={
        "title":title,"category":category,"priority":priority,"targets":targets,"body":key(body.get("body")),
        "by":profile.display_name,"role":profile.get_role_display(),"expiresOn":expires_on,
    })
    return {}


@endpoint("POST")
def receipt(request, profile, body):
    notice=StudentUpdate.objects.filter(pk=body.get("id")).first()
    permit(profile.role=="student" and notice and notice_access(profile,notice))
    if body.get("read"):
        notice.acknowledged_by.add(profile)
    else:
        notice.acknowledged_by.remove(profile)
    return {}


@endpoint("GET")
def file(request, profile, body, document_id):
    doc=WorkspaceDocument.objects.filter(pk=document_id).first()
    check(doc,"File unavailable.",404)
    notice=StudentUpdate.objects.filter(document=doc).first()
    if notice:
        permit(notice_access(profile,notice))
    else:
        permitted = doc.owner_id == profile.pk or is_admin(profile)
        if not permitted and doc.owner.user.username in assigned_students(profile):
            data = WorkspaceStudentProfile.objects.filter(account_id=doc.owner_id).values_list("sections", flat=True).first() or {}
            linked = [data.get("identity", {}).get("photo")]
            linked.extend(row.get("proof") for row in data.get("achievements", []))
            linked.extend(row.get("id") for row in data.get("resumes", []))
            permitted = str(doc.pk) in linked
        permit(permitted)
    return respond(doc,as_json=True)


@endpoint("GET","POST")
@transaction.atomic
def student_profile(request, profile, body, username, section=None):
    student=learner(username)
    own = bool(student and profile.pk == student.pk)
    assigned = bool(student and username in assigned_students(profile))
    permit(student and (own or assigned or is_admin(profile)))
    model,_=WorkspaceStudentProfile.objects.select_for_update().get_or_create(account=student)
    data=model.sections
    requests = data.get("changeRequests", [])
    locked = locked_sections(data)
    if request.method=="GET":
        from apps.clubs.workspace import profile_events
        identity_values = {**base(student), **data.get("identity", {})}
        return {
            "identity":identity_values,"family":data.get("family",{}),
            "health":data.get("health",{}),"career":data.get("career",{}),
            "completion":completion(identity_values, data.get("family", {})),
            "lockedSections":locked,"changeRequests":requests,"canReviewChanges":assigned,
            "drafts": data.get("drafts", {}) if own else {},
            "parentTeachers": parent_teacher_contacts(student) if own else [],
            "corrections": [{"id": str(row.pk), "requestId": str(row.request_id),
                             "section": row.section, "field": row.field, "changes": row.changes,
                             "by": row.actor.display_name, "created": row.created_at.isoformat()}
                            for row in model.corrections.select_related("actor")] if own or assigned else [],
            "mentors":[r.display_name for r in teachers(student)],"achievements":data.get("achievements",[]),
            "resumes":data.get("resumes",[]),"events":sorted(participant_events(username)+profile_events(student),
                       key=lambda e:e.get("date") or "",reverse=True),
        }
    if section == "change-request":
        handle_profile_request(student, profile, body, data, own, assigned)
        model.save(update_fields=["sections", "updated_at"])
        return {}

    pending = next((row for row in requests if row["section"] == section and row["status"] in OPEN_REQUESTS), None)
    permit(own or (assigned and pending and pending["status"] == "Pending"))
    if own:
        check(section not in locked and pending is None, "This section is locked. Use Change requests to ask your Parent-Teacher.", 409)
        check(not body.get("id") and not body.get("remove"), "Students may only submit new information.")
    fields = CONTACT_KEYS if section == "identity" and own else PROFILE_FIELDS.get(section)
    storage_key = {"achievement": "achievements", "resume": "resumes"}.get(section, section)
    before = deepcopy(data.get(storage_key))
    requested_field = pending.get("field") if not own else None
    if body.get("draft"):
        permit(own and fields is not None)
        incoming = body.get("values")
        check(isinstance(incoming, dict), "Provide valid draft information.")
        drafts = data.setdefault("drafts", {})
        draft = {k: key(v)[:4000] for k, v in incoming.items() if k in fields}
        if section == "identity":
            photo = drafts.get(section, {}).get("photo")
            if body.get("file"):
                photo = str(store_document(student, body["file"], CREST_IMAGES).pk)
            if photo:
                draft["photo"] = photo
        drafts[section] = draft
        model.save(update_fields=["sections", "updated_at"])
        return {}
    if fields is not None:
        old=data.get(section,{})
        incoming = body.get("values", {})
        check(isinstance(incoming, dict), "Provide valid profile information.")
        values={k:key(v)[:4000] for k,v in incoming.items() if k in fields}
        if requested_field:
            check(set(values) <= {requested_field} and (not body.get("file") or requested_field == "Profile photo"),
                  "Only the requested field can be changed.", 403)
        check(any(values.values()) or assigned or section == "identity" and body.get("file"), "Enter information before submitting this section.")
        if own and section in ("identity", "family"):
            identity_values = {**base(student), **old, **values} if section == "identity" else base(student)
            missing = completion(identity_values, {**old, **values} if section == "family" else {})["missing"]
            needed = [item["label"] for item in missing if item["section"] == section
                      and (section == "family" or item["label"] in CONTACT_KEYS)]
            check(not needed, "Fill in the required fields: " + ", ".join(needed) + ".")
        if section=="identity" and body.get("file"):
            values["photo"]=str(store_document(student,body["file"],CREST_IMAGES).pk)
        elif section == "identity" and own and data.get("drafts", {}).get(section, {}).get("photo"):
            values["photo"] = data["drafts"][section]["photo"]
        data[section]={**old,**values}
        if old!=data[section] and section in ("family","health"):
            ProfileNotification.objects.bulk_create([ProfileNotification(recipient=t,student=student,section=section) for t in teachers(student)])
    elif section=="achievement":
        rows=data.setdefault("achievements",[])
        existing=next((r for r in rows if r["id"]==body.get("id")),None)
        if body.get("remove"):
            check(existing,"Achievement unavailable.",404)
            rows.remove(existing)
        else:
            values={k:key(v)[:4000] for k,v in body.get("values",{}).items() if k in ("Title","Category","Level","Date","Rank / position","Issuing authority")}
            check(all(values.get(k) for k in ("Title","Category","Level","Date","Issuing authority")),"Complete the achievement details.")
            proof=store_document(student,body["file"],CREST_IMAGES|{"pdf"}) if body.get("file") else None
            check(proof or existing,"Attach certificate proof.")
            row={**values,"id":existing["id"] if existing else str(uuid4()),"proof":str(proof.pk) if proof else existing["proof"]}
            if existing:
                rows.remove(existing)
            rows.append(row)
    elif section=="resume":
        rows=data.setdefault("resumes",[])
        existing=next((r for r in rows if r["id"]==body.get("id")),None)
        if existing:
            if body.get("remove"):
                rows.remove(existing)
                if rows:
                    rows[0]["active"]=True
            else:
                for r in rows:
                    r["active"]=r==existing
        else:
            check(not body.get("id") and len(rows)<2,"Remove a version before uploading another.")
            document=store_document(student,body.get("file"),{"pdf"})
            rows.insert(0,{"name":document.name,"id":str(document.pk),"uploaded":document.created_at.isoformat(),"active":not rows})
    else:
        check(False,"Unknown profile section.",404)
    if own:
        data["initialEntries"] = list(dict.fromkeys([*locked, section]))
        data.get("drafts", {}).pop(section, None)
    elif data.get(storage_key) != before:
        pending["updated"] = True
        pending["updatedBy"] = profile.display_name
        pending["updatedAt"] = timezone.now().isoformat()
        data.get("drafts", {}).pop(section, None)
        data["initialEntries"] = list(dict.fromkeys([*locked, section]))
        after = data.get(storage_key)
        if isinstance(after, dict):
            previous = before or {}
            if section == "identity":
                previous = {**base(student), **previous}
            changes = {name: {"before": previous.get(name), "after": value}
                       for name, value in after.items() if (before or {}).get(name) != value}
        else:
            changes = {section: {"before": before or [], "after": after}}
        ProfileCorrection.objects.create(student_profile=model, actor=profile, request_id=pending["id"],
                                         section=section, field=requested_field or "", changes=changes)
    model.save(update_fields=["sections", "updated_at"])
    return {}


@endpoint("GET")
def profile_change_queue(request, profile, body):
    permit(profile.role == "faculty" and has(profile, "parent_teacher"))
    students = AccountProfile.objects.filter(user__username__in=assigned_students(profile), role="student",
                                             is_active=True, user__is_active=True).select_related("user")
    profiles = {row.account_id: row.sections for row in WorkspaceStudentProfile.objects.filter(account__in=students)}
    roster = {row["id"]: row for row in collection("campus/accounts")}
    results, requests = [], []
    for student in students:
        username = student.user.username
        data = profiles.get(student.pk, {})
        identity_values = {**base(student, roster.get(username, {})), **data.get("identity", {})}
        division = " · ".join(filter(None, (identity_values.get("Current year"), identity_values.get("Division")))) or "Unassigned"
        items = [row for row in data.get("changeRequests", []) if row["status"] in OPEN_REQUESTS]
        requests.extend({"student": username, "name": student.display_name, "division": division, **item} for item in items)
        results.append({"student": username, "name": student.display_name, "division": division,
                        "completion": completion(identity_values, data.get("family", {})), "openRequests": len(items)})
    return {"students": results, "requests": sorted(requests, key=lambda item: item["created"])}


@endpoint("GET")
def profile_request_notifications(request, profile, body):
    permit(profile.role == "student")
    data = WorkspaceStudentProfile.objects.filter(account=profile).values_list("sections", flat=True).first() or {}
    return [{"id": item["id"], "section": item["section"], "field": item.get("field"),
             "status": item["status"], "note": item.get("note"), "date": item["reviewed"]}
            for item in reversed(data.get("changeRequests", []))
            if item.get("reviewed") and item["status"] != "Pending"][:10]


@endpoint("GET")
def notifications(request, profile, body):
    return [{"id":str(n.pk),"student_id":n.student.user.username,"section":n.section,"created":n.created_at.isoformat()}
            for n in ProfileNotification.objects.filter(recipient=profile).select_related("student__user").order_by("-created_at")]


@endpoint("GET")
def emergency(request,profile,body,username):
    student=learner(username)
    permit(student and (profile.pk==student.pk or is_admin(profile) or teachers(student).filter(pk=profile.pk).exists()))
    data=WorkspaceStudentProfile.objects.filter(account=student).values_list("sections",flat=True).first() or {}
    family=data.get("family",{})
    who=family.get("Emergency contact priority") or "Local guardian"
    return {"priority":who,"name":family.get(who+" name"),"mobile":family.get(who+" mobile"),"phone":identity(student).get("Mobile number")}


@endpoint("GET")
def cohort_summary(request, profile, body):
    permit(is_admin(profile))
    counts={}
    for student in AccountProfile.objects.filter(role="student",is_active=True):
        details=identity(student)
        sections=WorkspaceStudentProfile.objects.filter(account=student).values_list("sections",flat=True).first() or {}
        dims=tuple(value or "Unrecorded" for value in (
            details.get("Department"),details.get("Admission year"),details.get("Admission quota"),
            sections.get("health",{}).get("PwD status"),sections.get("career",{}).get("Career pathway")))
        counts[dims]=counts.get(dims,0)+1
    return [[*key,count] for key,count in counts.items()]
