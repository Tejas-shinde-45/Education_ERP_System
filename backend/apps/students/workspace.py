from uuid import uuid4

from django.db import transaction
from django.db.models import Q

from apps.accounts.models import AccountProfile
from apps.activities.workspace import participant_events
from apps.quality.workspace import collection, subjects_for
from apps.students.models import ProfileNotification, StudentUpdate, WorkspaceDocument, WorkspaceStudentProfile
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


def learner(username):
    return AccountProfile.objects.filter(user__username=username,role="student",is_active=True).first()


def base(person):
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
    targets={k:v for k,v in (body.get("targets") or {}).items() if k in ("Department","Current year","Division","Lab sub-batch")}
    if profile.role=="faculty":
        targets["Department"]=profile.workspace_department
    doc=store_document(profile,body["file"],{"pdf"}) if body.get("file") else None
    StudentUpdate.objects.create(author=profile,document=doc,content={
        "title":title,"category":category,"priority":priority,"targets":targets,"body":key(body.get("body")),
        "by":profile.display_name,"role":profile.get_role_display(),
    })
    return {}


@endpoint("POST")
def receipt(request, profile, body):
    notice=StudentUpdate.objects.filter(pk=body.get("id")).first()
    permit(profile.role=="student" and notice and audience(profile,notice))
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
        permit(doc.owner_id==profile.pk or is_admin(profile))
    return respond(doc,as_json=True)


@endpoint("GET","POST")
@transaction.atomic
def student_profile(request, profile, body, username, section=None):
    student=learner(username)
    permit(student and (profile.pk==student.pk or is_admin(profile)))
    model,_=WorkspaceStudentProfile.objects.select_for_update().get_or_create(account=student)
    data=model.sections
    if request.method=="GET":
        from apps.clubs.workspace import profile_events
        return {
            "identity":{**base(student),**data.get("identity",{})},"family":data.get("family",{}),
            "health":data.get("health",{}),"career":data.get("career",{}),
            "mentors":[r.display_name for r in teachers(student)],"achievements":data.get("achievements",[]),
            "resumes":data.get("resumes",[]),"events":sorted(participant_events(username)+profile_events(student),
                       key=lambda e:e.get("date") or "",reverse=True),
        }
    fields={"identity":IDENTITY_KEYS if is_admin(profile) else CONTACT_KEYS,"family":FAMILY_KEYS,
            "health":HEALTH_KEYS,"career":CAREER_KEYS}.get(section)
    if fields is not None:
        old=data.get(section,{})
        values={k:key(v)[:4000] for k,v in body.get("values",{}).items() if k in fields}
        if section=="identity" and body.get("file"):
            values["photo"]=str(store_document(student,body["file"],CREST_IMAGES).pk)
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
    model.save(update_fields=["sections"])
    return {}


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
