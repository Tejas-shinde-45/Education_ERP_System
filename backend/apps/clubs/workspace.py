from datetime import date, datetime
from urllib.parse import urlsplit
from uuid import uuid4

from django.db import transaction
from django.utils import timezone

from apps.accounts.models import AccountProfile
from apps.accounts.workspace import save_account
from apps.activities.models import WorkspaceActivity
from apps.activities.workspace import audit
from apps.clubs.models import WorkspaceClub, WorkspaceClubAlert, WorkspaceClubAttendance, WorkspaceClubEvent, WorkspaceClubRole
from apps.quality.models import WorkspaceState
from apps.students.workspace import identity, learner
from apps.timetable.workspace import canonical, overlaps, valid_bounds
from education_erp.api import check, endpoint, has, is_admin, key, permit, prn
from education_erp.documents import respond, store_document

PUBLISHED={"APPROVED_PUBLISHED","COMPLETED"}
PENDING="PENDING_APPROVAL"
EDITABLE={"DRAFT","CHANGES_REQUESTED"}
ROLES={"ATTENDEE","ORGANIZER","VOLUNTEER","WINNER"}


def club(key):
    row=WorkspaceClub.objects.filter(source_key=key).first()
    check(row,"Club unavailable.",404)
    return row


def head(profile,row):
    return profile.role=="faculty" and bool(row.department) and row.department==profile.workspace_department and has(profile,"hod")


def membership(profile,row):
    return WorkspaceClubRole.objects.filter(account=profile,club=row).exists()


def maker(profile,row):
    return profile.role=="student" and membership(profile,row)


def checker(profile,row):
    return is_admin(profile) or head(profile,row) or profile.role=="faculty" and membership(profile,row)


def can_create(profile):
    return is_admin(profile) or profile.role=="faculty" and profile.workspace_department and has(profile,"hod")


def private(profile,row):
    return checker(profile,row) or maker(profile,row)


def can_read(profile,event):
    return private(profile,event.club) or profile.role=="student" and event.status in PUBLISHED


def club_data(profile,row):
    return {"id":row.source_key,"name":row.name,"short_code":row.short_code,"department":row.department,
            "description":row.description,"can_make":maker(profile,row),"can_check":checker(profile,row)}


def start(event, field="start_time"):
    return datetime.fromisoformat(f"{event.date.isoformat()}T{event.details[field]}:00+05:30")


def attended(event):
    return event.status in PUBLISHED and start(event)<=timezone.now()


def event_data(profile,event):
    row=event.club
    return {
        **event.details,"id":event.source_key,"event_date":event.date.isoformat(),"status":event.status,
        "club_id":row.source_key,"club_name":row.name,"short_code":row.short_code,
        "thumbnail_url":str(event.poster_id) if event.poster_id else None,"updated_at":event.updated_at.isoformat(),
        "reviewer_remarks":event.details.get("reviewer_remarks") if private(profile,row) else None,
        "can_review":event.status==PENDING and checker(profile,row),
        "can_edit":event.status in EDITABLE and maker(profile,row),
        "can_delete":checker(profile,row) or event.status in EDITABLE and maker(profile,row),
        "can_attendance":private(profile,row) and attended(event),
        "can_complete":event.status=="APPROVED_PUBLISHED" and checker(profile,row) and start(event,"end_time")<=timezone.now(),
        "can_register":profile.role=="student" and event.status=="APPROVED_PUBLISHED" and start(event)>timezone.now(),
        "registered":event.registered.filter(pk=profile.pk).exists(),
        "contact":[{"id":m.account.user.username,"name":m.account.display_name,"email":m.account.user.email,
                    "role":m.account.get_role_display(),"designation":m.designation}
                   for m in WorkspaceClubRole.objects.filter(club=row,account__is_active=True).select_related("account__user")],
    }


def event_meta(e):
    return {"id":e.source_key,"title":e.details["title"],"department":e.club.department,"clubId":e.club.source_key}


def events():
    return WorkspaceClubEvent.objects.filter(deleted=False).select_related("club","creator__user").order_by("date")


def projected_events(profile):
    return [{**event_meta(e),"date":e.date.isoformat(),"start":e.details["start_time"],"end":e.details["end_time"],
             "venue":e.details["room_number"],"term":"Fall "+str(e.date.year),"year":f"{e.date.year}–{str(e.date.year+1)[-2:]}",
             "status":"Approved" if e.status in PUBLISHED else "Submitted","scheduleState":"Scheduled"}
            for e in events().filter(status__in=PUBLISHED|{PENDING}) if can_read(profile,e)]


