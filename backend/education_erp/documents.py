import base64
import binascii
import io
import zipfile

from django.http import HttpResponse

from apps.students.models import WorkspaceDocument
from education_erp.api import check, key

MIMES = {
    "pdf":"application/pdf", "png":"image/png", "jpg":"image/jpeg", "jpeg":"image/jpeg",
    "ppt":"application/vnd.ms-powerpoint", "pptx":"application/vnd.openxmlformats-officedocument.presentationml.presentation",
}


def store_document(profile, file, allowed, limit=3):
    check(isinstance(file,dict),"Choose a file.")
    name = key(file.get("name"))
    ext = name.rpartition(".")[2].lower()
    check(ext in allowed and name and not any(c in name for c in ("/","\\","\x00")) and len(name)<=200, "Unsupported file extension.")
    encoded = file.get("base64")
    check(isinstance(encoded,str) and len(encoded) <= ((limit*1024*1024+2)//3)*4, f"Files must be at most {limit} MB.",413)
    try:
        content = base64.b64decode(encoded,validate=True)
    except (ValueError,binascii.Error):
        check(False,"Invalid file.")
    check(content and len(content)<=limit*1024*1024,f"Files must be at most {limit} MB.",413)
    valid = {
        "pdf": content.startswith(b"%PDF-"), "jpg": content.startswith(b"\xff\xd8\xff"),
        "jpeg": content.startswith(b"\xff\xd8\xff"), "png": content.startswith(b"\x89PNG\r\n\x1a\n"),
        "ppt": content.startswith(bytes.fromhex("d0cf11e0a1b11ae1")),
    }.get(ext, False)
    if ext == "pptx":
        try:
            with zipfile.ZipFile(io.BytesIO(content)) as archive:
                valid = "ppt/presentation.xml" in archive.namelist() and "[Content_Types].xml" in archive.namelist()
        except zipfile.BadZipFile:
            valid = False
    if ext == "ppt" and valid:
        from apps.academics.presentation import legacy_stream
        try:
            valid = bool(legacy_stream(content))
        except (OSError, ValueError):
            valid = False
    check(valid,"File contents do not match the selected format.")
    check(file.get("mime") in (None,"","application/octet-stream",MIMES[ext]),"The file type must match its extension.")
    return WorkspaceDocument.objects.create(owner=profile,name=name,mime=MIMES[ext],content=content)


def respond(document, as_json=False):
    check(document, "File unavailable.",404)
    if as_json:
        return {"name":document.name,"mime":document.mime,"base64":base64.b64encode(document.content).decode()}
    response=HttpResponse(bytes(document.content),content_type=document.mime)
    response["X-Content-Type-Options"]="nosniff"
    response["Cache-Control"]="private, no-store"
    return response
