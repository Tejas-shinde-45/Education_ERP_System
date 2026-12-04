"""Shared session and JSON helpers for the Wadia React workspace."""
import json
from functools import wraps
from urllib.parse import urlsplit

from django.conf import settings
from django.http import JsonResponse
from django.views.decorators.http import require_http_methods


class APIError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def check(condition, message, status=400):
    if not condition:
        raise APIError(message, status)


def permit(condition):
    check(condition, "This account cannot perform that action.", 403)


def hosted_demo_ready():
    from apps.quality.models import WorkspaceState

    return WorkspaceState.objects.filter(pk="demo-fixtures").exists()


def demo_switcher(request):
    if settings.WADIA_HOSTED_DEMO:
        return hosted_demo_ready()
    return (
        settings.DEBUG and settings.WADIA_DEMO_ACCOUNT_SWITCHER
        and request.META.get("REMOTE_ADDR") in ("127.0.0.1", "::1", "::ffff:127.0.0.1")
        and urlsplit("//" + request.get_host()).hostname in {"localhost", "127.0.0.1", "::1"}
    )


def actor(request):
    if settings.WADIA_HOSTED_DEMO:
        permit(request.session.get("wadia_demo_account") and demo_switcher(request))
    elif request.session.get("wadia_demo_account"):
        permit(demo_switcher(request))
    profile = getattr(request.user, "erp_profile", None)
    permit(request.user.is_authenticated and request.user.is_active and profile and profile.is_active)
    return profile


def is_admin(profile):
    return profile.role == "super_admin"


def can_inspect_schema(profile):
    return bool(profile and profile.is_active and profile.user.is_active
                and profile.role in {"super_admin", "system_admin"} and not settings.WADIA_HOSTED_DEMO)


def has(profile, addon):
    return profile.permission_addons.filter(addon=addon).exists()


def actor_data(profile):
    return {
        "id": profile.user.username,
        "name": profile.display_name,
        "role": profile.get_role_display(),
        "department": profile.workspace_department,
        "active": profile.is_active,
        "addons": [item.get_addon_display() for item in profile.permission_addons.all()],
    }


def endpoint(*methods, authenticated=True):
    def wrap(handler):
        @require_http_methods(methods)
        @wraps(handler)
        def view(request, *args, **kwargs):
            try:
                profile = actor(request) if authenticated else None
                body = json.loads(request.body) if request.body else {}
                check(isinstance(body, dict), "Send a JSON object.")
                result = handler(request, profile, body, *args, **kwargs)
                return result if hasattr(result, "status_code") else JsonResponse(result, safe=isinstance(result, dict))
            except APIError as error:
                return JsonResponse({"error": str(error)}, status=error.status)
            except (json.JSONDecodeError, UnicodeDecodeError):
                return JsonResponse({"error": "Invalid JSON."}, status=400)
        return view
    return wrap


def key(value):
    return str(value or "").strip()


def prn(value):
    return "".join(key(value).split()).upper()
