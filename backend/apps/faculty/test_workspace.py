from base64 import b64encode

from django.contrib.auth import get_user_model
from django.test import TestCase

from apps.accounts.models import AccountProfile


class FacultyPortfolioTests(TestCase):
    route = "/api/workspace/faculty-portfolio"

    def account(self, username, role):
        user = get_user_model().objects.create_user(username=username)
        AccountProfile.objects.create(user=user, role=role, display_name=username)
        return user

    def test_evidence_and_files_are_scoped_to_the_owner(self):
        owner = self.account("faculty-owner", "faculty")
        colleague = self.account("faculty-other", "faculty")
        student = self.account("learner", "student")
        self.client.force_login(owner)
        body = {
            "action": "evidence", "category": "grant", "title": "Research project",
            "date": "2026-10-01", "details": {"Funding agency": "University"},
            "file": {"name": "grant.pdf", "base64": b64encode(b"%PDF-1.4 test").decode()},
        }
        saved = self.client.post(self.route, body, content_type="application/json")
        self.assertEqual(saved.status_code, 200)
        entry = self.client.get(self.route).json()["entries"][0]
        url = "/api/workspace/file/" + entry["file"]
        self.assertEqual(self.client.get(url).json()["name"], "grant.pdf")

        self.client.force_login(colleague)
        self.assertEqual(self.client.get(self.route).json()["entries"], [])
        self.assertEqual(self.client.get(url).status_code, 403)
        change = self.client.post(self.route, {**body, "id": entry["id"]}, content_type="application/json")
        self.assertEqual(change.status_code, 404)

        self.client.force_login(student)
        self.assertEqual(self.client.get(self.route).status_code, 403)

        self.client.force_login(owner)
        deleted = self.client.post(self.route, {"action": "delete", "id": entry["id"]}, content_type="application/json")
        self.assertEqual(deleted.status_code, 200)
        self.assertEqual(self.client.get(url).status_code, 404)
