import io
import os
import re
import zipfile

from django.db import transaction

from apps.academics.models import MaterialAccess, StudyMaterial
from apps.accounts.models import AccountProfile
from apps.quality.workspace import collection, subjects_for
from apps.students.workspace import identity, learner
from education_erp.api import check, endpoint, has, is_admin, key, permit
from education_erp.documents import respond, store_document

CATEGORIES = {"LECTURE_NOTES","PPT_SLIDES","LAB_MANUAL","QUESTION_BANK","REFERENCE"}
ACADEMIC_YEAR = os.environ.get("EDUCATION_ACADEMIC_YEAR", "2025–26")
SEMESTER_PARITY = 0 if os.environ.get("EDUCATION_SEMESTER_PARITY") == "even" else 1


def session_state(course):
    return (course.get("academic_year") or course.get("year") or ACADEMIC_YEAR, int(course.get("semester") or (1 if SEMESTER_PARITY else 2)))


def reviewers(profile, course):
    return is_admin(profile) or has(profile,"hod") and profile.workspace_department==course.get("department")


def teaching(profile, course):
    explicit=course.get("allocations")
    if explicit is not None:
        return [(row["division"],row.get("lab_batch")) for row in explicit
                if row.get("faculty_id")==profile.user.username and row.get("is_active",True)]
    if course.get("facultyId")!=profile.user.username:
        return []
    return list({((identity(p).get("Division") or "A"),None) for k in course.get("studentIds",[]) if (p:=learner(k))}) or [("A",None)]


def enrollment(profile, course):
    if profile.role!="student":
        return None
    explicit=course.get("enrollments")
    if explicit is not None:
        row=next((r for r in explicit if r.get("student_id")==profile.user.username and r.get("status")!="DROPPED"),None)
        return (row["division"],row.get("lab_batch")) if row else None
    if profile.user.username not in course.get("studentIds",[]):
        return None
    values=identity(profile)
    return values.get("Division") or "A", values.get("Lab sub-batch")


def can_read(profile,course):
    return reviewers(profile,course) or teaching(profile,course) or enrollment(profile,course)


def can_edit(profile,course,row):
    return profile.role=="faculty" and (profile.pk==row.owner_id or reviewers(profile,course))


def material_visible(profile,course,row):
    if row.deleted or not can_read(profile,course):
        return False
    if reviewers(profile,course) or row.owner_id==profile.pk:
        return True
    person=enrollment(profile,course)
    if person:
        division,batch=person
        return row.details.get("is_published") and any(d==division and (not group or group==batch) for d,group in row.divisions)
    return row.details.get("is_published") and any(d==wanted and (not b or not group or b==group)
            for d,b in teaching(profile,course) for wanted,group in row.divisions)


def info(profile,course,row):
    activity=MaterialAccess.objects.filter(material=row,student=profile).first()
    doc=row.document
    return {**row.details,"id":str(row.pk),"subject_id":row.course_key,"uploaded_by_name":row.owner.display_name,
            "target_divisions":sorted({d for d,_ in row.divisions}),"can_manage":can_edit(profile,course,row),
            "file_type":doc.name.rsplit(".",1)[1].upper(),"original_file_name":doc.name,"file_size_bytes":len(doc.content),
            "view_count":row.views,"download_count":row.downloads,"created_at":row.created_at.isoformat(),
            "is_viewed":bool(activity and activity.viewed),"is_bookmarked":bool(activity and activity.bookmarked)}


def rows(course):
    return StudyMaterial.objects.filter(course_key=course["id"],deleted=False).select_related("owner","document").order_by("-created_at")


def metadata(data):
    title=key(data.get("title"))
    unit=data.get("unit_number")
    check(title and len(title)<=160 and type(unit)==int and 0<=unit<=6 and data.get("category") in CATEGORIES,"Enter a valid title, unit and category.")
    return {"title":title,"unit_number":unit,"category":data["category"],"description":key(data.get("description"))[:1500],
            "is_published":data.get("is_published") is not False}


