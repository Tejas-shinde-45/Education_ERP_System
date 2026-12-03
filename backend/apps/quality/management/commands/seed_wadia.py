import json
import os
from datetime import date
from pathlib import Path

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.accounts.models import AccountPermission, AccountProfile
from apps.activities.models import WorkspaceActivity
from apps.clubs.models import WorkspaceClub, WorkspaceClubAttendance, WorkspaceClubEvent, WorkspaceClubRole
from apps.quality.models import WorkspaceState
from apps.timetable.models import PlannerBook

STATUS={"Submitted":"PENDING_APPROVAL","HOD approved":"PENDING_APPROVAL","IQAC approved":"PENDING_APPROVAL",
        "Approved":"APPROVED_PUBLISHED","Admin approved":"APPROVED_PUBLISHED","Completed":"COMPLETED","Rejected":"REJECTED"}


class Command(BaseCommand):
    help="Install the fictional Wadia workspace and session-backed demo accounts."

    def add_arguments(self, parser):
        parser.add_argument("--if-empty", action="store_true", help="Skip an already initialized demo.")

    @transaction.atomic
    def handle(self,*args,**options):
        password=os.environ.get("WADIA_DEMO_PASSWORD")
        if (password and len(password) < 8) or (not password and not
                (settings.WADIA_DEMO_ACCOUNT_SWITCHER or settings.WADIA_HOSTED_DEMO)):
            raise CommandError("Set WADIA_DEMO_PASSWORD to at least eight characters, or enable the local demo switcher.")
        path=Path(__file__).resolve().parents[2]/"fixtures"/"wadia_demo.json"
        initial=json.loads(path.read_text(encoding="utf-8"))
        if WorkspaceState.objects.filter(pk="meta").exists():
            if options["if_empty"] and WorkspaceState.objects.filter(pk="demo-fixtures").exists():
                self.stdout.write("The fictional workspace already exists.")
                return
            raise CommandError("The workspace is already initialized; existing records were preserved.")
        if settings.WADIA_HOSTED_DEMO and get_user_model().objects.exists():
            raise CommandError("Hosted demo setup requires an empty database with no existing users.")
        people={}
        for row in initial["campus"]["accounts"]:
            user,created=get_user_model().objects.get_or_create(username=row["id"])
            if created:
                if password:
                    user.set_password(password)
                else:
                    user.set_unusable_password()
                user.save(update_fields=["password"])
            profile,_=AccountProfile.objects.get_or_create(user=user,defaults={
                "display_name":row["name"],"role":{"Super Admin":"super_admin","Student":"student","Faculty":"faculty"}[row["role"]],
                "workspace_department":row.get("department",""),"is_active":row.get("active",True)})
            people[row["id"]]=profile
            for value,label in AccountPermission.Addon.choices:
                if label in row.get("addons",[]):
                    AccountPermission.objects.get_or_create(account=profile,addon=value)
        collections={f"{group}/{k}":v for group,rows in
                     (("campus",initial["campus"]),("operations",initial["operations"]),("register",initial["registers"]))
                     for k,v in rows.items()}
        WorkspaceState.objects.bulk_create([WorkspaceState(collection=k,records=v) for k,v in collections.items() if isinstance(v,list)]
                                          +[WorkspaceState(collection="evidence",records=initial["evidence"]),
                                            WorkspaceState(collection="meta"),WorkspaceState(collection="demo-fixtures")])
        PlannerBook.objects.create(boards=initial["operations"]["timetables"],lessons=initial["operations"]["schedule"])
        clubs={}
        for row in initial["campus"].get("clubs",[]):
            club=WorkspaceClub.objects.create(source_key=row["id"],name=row["name"],short_code=row["id"],
                  department=row.get("department",""),description=row.get("focus",""))
            clubs[row["id"]]=club
            if row.get("ownerId") in people:
                WorkspaceClubRole.objects.get_or_create(club=club,account=people[row["ownerId"]],defaults={"designation":"Student Club Head"})
        roster={p["id"]:p for p in initial["campus"]["accounts"]}
        for row in initial["registers"].get("activities-approvals",[]):
            club=clubs.get(row.get("clubId"))
            if not club:
                WorkspaceActivity.objects.create(source_key=row["id"],data=row)
                continue
            if row.get("coordinatorId") in people:
                WorkspaceClubRole.objects.get_or_create(club=club,account=people[row["coordinatorId"]],defaults={"designation":"Faculty Coordinator"})
            if not all(row.get(k) for k in ("date","start","end")):
                continue
            completion=row.get("completion") or {}
            event=WorkspaceClubEvent.objects.create(source_key=row["id"],club=club,creator=people.get(row.get("ownerId")),
                date=date.fromisoformat(row["date"]),status="COMPLETED" if completion.get("status")=="Verified" else STATUS.get(row.get("status"),"DRAFT"),
                details={"title":row["title"],"short_description":row.get("notes",""),"full_description":row.get("objectives",""),
                         "venue_name":row.get("venue","Campus"),"room_number":row.get("venue","Campus"),
                         "start_time":row["start"],"end_time":row["end"],"expected_participants":row.get("expected",30)})
            if completion.get("status")=="Verified":
                for person in completion.get("participants",[]):
                    registration=roster.get(person,{}).get("prn")
                    if registration and person in people:
                        WorkspaceClubAttendance.objects.get_or_create(event=event,prn=registration,defaults={
                            "student":people[person],"role":"ORGANIZER" if row.get("ownerId")==person else "ATTENDEE","status":"PRESENT"})
        self.stdout.write(self.style.SUCCESS(f"Initialized {len(people)} fictional Django accounts and two timetable samples."))
