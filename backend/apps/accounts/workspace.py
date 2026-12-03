from django.conf import settings
from django.contrib.auth import authenticate, get_user_model, login, logout
from django.db import transaction
from django.middleware.csrf import get_token
from django.utils import timezone
from django.views.decorators.cache import never_cache

from apps.accounts.models import AccountPermission, AccountProfile, AuditEvent
from education_erp.api import actor_data, can_inspect_schema, check, demo_switcher, endpoint, is_admin, key, permit


def demo_accounts():
    return AccountProfile.objects.filter(
        is_active=True, user__is_active=True, user__is_staff=False, user__is_superuser=False,
    ).select_related("user").prefetch_related("permission_addons")


@never_cache
@endpoint("GET", "POST", authenticated=False)
def session(request, profile, body):
    enabled = demo_switcher(request)
    check(not settings.WADIA_HOSTED_DEMO or enabled, "The test database has not been initialized.", 503)
    if request.session.get("wadia_demo_account") and not enabled:
        logout(request)
    if request.method == "POST":
        if body.get("logout"):
            logout(request)
        elif "demoAccount" in body:
            permit(enabled)
            selected = demo_accounts().filter(user__username=key(body["demoAccount"])).first()
            check(selected, "This demo account is unavailable.", 404)
            login(request, selected.user, backend="django.contrib.auth.backends.ModelBackend")
            request.session["wadia_demo_account"] = True
        else:
            permit(not settings.WADIA_HOSTED_DEMO)
            user = authenticate(request, username=key(body.get("username")), password=body.get("password"))
            check(user and getattr(user, "erp_profile", None) and user.erp_profile.is_active, "Invalid account or password.", 401)
            login(request, user)
            request.session.pop("wadia_demo_account", None)
    profile = getattr(request.user, "erp_profile", None)
    return {
        "account": actor_data(profile) if profile and profile.is_active and
        (not settings.WADIA_HOSTED_DEMO or request.session.get("wadia_demo_account")) else None,
        "csrf": get_token(request),
        "demoMode": enabled,
        "canInspectSchema": can_inspect_schema(profile),
        "demoAccounts": [actor_data(account) for account in demo_accounts()] if enabled else [],
    }


def write_audit(profile, action, area, target, before=None, after=None):
    return AuditEvent.objects.create(actor=profile, action=action, area=area, target=str(target)[:160],
                                     occurred_at=timezone.now(), before=before, after=after)


@transaction.atomic
def save_account(profile, row):
    permit(is_admin(profile))
    username = key(row.get("id"))
    role = {"Super Admin": "super_admin", "System Admin": "system_admin", "Faculty": "faculty", "Student": "student"}.get(row.get("role"))
    check(username and len(username) <= 150 and role and key(row.get("name")), "Enter valid account details.")
    user, created = get_user_model().objects.get_or_create(username=username)
    if created:
        user.set_unusable_password()
        user.save(update_fields=["password"])
    stored = AccountProfile.objects.filter(user=user).first()
    check(not stored or stored.role == role, "Account type cannot be changed.")
    active = row.get("active") is True
    check(user != profile.user or active, "Keep your account active.")
    current, _ = AccountProfile.objects.update_or_create(user=user, defaults={
        "display_name": row["name"], "role": role, "is_active": active,
        "workspace_department": key(row.get("department")),
    })
    permitted = {
        "super_admin": {"iqac", "principal"},
        "system_admin": set(),
        "faculty": {"hod", "parent_teacher", "class_teacher", "faculty_coordinator"},
        "student": {"club_authority"},
    }[role]
    addon_map = {label: value for value, label in AccountPermission.Addon.choices}
    selected = {addon_map[item] for item in row.get("addons", []) if item in addon_map}
    check(selected <= permitted, "Invalid permissions for this account type.")
    current.permission_addons.exclude(addon__in=selected).delete()
    for addon in selected:
        AccountPermission.objects.get_or_create(account=current, addon=addon)
    write_audit(profile, "Updated account" if stored else "Created account", "Accounts", username,
                actor_data(stored) if stored else None, actor_data(current))
    return current