def profile_events(profile):
    return [{"id":a.event.source_key,"title":a.event.details["title"],"date":a.event.date.isoformat(),
             "source":"clubs","role":a.role,"venue":a.event.details["venue_name"],"room":a.event.details["room_number"],
             "club":a.event.club.name,"thumbnail":bool(a.event.poster_id),"certificate":bool(a.certificate_id),
             "certificateLink":a.certificate_url}
            for a in WorkspaceClubAttendance.objects.filter(student=profile,status="PRESENT",event__deleted=False,event__status__in=PUBLISHED)
                     .select_related("event__club")]


def schedule(body):
    try:
        day=date.fromisoformat(body.get("event_date",""))
    except (ValueError,TypeError):
        check(False,"Enter a valid event date.")
    slot={"start":key(body.get("start_time")),"end":key(body.get("end_time"))}
    check(valid_bounds(slot) and key(body.get("venue_name")) and key(body.get("room_number")),"Enter valid times, venue and room.")
    return day,slot


def conflict(body,excluded=""):
    day,slot=schedule(body)
    room=canonical(body["room_number"])
    venue=canonical(body["venue_name"])
    for item in events().filter(date=day,status__in=PUBLISHED|{PENDING}).exclude(source_key=excluded):
        old=item.details
        if canonical(old["room_number"])==room and canonical(old["venue_name"])==venue and overlaps(slot,{"start":old["start_time"],"end":old["end_time"]}):
            return True
    for entry in WorkspaceActivity.objects.filter(deleted=False,data__date=day.isoformat()):
        old=entry.data
        if old.get("status") not in ("Submitted","Approved","HOD approved","IQAC approved","Completed") or old.get("scheduleState") in ("Cancelled","Postponed"):
            continue
        if canonical(old.get("roomNumber") or old.get("venue"))==room and valid_bounds(old) and overlaps(slot,old):
            return True
    return False


def proposal(profile,row,body,event=None):
    permit(maker(profile,row) and (not event or event.status in EDITABLE))
    WorkspaceState.objects.select_for_update().get_or_create(collection="meta")
    day,_=schedule(body)
    details={k:key(body.get(k)) for k in ("title","short_description","full_description","venue_name","room_number","start_time","end_time")}
    expected=body.get("expected_participants")
    check(all(details.values()) and key(expected).isdigit() and 0<int(expected)<=10000,"Complete all proposal fields.")
    details["expected_participants"]=int(expected)
    status=PENDING if body.get("submit") is True else "DRAFT"
    if status==PENDING:
        check(not conflict(body,event.source_key if event else ""),"That room is booked or held by a pending event.",409)
        staff=AccountProfile.objects.filter(workspaceclubrole__club=row,role="faculty",is_active=True)
        recipients={p.pk for p in staff}
        if row.notify_hod:
            recipients.update(AccountProfile.objects.filter(role="faculty",is_active=True,workspace_department=row.department,
                                         permission_addons__addon="hod").values_list("pk",flat=True))
        check(recipients,"Ask an administrator to assign a faculty coordinator.")
    before=event_data(profile,event) if event else None
    event=event or WorkspaceClubEvent(source_key=str(uuid4()),club=row,creator=profile)
    event.date,event.status,event.details=day,status,details
    if body.get("poster"):
        event.poster=store_document(profile,body["poster"],{"png","jpeg","jpg"})
    event.save()
    result=event_data(profile,event)
    audit(profile,"UPDATED" if before else "CREATED","CLUB_EVENT",event_meta(event),before=before,after=result)
    if status==PENDING:
        WorkspaceClubAlert.objects.bulk_create([WorkspaceClubAlert(account_id=pk,event=event,message="Proposal awaiting review: "+details["title"]) for pk in recipients])
    return result


def validate_rows(rows):
    check(isinstance(rows,list) and 0<len(rows)<=1000,"Enter 1 to 1,000 attendance rows.")
    roster={}
    for person in AccountProfile.objects.filter(role="student",is_active=True):
        details=identity(person)
        number=prn(details.get("PRN"))
        if number:
            roster[number]=None if number in roster else (person,details)
    seen=set()
    result=[]
    for i,row in enumerate(rows,2):
        number=prn(row.get("prn"))
        found=roster.get(number)
        study=found[1] if found else {}
        status,role=key(row.get("status")).upper(),key(row.get("role")).upper()
        issue=("PRN is required." if not number else "Duplicate PRN." if number in seen else
               "PRN does not match a unique active SIS student." if not found else "Invalid role or attendance status."
               if role not in ROLES or status not in ("PRESENT","ABSENT") else "Division differs from SIS."
               if row.get("division") and study.get("Division") and canonical(row["division"])!=canonical(study["Division"]) else "")
        seen.add(number)
        result.append({"line":i,"prn":number,"name":study.get("Full name") or row.get("name"),
                       "division":study.get("Division"),"student_id":found[0].user.username if found else None,
                       "status":status,"role":role,"issue":issue})
    return result


