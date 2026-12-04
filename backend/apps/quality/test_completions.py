from django.contrib.auth import get_user_model
from django.test import TestCase

from apps.accounts.models import AccountProfile


class CompletionTrackerTests(TestCase):
    url = "/api/workspace/completions"

    def login_as(self, role):
        user = get_user_model().objects.create_user(username=role)
        AccountProfile.objects.create(user=user, role=role, display_name=role)
        self.client.force_login(user)

    def test_admin_tracker_enforces_acceptance_and_revision(self):
        self.login_as("system_admin")
        item = {"module": "Student profile", "submodule": "Change requests", "title": "=Validate guardian workflow",
                "description": "Check that assigned staff review the request.", "kind": "gap", "status": "planned",
                "priority": "high", "checklist": [{"text": "Verify with an assigned Parent-Teacher", "done": False}]}
        created = self.client.post(self.url, item, content_type="application/json")
        self.assertEqual(created.status_code, 200)
        recorded = created.json()
        self.assertEqual(self.client.get(self.url + "?kind=idea").json()["items"], [])
        self.assertEqual(self.client.get(self.url).json()["modules"][0]["remaining"], 1)
        saved = {**item, "id": recorded["id"], "revision": recorded["revision"], "status": "done",
                 "environment": "local", "verification": "Completed with a test account."}
        self.assertEqual(self.client.post(self.url, saved, content_type="application/json").status_code, 400)
        saved["checklist"][0]["done"] = True
        self.assertEqual(self.client.post(self.url, saved, content_type="application/json").status_code, 200)
        self.assertEqual(self.client.post(self.url, saved, content_type="application/json").status_code, 409)
        listing = self.client.get(self.url + "?environment=local&status=done").json()
        self.assertEqual(listing["total"], 1)
        self.assertEqual(listing["modules"][0]["verified"], 1)
        export = self.client.get(self.url + "/export?status=done")
        csv = b"".join(export.streaming_content).decode()
        self.assertIn("'=Validate guardian workflow", csv)
        self.assertIn("[x] Verify with an assigned Parent-Teacher", csv)

    def test_student_cannot_read_or_write_planning_records(self):
        self.login_as("student")
        self.assertEqual(self.client.get(self.url).status_code, 403)
        self.assertEqual(self.client.get(self.url + "/export").status_code, 403)
        self.assertEqual(self.client.post(self.url, {}, content_type="application/json").status_code, 403)
