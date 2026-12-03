from django.contrib.auth import get_user_model
from django.test import Client, TestCase, override_settings

from apps.accounts.models import AccountProfile
from apps.quality.models import WorkspaceState


@override_settings(DEBUG=True, WADIA_DEMO_ACCOUNT_SWITCHER=True)
class DemoSwitcherTests(TestCase):
    url = "/api/workspace/session"

    def setUp(self):
        for username, role in (("admin", "super_admin"), ("learner", "student")):
            user = get_user_model().objects.create_user(username=username)
            AccountProfile.objects.create(user=user, display_name=username, role=role)
        staff = get_user_model().objects.create_user(username="staff", is_staff=True)
        AccountProfile.objects.create(user=staff, display_name="Staff", role="super_admin")

    def test_switches_session_without_password_and_still_requires_csrf(self):
        client = Client(enforce_csrf_checks=True, HTTP_HOST="localhost:5173")
        start = client.get(self.url).json()
        self.assertEqual({a["id"] for a in start["demoAccounts"]}, {"admin", "learner"})
        self.assertEqual(client.post(self.url, {"demoAccount": "admin"}, content_type="application/json").status_code, 403)
        first = client.post(self.url, {"demoAccount": "admin"}, content_type="application/json", HTTP_X_CSRFTOKEN=start["csrf"])
        self.assertEqual(first.json()["account"]["role"], "Super Admin")
        second = client.post(self.url, {"demoAccount": "learner"}, content_type="application/json",
                             HTTP_X_CSRFTOKEN=first.json()["csrf"])
        self.assertEqual(second.json()["account"]["role"], "Student")
        self.assertEqual(client.get(self.url).json()["account"]["id"], "learner")
        self.assertEqual(client.get("/api/workspace/audit").status_code, 403)

    def test_staff_and_remote_requests_cannot_use_switcher(self):
        client = Client(HTTP_HOST="localhost")
        self.assertEqual(client.post(self.url, {"demoAccount": "staff"}, content_type="application/json").status_code, 404)
        response = client.post(self.url, {"demoAccount": "admin"}, content_type="application/json", REMOTE_ADDR="192.0.2.4")
        self.assertEqual(response.status_code, 403)
        self.assertEqual(client.get(self.url, REMOTE_ADDR="192.0.2.4").json()["demoAccounts"], [])

    def test_disabling_switcher_invalidates_demo_sessions(self):
        client = Client(HTTP_HOST="localhost")
        self.assertEqual(client.post(self.url, {"demoAccount": "admin"}, content_type="application/json").status_code, 200)
        with override_settings(WADIA_DEMO_ACCOUNT_SWITCHER=False):
            self.assertEqual(client.get("/api/workspace/audit").status_code, 403)
            self.assertIsNone(client.get(self.url).json()["account"])


@override_settings(DEBUG=False, WADIA_HOSTED_DEMO=True)
class HostedDemoSwitcherTests(TestCase):
    url = "/api/workspace/session"

    def test_passwordless_switching_requires_a_fictional_demo_database(self):
        for username, role in (("admin", "super_admin"), ("learner", "student")):
            user = get_user_model().objects.create_user(username=username)
            AccountProfile.objects.create(user=user, display_name=username, role=role)
        client = Client(HTTP_HOST="localhost")

        def submit(body):
            return client.post(self.url, body, content_type="application/json", secure=True)

        self.assertEqual(client.get(self.url, secure=True).status_code, 503)
        self.assertEqual(submit({"demoAccount": "admin"}).status_code, 503)
        WorkspaceState.objects.create(collection="demo-fixtures")
        self.assertTrue(client.get(self.url, secure=True).json()["demoMode"])
        self.assertEqual(submit({"demoAccount": "admin"}).json()["account"]["role"], "Super Admin")
        self.assertEqual(client.get("/api/workspace/audit", secure=True).status_code, 200)
        self.assertEqual(submit({"demoAccount": "learner"}).json()["account"]["role"], "Student")
        self.assertEqual(client.get("/api/workspace/audit", secure=True).status_code, 403)
        self.assertEqual(client.get(self.url, secure=True).json()["account"]["id"], "learner")
        with override_settings(WADIA_HOSTED_DEMO=False):
            self.assertIsNone(client.get(self.url, secure=True).json()["account"])
