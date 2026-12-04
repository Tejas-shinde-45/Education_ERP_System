from django.contrib.auth import get_user_model
from django.test import TestCase

from apps.accounts.models import AccountPermission, AccountProfile
from apps.quality.models import WorkspaceState
from apps.students.models import ProfileCorrection, WorkspaceStudentProfile


class ProfileChangeTests(TestCase):
    base_url = "/api/workspace/profile/learner"

    def setUp(self):
        self.student = self.account("learner", "student")
        self.teacher = self.account("assigned", "faculty")
        self.other = self.account("other", "faculty")
        self.admin = self.account("admin", "super_admin")
        for teacher in (self.teacher, self.other):
            AccountPermission.objects.create(account=teacher, addon="parent_teacher")
        WorkspaceState.objects.create(collection="campus/mentors", records=[
            {"studentId": "learner", "facultyId": "assigned", "active": True},
        ])

    def account(self, username, role):
        user = get_user_model().objects.create_user(username=username)
        return AccountProfile.objects.create(user=user, role=role, display_name=username)

    def post(self, profile, endpoint, data):
        self.client.force_login(profile.user)
        return self.client.post(f"{self.base_url}/{endpoint}", data, content_type="application/json")

    def test_initial_entry_and_assigned_teacher_correction(self):
        values = {"Personal email": "learner@example.test", "Mobile number": "1234567890"}
        self.assertEqual(self.post(self.student, "identity", {"values": values}).status_code, 200)
        self.assertEqual(self.post(self.student, "identity", {"values": values}).status_code, 409)
        profile = self.client.get(self.base_url).json()
        self.assertIn("identity", profile["lockedSections"])
        self.assertGreater(profile["completion"]["completed"], 0)
        self.assertNotIn("Mobile number", [item["label"] for item in profile["completion"]["missing"]])

        values["Mobile number"] = "9876543210"
        self.assertEqual(self.post(self.teacher, "identity", {"values": values}).status_code, 403)
        request = {"section": "identity", "field": "Mobile number", "proposed": values["Mobile number"],
                   "details": "Please correct my mobile number."}
        self.assertEqual(self.post(self.student, "change-request", request).status_code, 200)
        self.assertEqual(self.post(self.student, "change-request", request).status_code, 409)
        for account in (self.other, self.admin, self.student):
            self.assertIn(self.post(account, "identity", {"values": values}).status_code, (403, 409))
        self.assertEqual(self.post(self.teacher, "identity", {"values": values}).status_code, 403)
        item = self.client.get("/api/workspace/profile-change-requests").json()["requests"][0]
        self.assertEqual(item["current"], "1234567890")
        self.assertEqual(self.post(self.teacher, "change-request", {
            "id": item["id"], "decision": "Needs information", "note": "Please confirm the number."
        }).status_code, 200)
        self.assertEqual(self.post(self.student, "change-request", {"id": item["id"], "reply": "Confirmed."}).status_code, 200)
        self.assertEqual(self.post(self.teacher, "identity", {"values": {"Mobile number": values["Mobile number"]}}).status_code, 200)
        self.assertEqual(self.post(self.teacher, "change-request", {"id": item["id"], "decision": "Resolved"}).status_code, 200)
        self.assertEqual(self.post(self.teacher, "identity", {"values": values}).status_code, 403)
        stored = WorkspaceStudentProfile.objects.get(account=self.student).sections
        self.assertEqual(stored["identity"]["Mobile number"], "9876543210")
        self.assertEqual(stored["changeRequests"][0]["status"], "Resolved")
        self.assertEqual(ProfileCorrection.objects.get().changes["Mobile number"]["before"], "1234567890")
        self.client.force_login(self.student.user)
        self.assertEqual(self.client.get("/api/workspace/profile-request-notifications").json()[0]["status"], "Resolved")

    def test_draft_does_not_count_or_lock_until_submitted(self):
        values = {"Mobile number": "1234567890"}
        self.assertEqual(self.post(self.student, "identity", {"values": values, "draft": True}).status_code, 200)
        profile = self.client.get(self.base_url).json()
        self.assertEqual(profile["drafts"]["identity"], values)
        self.assertIn("Mobile number", [item["label"] for item in profile["completion"]["missing"]])
        self.assertNotIn("identity", profile["lockedSections"])
        values["Personal email"] = "learner@example.test"
        self.assertEqual(self.post(self.student, "identity", {"values": values}).status_code, 200)
        profile = self.client.get(self.base_url).json()
        self.assertEqual(profile["drafts"], {})
        self.assertIn("identity", profile["lockedSections"])
