from copy import deepcopy
from uuid import uuid4

from django.db import transaction
from django.utils import timezone

from apps.activities.models import WorkspaceActivity, WorkspaceAllocation, WorkspaceAudit
from education_erp.api import actor_data, check, endpoint, has, is_admin, key, permit
from education_erp.documents import respond, store_document
from apps.students.models import WorkspaceDocument


def audit(profile, action, entity, event, entity_id=None, before=None, after=None, reason="", target=""):
    if action in ("DELETED","REJECTED","SENT_TO_RECHECK"):
        check(key(reason),"Enter a reason for this action.")
    person = actor_data(profile)
    WorkspaceAudit.objects.create(entry={
        "audit_id":str(uuid4()),"timestamp":timezone.now().isoformat(),"action_type":action,
        "entity_type":entity,"entity_id":str(entity_id or event.get("id") or ""),
        "entity_title":event.get("title",""),"actor_id":person["id"],"actor_name":person["name"],
        "actor_role":person["role"],"target_user_or_club":target or event.get("clubId",""),
        "department":event.get("department",""),"club":event.get("clubId",""),
        "status_transition":f"{(before or {}).get('status','New')} → {(after or {}).get('status','Deleted')}",
        "remarks_or_reason":reason,"diff_snapshot":{"before":before,"after":after},
    })


def event_rows(profile):
    from apps.clubs.workspace import projected_events
    rows = [row.data for row in WorkspaceActivity.objects.filter(deleted=False)]
    if not is_admin(profile):
        username = profile.user.username
        rows = [row for row in rows if username in (row.get("ownerId"),row.get("coordinatorId")) or
                profile.workspace_department == row.get("department") and
                (row.get("status") in ("Approved","Completed") or has(profile,"hod"))]
    return rows + projected_events(profile)


def participant_events(student):
    result=[]
    for record in WorkspaceActivity.objects.filter(deleted=False):
        event=record.data
        completion=event.get("completion") or {}
        if completion.get("status")=="Verified" and student in completion.get("participants",[]):
            result.append({"id":event["id"],"title":event["title"],"date":event.get("date"),"source":"activities_module","role":"Attended"})
    return result


@endpoint("GET")
def audit_log(request, profile, body):
    permit(is_admin(profile))
    return [row.entry for row in WorkspaceAudit.objects.order_by("-created_at")]


@endpoint("GET")
def activity_feed(request, profile, body):
    return {"events":event_rows(profile)}


@endpoint("POST")
def upload_photo(request, profile, body):
    permit(profile.role=="faculty" or is_admin(profile))
    document=store_document(profile,body.get("file"),{"jpg","jpeg","png"})
    return {"id":str(document.pk),"type":document.mime,"name":document.name}


@endpoint("GET")
def activity_photo(request, profile, body, document_id):
    document=WorkspaceDocument.objects.filter(pk=document_id,mime__in=("image/png","image/jpeg")).first()
    check(document,"Photo unavailable.",404)
    if document.owner_id!=profile.pk and not is_admin(profile):
        event=next((row for row in event_rows(profile)
                    if str(document.pk) in [item["id"] for item in (row.get("completion") or {}).get("photos",[])]),None)
        permit(profile.role=="faculty" and event and
               (profile.user.username in (event.get("ownerId"),event.get("coordinatorId")) or
                has(profile,"hod") and event.get("department")==profile.workspace_department))
    return respond(document)


@endpoint("POST")
@transaction.atomic
def event(request, profile, body, event_id, action=None):
    model=WorkspaceActivity.objects.select_for_update().filter(source_key=event_id,deleted=False).first()
    old=deepcopy(model.data) if model else None
    next_event=body.get("after")
    data=old or next_event
    check(isinstance(data,dict) and data.get("id")==event_id and not data.get("clubId"),"Unknown activity.",404)
    actor=profile.user.username
    reviewer=is_admin(profile) or has(profile,"hod") and data.get("department")==profile.workspace_department
    owner=actor in (data.get("ownerId"), data.get("coordinatorId"))
    permit(profile.role!="student" and (reviewer or owner))
    if action=="allocations":
        check(model,"Create an activity first.")
        if body.get("list"):
            return [{"id":str(row.pk),"kind":row.kind,"target":row.target,**row.data}
                    for row in WorkspaceAllocation.objects.filter(event=model)]
        row=WorkspaceAllocation.objects.filter(event=model,pk=body.get("id")).first() if body.get("id") else None
        verb,key_status=body.get("action"),{"APPROVED":"Approved","ALLOCATED":"Allocated","REJECTED":"Rejected","SENT_TO_RECHECK":"Recheck"}
        check(verb in ("CREATED","UPDATED","DELETED",*key_status),"Invalid allocation action.")
        if row is None:
            check(not body.get("id") and verb!="DELETED" and key(body.get("kind")) and key(body.get("target")),"Allocation unavailable.")
            row=WorkspaceAllocation(event=model,kind=body["kind"],target=body["target"])
        previous=deepcopy(row.data) or None
        after=None if verb=="DELETED" else {"value":key(body.get("value")),"status":key_status.get(verb,row.data.get("status","Pending"))}
        audit(profile,verb,row.kind,data,row.pk,previous,after,key(body.get("reason")),row.target)
        if after is None:
            row.delete()
        else:
            row.data=after
            row.save()
        return {}
    check(body.get("before")==old,"The activity changed. Reload before saving.",409)
    if next_event is None:
        permit(reviewer)
        model.deleted=True
        model.save(update_fields=["deleted"])
        audit(profile,"DELETED","EVENT",old,before=old,reason=key(body.get("reason")))
        return {}
    check(next_event.get("id")==event_id and not next_event.get("clubId"),"Invalid activity.")
    reviews=next_event.get("reviews") or []
    last=reviews[-1] if reviews else {}
    changed_review=reviews!=(old or {}).get("reviews",[])
    completion_changed=(next_event.get("completion") or {}).get("status") in ("Verified","Returned") and         next_event.get("completion")!=(old or {}).get("completion")
    transitions={"HOD approved":"Submitted","IQAC approved":"HOD approved","Approved":"IQAC approved"}
    status=next_event.get("status")
    if not old:
        permit(status=="Draft" and (is_admin(profile) or next_event.get("ownerId")==actor))
    verb="CREATED" if not old else "UPDATED"
    reason=key(last.get("reason"))
    if old and status!=old.get("status") and status in transitions:
        permit(old["status"]==transitions[status] and (reviewer if status=="HOD approved" else
            is_admin(profile) and has(profile,"iqac" if status=="IQAC approved" else "principal")))
        verb="APPROVED"
    if changed_review and last.get("decision") in ("Return","Reject"):
        permit(reviewer)
        verb="REJECTED" if last["decision"]=="Reject" else "SENT_TO_RECHECK"
    if completion_changed:
        permit(reviewer)
        reason=key((next_event["completion"].get("reviews") or [{}])[-1].get("comment"))
        verb="APPROVED" if next_event["completion"]["status"]=="Verified" else "SENT_TO_RECHECK"
    if model:
        model.data=next_event
        model.save(update_fields=["data"])
    else:
        WorkspaceActivity.objects.create(source_key=event_id,data=next_event)
    audit(profile,verb,"EVENT",next_event,before=old,after=next_event,reason=reason)
    return {}