@endpoint("GET")
def subjects(request,profile,body):
    year=ACADEMIC_YEAR
    all_courses=collection("campus/courses")
    results=[]
    for course in all_courses:
        if not can_read(profile,course) or session_state(course)[0]!=year or session_state(course)[1]%2!=SEMESTER_PARITY:
            continue
        code,_,name=course["title"].partition(" · ")
        name=name or course["title"]
        assigned=teaching(profile,course)
        section=enrollment(profile,course)
        alloc=course.get("allocations") or [{"faculty_id":course.get("facultyId"),"division":section[0] if section else None}]
        staff_ids={r.get("faculty_id") for r in alloc if r.get("is_active",True) and
                   (not section or r.get("division")==section[0] and (not r.get("lab_batch") or r.get("lab_batch")==section[1]))}
        staff=list(AccountProfile.objects.filter(user__username__in=staff_ids,is_active=True).values_list("display_name",flat=True))
        results.append({
            **course,"code":course.get("code") or code,"name":course.get("name") or name,
            "course_type":course.get("course_type") or ("LAB" if re.search(r"\b(lab|laboratory)\b",name,re.I) else "THEORY"),
            "semester":session_state(course)[1],"faculty":staff,
            "divisions":[section[0]] if section else sorted({d for d,_ in assigned}),
            "uploadDivisions":sorted({d for d,_ in assigned}),
            "materialCount":sum(material_visible(profile,course,row) for row in rows(course)),
        })
    return {"academicYear":year,"semesterLabel":"Odd semesters" if SEMESTER_PARITY else "Even semesters","subjects":results}


def course_for(course_id):
    course=next((item for item in collection("campus/courses") if item["id"]==course_id),None)
    check(course and session_state(course)[0]==ACADEMIC_YEAR and session_state(course)[1]%2==SEMESTER_PARITY,"Subject unavailable.",404)
    return course


@endpoint("GET","POST")
@transaction.atomic
def materials(request,profile,body,course_id):
    course=course_for(course_id)
    permit(can_read(profile,course))
    if request.method=="GET":
        return sorted([info(profile,course,row) for row in rows(course) if material_visible(profile,course,row)],
                      key=lambda row:row["unit_number"])
    divisions=body.get("target_divisions")
    assigned=teaching(profile,course)
    permit(profile.role=="faculty" and isinstance(divisions,list) and divisions and set(divisions)<={d for d,_ in assigned})
    details=metadata(body)
    document=store_document(profile,body.get("file"),{"pdf","ppt","pptx"},25)
    row=StudyMaterial.objects.create(owner=profile,course_key=course_id,document=document,details=details,
                                     divisions=[(d,b) for d,b in assigned if d in divisions])
    return {"id":str(row.pk)}


def preview(row):
    document=row.document
    if document.name.lower().endswith(".pdf"):
        return respond(document)
    if document.name.lower().endswith(".pptx"):
        with zipfile.ZipFile(io.BytesIO(document.content)) as archive:
            names=[entry for entry in archive.infolist()
                   if re.fullmatch(r"ppt/slides/slide\d+\.xml",entry.filename) and entry.file_size<=512*1024]
            names.sort(key=lambda entry:int(re.search(r"(\d+)\.xml",entry.filename)[1]))
            return {"type":"PPTX","slides":[archive.read(entry).decode("utf-8","replace") for entry in names[:60]]}
    from apps.academics.presentation import legacy_slides
    return {"type":"PPT","slides":legacy_slides(document.content)}


@endpoint("GET","POST")
@transaction.atomic
def material(request,profile,body,material_id,action):
    row=StudyMaterial.objects.select_for_update().filter(pk=material_id,deleted=False).first()
    check(row,"Material unavailable.",404)
    course=course_for(row.course_key)
    permit(material_visible(profile,course,row))
    if request.method=="POST":
        if action=="bookmark":
            permit(profile.role=="student")
            entry,_=MaterialAccess.objects.get_or_create(student=profile,material=row)
            entry.bookmarked=body.get("bookmark") is True
            entry.save(update_fields=["bookmarked"])
        else:
            permit(can_edit(profile,course,row))
            if action=="edit":
                row.details=metadata(body)
            elif action=="delete":
                row.deleted=True
            else:
                check(False,"Invalid material action.",404)
            row.save()
        return {}
    check(action in ("download","preview"),"Invalid material action.",404)
    if profile.role=="student":
        entry,_=MaterialAccess.objects.get_or_create(student=profile,material=row)
        if not entry.viewed:
            row.views+=1
        entry.viewed=True
        entry.save(update_fields=["viewed"])
        row.downloads+=int(action=="download")
        row.save(update_fields=["views","downloads"])
    return preview(row) if action=="preview" else respond(row.document)
