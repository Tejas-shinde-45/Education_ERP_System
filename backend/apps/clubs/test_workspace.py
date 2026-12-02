from django.contrib.auth import get_user_model
from django.test import TestCase

from apps.accounts.models import AccountPermission, AccountProfile

BASE="/api/workspace/"


class ClubMigrationTests(TestCase):
    def add(self, username, role, department=""):
        user=get_user_model().objects.create_user(username=username,password="verification-pass")
        return AccountProfile.objects.create(user=user,display_name=username,role=role,workspace_department=department)

    def test_create_stays_admin_and_hod_only(self):
        student=self.add("student","student","Engineering")
        AccountPermission.objects.create(account=student,addon="club_authority")
        self.client.force_login(student.user)
        payload={"name":"Robotics","short_code":"ROB"}
        self.assertEqual(self.client.post(BASE+"clubs/catalog",payload,content_type="application/json").status_code,403)
        hod=self.add("hod","faculty","Engineering")
        AccountPermission.objects.create(account=hod,addon="hod")
        self.client.force_login(hod.user)
        response=self.client.post(BASE+"clubs/catalog",payload,content_type="application/json")
        self.assertEqual(response.status_code,200,response.content)
        self.assertEqual(response.json()["department"],"Engineering")
