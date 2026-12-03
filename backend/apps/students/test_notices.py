from datetime import datetime, timezone
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import TestCase

from apps.accounts.models import AccountProfile
from apps.students.models import StudentUpdate


class NoticeExpiryTests(TestCase):
    route = "/api/workspace/notices"

    def setUp(self):
        users = get_user_model().objects
        self.admin = users.create_user(username="notice-admin")
        self.student = users.create_user(username="notice-student")
        AccountProfile.objects.create(user=self.admin, role="super_admin", display_name="Administrator")
        AccountProfile.objects.create(user=self.student, role="student", display_name="Student")

    def test_expiry_is_inclusive_in_campus_time(self):
        self.client.force_login(self.admin)
        before_midnight = datetime(2026, 12, 3, 18, 29, 59, tzinfo=timezone.utc)
        at_midnight = datetime(2026, 12, 3, 18, 30, tzinfo=timezone.utc)
        notice = {"title": "Booking reminder", "category": "General", "priority": "Urgent"}
        with patch("django.utils.timezone.now", return_value=before_midnight):
            self.assertEqual(self.client.post(self.route, {**notice, "expiresOn": "2026-12-02"}, content_type="application/json").status_code, 400)
            self.assertEqual(self.client.post(self.route, {**notice, "expiresOn": "2026-12-03"}, content_type="application/json").status_code, 200)
            self.assertEqual(self.client.post(self.route, {**notice, "title": "Standing notice"}, content_type="application/json").status_code, 200)
            self.client.force_login(self.student)
            listing = {row["title"]: row for row in self.client.get(self.route).json()}
            notice_id = listing["Booking reminder"]["id"]
            self.assertEqual(listing["Booking reminder"]["expiresOn"], "2026-12-03")
        with patch("django.utils.timezone.now", return_value=at_midnight):
            self.assertEqual([row["title"] for row in self.client.get(self.route).json()], ["Standing notice"])
            receipt = self.client.post("/api/workspace/receipt", {"id": notice_id, "read": True}, content_type="application/json")
            self.assertEqual(receipt.status_code, 403)
        self.assertTrue(StudentUpdate.objects.filter(pk=notice_id).exists())
