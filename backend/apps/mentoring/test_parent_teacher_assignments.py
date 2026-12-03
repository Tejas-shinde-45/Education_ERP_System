from django.contrib.auth import get_user_model
from django.test import TestCase

from apps.accounts.models import AccountPermission, AccountProfile
from apps.quality.models import WorkspaceState


class ParentTeacherAssignmentTests(TestCase):
    def account(self, username, role):
        user = get_user_model().objects.create_user(username=username)
        return AccountProfile.objects.create(user=user, role=role, display_name=username)

    def test_bulk_assignment_is_super_admin_only_and_scopes_profile_access(self):
        admin = self.account("admin-assignment", "super_admin")
        system_admin = self.account("system-assignment", "system_admin")
        teacher = self.account("parent-assignment", "faculty")
        other = self.account("other-assignment", "faculty")
        AccountPermission.objects.create(account=teacher, addon="parent_teacher")
        students = [self.account("student-assignment-" + str(index), "student") for index in range(3)]
        WorkspaceState.objects.create(collection="campus/mentors")
        rows = [{"id": str(index), "facultyId": teacher.user.username, "studentId": student.user.username,
                 "year": "2026–27", "active": True, "assignmentType": "Parent-Teacher"}
                for index, student in enumerate(students[:2])]
        state = "/api/workspace/state"

        def save(records):
            revision = self.client.get(state).json()["revision"]
            return self.client.post(state, {"revision": revision, "changes": {"campus/mentors": records}},
                                    content_type="application/json")

        for profile in (teacher, system_admin):
            self.client.force_login(profile.user)
            self.assertEqual(save(rows).status_code, 403)
        self.client.force_login(admin.user)
        self.assertEqual(save([{**rows[0], "facultyId": other.user.username}]).status_code, 400)
        self.assertEqual(save(rows).status_code, 200)
        self.assertEqual(WorkspaceState.objects.get(pk="campus/mentors").records, rows)
        self.client.force_login(teacher.user)
        self.assertEqual(self.client.get(state).json()["data"]["campus"]["mentors"], rows)
        for index, student in enumerate(students):
            response = self.client.get("/api/workspace/profile/" + student.user.username)
            self.assertEqual(response.status_code, 200 if index < 2 else 403)
