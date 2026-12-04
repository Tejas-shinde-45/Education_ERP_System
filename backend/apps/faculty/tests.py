from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from apps.accounts.models import AccountProfile
from apps.academics.models import AcademicYear, Course, CourseSection, Department, Program, Term
from apps.faculty.models import CourseTeachingAssignment, FacultyProfile
from apps.timetable.models import Room, TimetableEntry


BASE = "/api/faculty/"


class FacultyApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.admin = self.account("faculty-admin", AccountProfile.Role.SUPER_ADMIN)
        self.faculty_account = self.account("faculty-a", AccountProfile.Role.FACULTY)
        self.second_faculty_account = self.account("faculty-b", AccountProfile.Role.FACULTY)
        self.student_account = self.account("faculty-student", AccountProfile.Role.STUDENT)
        self.client.force_login(self.admin.user)

        self.department = Department.objects.create(code="COMP", name="Computer Engineering")
        self.other_department = Department.objects.create(code="CIVIL", name="Civil Engineering")
        self.program = Program.objects.create(department=self.department, code="BE-COMP", name="B.E. Computer Engineering")
        self.year = AcademicYear.objects.create(label="2026-27", starts_on="2026-06-01", ends_on="2027-05-31")
        self.term = Term.objects.create(academic_year=self.year, name="Semester 1", semester_number=1)
        self.course = Course.objects.create(department=self.department, program=self.program, code="CS101", title="Programming")
        self.section = CourseSection.objects.create(course=self.course, term=self.term, section_code="A")
        self.faculty = FacultyProfile.objects.create(
            account=self.faculty_account, department=self.department,
            employee_number="FAC-001", designation="Assistant Professor",
        )
        self.second_faculty = FacultyProfile.objects.create(
            account=self.second_faculty_account, department=self.department,
            employee_number="FAC-002", designation="Associate Professor",
        )

    def account(self, username, role):
        user = get_user_model().objects.create_user(username=username, password="test-password")
        profile = AccountProfile.objects.create(user=user, display_name=username, role=role)
        return profile

    def post(self, url, payload):
        return self.client.post(url, payload, format="json")

    def assignment_payload(self, faculty=None, section=None, **values):
        payload = {
            "faculty": str((faculty or self.faculty).pk),
            "section": str((section or self.section).pk),
            "is_primary": True,
        }
        payload.update(values)
        return payload

    def test_profile_list_detail_create_update_search_and_deactivate(self):
        listing = self.client.get(BASE + "?search=FAC-001&department=" + str(self.department.pk) + "&page_size=1")
        self.assertEqual(listing.status_code, 200)
        self.assertEqual(listing.data["count"], 1)
        self.assertEqual(listing.data["results"][0]["account_name"], "faculty-a")
        detail = self.client.get(f"{BASE}{self.faculty.pk}/")
        self.assertEqual(detail.status_code, 200)
        self.assertEqual(detail.data["designation"], "Assistant Professor")

        created = self.post(BASE, {
            "account": str(self.account("faculty-c", AccountProfile.Role.FACULTY).pk),
            "department": str(self.department.pk),
            "employee_number": "FAC-003",
            "designation": "Lecturer",
            "is_active": True,
        })
        self.assertEqual(created.status_code, 201, created.data)
        changed = self.client.patch(f"{BASE}{created.data['id']}/", {"designation": "Senior Lecturer"}, format="json")
        self.assertEqual(changed.status_code, 200, changed.data)
        self.assertEqual(changed.data["designation"], "Senior Lecturer")

        deactivated = self.client.delete(f"{BASE}{created.data['id']}/")
        self.assertEqual(deactivated.status_code, 204)
        self.assertFalse(FacultyProfile.objects.get(pk=created.data["id"]).is_active)

    def test_profile_rejects_wrong_account_department_and_duplicate_employee_number(self):
        wrong_account = self.account("not-faculty", AccountProfile.Role.STUDENT)
        invalid = self.post(BASE, {
            "account": str(wrong_account.pk), "department": str(self.department.pk),
            "employee_number": "FAC-003", "designation": "Instructor", "is_active": True,
        })
        self.assertEqual(invalid.status_code, 400)
        duplicate = self.post(BASE, {
            "account": str(self.account("faculty-c", AccountProfile.Role.FACULTY).pk),
            "department": str(self.department.pk), "employee_number": "fac-001",
            "designation": "Instructor", "is_active": True,
        })
        self.assertEqual(duplicate.status_code, 400)

    def test_faculty_can_only_view_own_profile_and_patch_designation(self):
        self.client.force_login(self.faculty_account.user)
        listing = self.client.get(BASE)
        self.assertEqual(listing.status_code, 200)
        self.assertEqual(listing.data["count"], 1)
        self.assertEqual(listing.data["results"][0]["id"], str(self.faculty.pk))
        self.assertEqual(self.client.get(f"{BASE}{self.second_faculty.pk}/").status_code, 404)
        changed = self.client.patch(f"{BASE}{self.faculty.pk}/", {"designation": "Professor"}, format="json")
        self.assertEqual(changed.status_code, 200, changed.data)
        forbidden = self.client.patch(f"{BASE}{self.faculty.pk}/", {"department": str(self.other_department.pk)}, format="json")
        self.assertEqual(forbidden.status_code, 400)
        self.assertEqual(self.client.delete(f"{BASE}{self.faculty.pk}/").status_code, 403)

    def test_assignment_create_detail_filter_update_and_workload(self):
        created = self.post(BASE + "teaching-assignments/", self.assignment_payload())
        self.assertEqual(created.status_code, 201, created.data)
        self.assertEqual(created.data["course_code"], "CS101")
        self.assertEqual(created.data["academic_year"], "2026-27")
        duplicate = self.post(BASE + "teaching-assignments/", self.assignment_payload())
        self.assertEqual(duplicate.status_code, 400)

        second = self.post(BASE + "teaching-assignments/", self.assignment_payload(self.second_faculty, is_primary=False))
        self.assertEqual(second.status_code, 201, second.data)
        listing = self.client.get(BASE + "teaching-assignments/?academic_year=" + str(self.year.pk))
        self.assertEqual(listing.status_code, 200)
        self.assertEqual(listing.data["count"], 2)
        by_faculty = self.client.get(BASE + "teaching-assignments/?faculty=" + str(self.faculty.pk))
        self.assertEqual(by_faculty.data["count"], 1)
        changed = self.client.patch(BASE + f"teaching-assignments/{second.data['id']}/", {"is_primary": True}, format="json")
        self.assertEqual(changed.status_code, 200, changed.data)

        workload = self.client.get(f"{BASE}{self.faculty.pk}/workload/")
        self.assertEqual(workload.status_code, 200)
        self.assertEqual(workload.data["assignment_count"], 1)
        self.assertEqual(workload.data["by_term"][0]["academic_year"], "2026-27")

    def test_assignment_validation_and_faculty_own_assignment_access(self):
        civil_course = Course.objects.create(department=self.other_department, code="CE101", title="Structures")
        civil_section = CourseSection.objects.create(course=civil_course, term=self.term, section_code="A")
        cross_department = self.post(BASE + "teaching-assignments/", self.assignment_payload(section=civil_section))
        self.assertEqual(cross_department.status_code, 400)
        invalid_payload = self.assignment_payload()
        invalid_payload["section"] = "bad-id"
        invalid_section = self.post(BASE + "teaching-assignments/", invalid_payload)
        self.assertEqual(invalid_section.status_code, 400)

        own = self.post(BASE + "teaching-assignments/", self.assignment_payload())
        other = self.post(BASE + "teaching-assignments/", self.assignment_payload(self.second_faculty))
        self.assertEqual((own.status_code, other.status_code), (201, 201))
        self.client.force_login(self.faculty_account.user)
        listing = self.client.get(BASE + "teaching-assignments/")
        self.assertEqual(listing.status_code, 200)
        self.assertEqual(listing.data["count"], 1)
        self.assertEqual(listing.data["results"][0]["faculty"], str(self.faculty.pk))
        self.assertEqual(self.post(BASE + "teaching-assignments/", self.assignment_payload()).status_code, 403)
        self.client.force_login(self.student_account.user)
        self.assertEqual(self.client.get(BASE + "teaching-assignments/").status_code, 403)

    def test_inactive_faculty_or_course_cannot_be_assigned_and_timetable_reference_survives(self):
        self.faculty.is_active = False
        self.faculty.save(update_fields=("is_active", "updated_at"))
        inactive_faculty = self.post(BASE + "teaching-assignments/", self.assignment_payload())
        self.assertEqual(inactive_faculty.status_code, 400)
        self.faculty.is_active = True
        self.faculty.save(update_fields=("is_active", "updated_at"))

        self.course.is_active = False
        self.course.save(update_fields=("is_active", "updated_at"))
        inactive_course = self.post(BASE + "teaching-assignments/", self.assignment_payload())
        self.assertEqual(inactive_course.status_code, 400)
        self.course.is_active = True
        self.course.save(update_fields=("is_active", "updated_at"))

        assignment = CourseTeachingAssignment.objects.create(faculty=self.faculty, section=self.section)
        room = Room.objects.create(name="Room 1")
        timetable = TimetableEntry.objects.create(
            faculty=self.faculty, section=self.section, room=room, weekday="monday",
            starts_at="09:00", ends_at="10:00",
        )
        deleted = self.client.delete(BASE + f"teaching-assignments/{assignment.pk}/")
        self.assertEqual(deleted.status_code, 204)
        self.assertTrue(TimetableEntry.objects.filter(pk=timetable.pk).exists())
