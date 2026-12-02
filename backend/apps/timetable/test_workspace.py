from copy import deepcopy

from django.contrib.auth import get_user_model
from django.test import TestCase

from apps.accounts.models import AccountProfile
from apps.quality.models import WorkspaceState
from apps.timetable.models import PlannerBook

BASE="/api/workspace/"


class PlannerMigrationTests(TestCase):
    def setUp(self):
        user=get_user_model().objects.create_user(username="planner",password="verification-pass")
        AccountProfile.objects.create(user=user,display_name="Planner",role="super_admin")
        board={"id":"sample-TE","name":"Sample","department":"Engineering","term":"Fall 2026",
               "days":["Monday"],"divisions":["TE-I","TE-II"],
               "periods":[{"start":"08:00","end":"09:00"},{"start":"09:00","end":"10:00","label":"Break"},
                          {"start":"10:00","end":"14:00"}],"subjects":[]}
        PlannerBook.objects.create(boards=[board])
        WorkspaceState.objects.create(collection="meta")
        self.lesson={"id":"lecture","boardId":"sample-TE","department":"Engineering","term":"Fall 2026",
                     "day":"Monday","cohort":"TE-I","course":"Design","start":"10:00","end":"12:00","room":"L1",
                     "instructor":"Faculty A","kind":"Practical"}

    def test_session_and_persistence(self):
        self.assertEqual(self.client.get(BASE+"state").status_code,403)
        self.assertTrue(self.client.login(username="planner",password="verification-pass"))
        response=self.client.post(BASE+"state",{"revision":0,"changes":{"operations/schedule":[self.lesson]}},content_type="application/json")
        self.assertEqual(response.status_code,200,response.content)
        restored=self.client.get(BASE+"state").json()
        self.assertEqual(restored["data"]["operations"]["schedule"],[self.lesson])
        stale=self.client.post(BASE+"state",{"revision":0,"changes":{"operations/schedule":[]}},content_type="application/json")
        self.assertEqual(stale.status_code,409)

    def test_conflict_does_not_replace_existing_plan(self):
        self.client.login(username="planner",password="verification-pass")
        book=PlannerBook.objects.get()
        book.lessons=[self.lesson]
        book.save()
        duplicate=deepcopy(self.lesson)
        duplicate.update({"id":"other","cohort":"TE-II"})
        response=self.client.post(BASE+"state",{"revision":0,"changes":{"operations/schedule":[self.lesson,duplicate]}},
                                  content_type="application/json")
        self.assertEqual(response.status_code,409,response.content)
        self.assertIn("Room conflict",response.json()["error"])
        self.assertEqual(PlannerBook.objects.get().lessons,[self.lesson])