def attendance_info(row):
    return {"id":str(row.pk),"student_prn":row.prn,"student_id":row.student.user.username,"participation_role":row.role,
            "attendance_status":row.status,"certificate_issued_at":row.updated_at.isoformat() if row.certificate_id or row.certificate_url else None}


@endpoint("GET","POST")
@transaction.atomic
def clubs(request,profile,body,resource,key_id=None,action=None,record=None):
    method=request.method
    if resource=="overview" and method=="GET":
        available=[c for c in WorkspaceClub.objects.order_by("name") if profile.role=="student" or private(profile,c)]
        return {"can_create_club":bool(can_create(profile)),"clubs":[club_data(profile,c) for c in available],
                "events":[event_data(profile,e) for e in events() if can_read(profile,e)],
                "alerts":[{"id":str(a.pk),"message":a.message,"created_at":a.created_at.isoformat()}
                          for a in WorkspaceClubAlert.objects.filter(account=profile,event__deleted=False).order_by("-created_at")[:30]
                          if private(profile,a.event.club)]}
    if resource=="calendar" and method=="GET":
        try:
            first,last=date.fromisoformat(key_id),date.fromisoformat(action)
        except (ValueError,TypeError):
            check(False,"Choose a valid calendar range.")
        check(0<=(last-first).days<=42,"Choose a valid calendar range.")
        return [event_data(profile,e) for e in events().filter(date__range=(first,last),status__in=PUBLISHED|{PENDING}) if can_read(profile,e)]
    if resource=="catalog" and method=="POST":
        permit(can_create(profile))
        department=key(body.get("department"))
        permit(is_admin(profile) or not department or department==profile.workspace_department)
        name,short=key(body.get("name")),key(body.get("short_code"))
        check(0<len(name)<=110 and 2<=len(short)<=24 and short==short.upper() and short.replace("-","").isalnum() and
              not WorkspaceClub.objects.filter(short_code__iexact=short).exists(),"Enter a unique uppercase club code.")
        row=WorkspaceClub.objects.create(source_key=str(uuid4()),name=name,short_code=short,
                 department=department if is_admin(profile) else profile.workspace_department,description=key(body.get("description"))[:600],
                 notify_hod=body.get("notify_hod") is True)
        audit(profile,"CREATED","CLUB",{"id":row.source_key,"title":name,"department":row.department},after=club_data(profile,row))
        return club_data(profile,row)
    if resource=="accounts":
        permit(is_admin(profile))
        old=AccountProfile.objects.filter(user__username=key_id).first()
        if method=="GET":
            return {"clubs":[club_data(profile,c) for c in WorkspaceClub.objects.order_by("name")],
                    "memberships":[{"club_id":m.club.source_key,"role_title":m.designation}
                                   for m in WorkspaceClubRole.objects.filter(account=old)] if old else []}
        values=body.get("account",{})
        check(values.get("id")==key_id,"Invalid account.")
        chosen={club(k) for k in body.get("clubIds",[])}
        role=values.get("role")
        designation=key(body.get("designation"))
        addons=values.get("addons",[])
        if role=="Faculty" and "Faculty Coordinator" in addons:
            check(chosen,"Assign at least one club.")
            designation="Faculty Coordinator"
        elif role=="Student" and "Club Authority" in addons:
            check(len(chosen)==1 and 0<len(designation)<=90,"Assign a club and designation.")
        else:
            check(not chosen,"Enable the club role first.")
        target=save_account(profile,values)
        earlier=[{"club":m.club.source_key,"designation":m.designation} for m in WorkspaceClubRole.objects.filter(account=target)]
        WorkspaceClubRole.objects.filter(account=target).delete()
        WorkspaceClubRole.objects.bulk_create([WorkspaceClubRole(club=c,account=target,designation=designation) for c in chosen])
        audit(profile,"ALLOCATED","CLUB_MEMBERSHIP",{"id":key_id,"title":target.display_name},
              before={"memberships":earlier},after={"memberships":[c.source_key for c in chosen],"designation":designation},target=key_id)
        return {}
    if resource=="proposals" and method=="POST":
        row=club(key_id)
        if action=="conflict":
            permit(private(profile,row))
            return {"conflict":conflict(body,key(body.get("id")))}
        return proposal(profile,row,body)
    if resource!="events":
        check(False,"Unknown club endpoint.",404)
    found=events().select_for_update(of=("self",)).filter(source_key=key_id).first()
    check(found,"Event unavailable.",404)
    permit(can_read(profile,found))
    view=event_data(profile,found)
    if method=="GET" and action=="poster":
        return respond(found.poster)
    if method=="GET" and action=="certificate-file":
        target=record or profile.user.username
        permit(target==profile.user.username or private(profile,found.club))
        row=WorkspaceClubAttendance.objects.filter(event=found,student__user__username=target,status="PRESENT").first()
        return respond(row.certificate if row else None)
    if action in ("attendance","attendance-preview","attendance-delete","certificates"):
        permit(view["can_attendance"])
        if method=="GET" and action=="attendance":
            return [attendance_info(a) for a in WorkspaceClubAttendance.objects.filter(event=found).order_by("prn")]
        check(method=="POST","Invalid method.",405)
        if action in ("attendance-preview","attendance"):
            checked=validate_rows(body.get("rows"))
            if action=="attendance-preview":
                return checked
            check(not any(r["issue"] for r in checked),"Resolve all preview errors before saving.")
            for r in checked:
                prior=WorkspaceClubAttendance.objects.filter(event=found,prn=r["prn"]).first()
                row,_=WorkspaceClubAttendance.objects.update_or_create(event=found,prn=r["prn"],defaults={
                    "student":learner(r["student_id"]),"role":r["role"],"status":r["status"]})
                audit(profile,"APPROVED","EVENT_ATTENDANCE",event_meta(found),row.pk,attendance_info(prior) if prior else None,attendance_info(row),target=row.prn)
            return {"count":len(checked)}
        if action=="attendance-delete":
            row=WorkspaceClubAttendance.objects.filter(event=found,pk=body.get("id")).first()
            check(row and key(body.get("reason")),"Enter a reason.")
            audit(profile,"DELETED","EVENT_ATTENDANCE",event_meta(found),row.pk,attendance_info(row),reason=key(body["reason"]),target=row.prn)
            row.delete()
            return {}
        items=body.get("items")
        check(isinstance(items,list) and 0<len(items)<=1000,"Choose certificates.")
        for item in items:
            row=WorkspaceClubAttendance.objects.filter(event=found,prn=prn(item.get("prn")),status="PRESENT").first()
            check(row,"The PRN needs verified present attendance.")
            url=key(item.get("url"))
            parsed=urlsplit(url)
            check(bool(item.get("file"))!=bool(url) and (not url or parsed.scheme=="https" and parsed.hostname and not parsed.username),
                  "Attach a PDF or an HTTPS link.")
            before=attendance_info(row)
            row.certificate=store_document(profile,item["file"],{"pdf"}) if item.get("file") else None
            row.certificate_url=url
            row.save()
            audit(profile,"ALLOCATED","EVENT_CERTIFICATE",event_meta(found),row.pk,before,attendance_info(row),target=row.prn)
        return {"count":len(items)}
    check(method=="POST","Invalid method.",405)
    if action=="edit":
        return proposal(profile,found.club,body,found)
    if action=="register":
        permit(view["can_register"])
        if body.get("register") is False:
            found.registered.remove(profile)
        else:
            check(view["registered"] or found.registered.count()<found.details["expected_participants"],"Registration is full.",409)
            found.registered.add(profile)
        return {}
    if action=="review":
        permit(view["can_review"])
        decision=body.get("decision")
        transitions={"approve":("APPROVED_PUBLISHED","APPROVED"),"recheck":("CHANGES_REQUESTED","SENT_TO_RECHECK"),"reject":("REJECTED","REJECTED")}
        remarks=key(body.get("remarks"))
        check(decision in transitions and (decision=="approve" or remarks),"Enter reviewer remarks.")
        if decision=="approve":
            WorkspaceState.objects.select_for_update().get_or_create(collection="meta")
            check(not conflict(view,found.source_key),"That room is booked or held by a pending event.",409)
        found.status,verb=transitions[decision]
        found.details["reviewer_remarks"]=remarks
        found.save()
        audit(profile,verb,"CLUB_EVENT",event_meta(found),before=view,after=event_data(profile,found),reason=remarks)
        if found.creator_id:
            WorkspaceClubAlert.objects.create(account=found.creator,event=found,message=f"{found.details['title']} · {found.status.replace('_',' ').title()} {remarks}")
        return {}
    if action=="complete":
        permit(view["can_complete"])
        found.status="COMPLETED"
        found.save()
        audit(profile,"UPDATED","CLUB_EVENT",event_meta(found),before=view,after=event_data(profile,found))
        return {}
    if action=="delete":
        permit(view["can_delete"])
        audit(profile,"DELETED","CLUB_EVENT",event_meta(found),before=view,reason=key(body.get("reason")))
        found.deleted=True
        found.save(update_fields=["deleted"])
        return {}
    check(False,"Unknown club action.",404)
