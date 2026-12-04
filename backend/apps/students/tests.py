from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from apps.accounts.models import AccountProfile
from apps.academics.models import (
    AcademicYear,
    Cohort,
    Course,
    CourseSection,
    Department,
    Program,
    Term,
)
from apps.students.models import (
    CourseEnrollment,
    Guardian,
    PreviousEducation,
    Student,
    StudentAddress,
    StudentGuardian,
)


BASE = "/api/students/"
LEGACY_BASE = "/api/workspace/"


class StudentApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.admin = self.account("registrar", AccountProfile.Role.SUPER_ADMIN)
        self.client.force_login(self.admin.user)
        self.department = Department.objects.create(code="COMP", name="Computer Engineering")
        self.program = Program.objects.create(department=self.department, code="BE-COMP", name="B.E. Computer Engineering")
        self.year = AcademicYear.objects.create(label="2026-27", starts_on="2026-06-01", ends_on="2027-05-31")
        self.term = Term.objects.create(academic_year=self.year, name="Semester 1", semester_number=1)
        self.cohort = Cohort.objects.create(program=self.program, academic_year=self.year, year_of_study=1, section="A")
        self.course = Course.objects.create(department=self.department, program=self.program, code="CS101", title="Programming")
        self.section = CourseSection.objects.create(course=self.course, term=self.term, cohort=self.cohort, section_code="A")

    def account(self, username, role):
        user = get_user_model().objects.create_user(username=username, password="test-password")
        return AccountProfile.objects.create(user=user, display_name=username, role=role)

    def post(self, url, payload):
        return self.client.post(url, payload, format="json")

    def patch(self, url, payload):
        return self.client.patch(url, payload, format="json")

    def put(self, url, payload):
        return self.client.put(url, payload, format="json")

    def student_url(self, student_id):
        return BASE + student_id + "/"

    def create_student(self, **overrides):
        payload = {"prn": "PRN-1001", "roll_number": "1", "full_name": "Asha Patil",
                   "program": str(self.program.pk), "cohort": str(self.cohort.pk),
                   "entry_term": str(self.term.pk), "date_of_birth": "2007-04-12",
                   "phone": "+91 98765 43210", "email": "asha@example.edu"}
        payload.update(overrides)
        response = self.post(BASE, payload)
        self.assertEqual(response.status_code, 201, response.content)
        return response.json()

    def test_create_list_detail_and_statistics(self):
        created = self.create_student()
        self.create_student(prn="PRN-1002", roll_number="2", full_name="Nikhil More", email="nikhil@example.edu")

        listing = self.client.get(BASE + "?search=asha&page=1&page_size=1")
        self.assertEqual(listing.status_code, 200)
        self.assertEqual(listing.json()["count"], 1)
        self.assertEqual(listing.json()["results"][0]["id"], created["id"])
        page = self.client.get(BASE + "?page=2&page_size=1")
        self.assertEqual(page.json()["pages"], 2)
        self.assertEqual(len(page.json()["results"]), 1)
        self.assertEqual(self.client.get(self.student_url(created["id"])).json()["full_name"], "Asha Patil")
        stats = self.client.get(BASE + "stats/").json()
        self.assertEqual((stats["total"], stats["active"], stats["inactive"]), (2, 2, 0))

    def test_student_validation_and_deactivation(self):
        bad = self.post(BASE, {"prn": "", "roll_number": "1"})
        self.assertEqual(bad.status_code, 400)
        created = self.create_student()
        duplicate = self.post(BASE, {"prn": "prn-1001", "roll_number": "2", "full_name": "Duplicate",
                                     "program": str(self.program.pk), "cohort": str(self.cohort.pk)})
        self.assertEqual(duplicate.status_code, 409)
        student_url = self.student_url(created["id"])
        updated = self.patch(student_url, {"full_name": "Asha P."})
        self.assertEqual(updated.status_code, 200)
        self.assertEqual(updated.json()["full_name"], "Asha P.")
        deleted = self.client.delete(student_url)
        self.assertEqual(deleted.status_code, 200)
        self.assertFalse(deleted.json()["is_active"])
        self.assertTrue(Student.objects.filter(pk=created["id"]).exists())

    def test_guardian_address_and_previous_education(self):
        created = self.create_student()
        student_url = self.student_url(created["id"])
        guardian_response = self.post(student_url + "guardians/", {
            "full_name": "Meera Patil", "phone": "+91 91234 56789", "relationship": "parent", "is_primary": True,
        })
        self.assertEqual(guardian_response.status_code, 201, guardian_response.content)
        guardian = guardian_response.json()
        self.assertEqual(StudentGuardian.objects.filter(student_id=created["id"]).count(), 1)
        self.assertTrue(Guardian.objects.filter(pk=guardian["guardian_id"]).exists())
        guardian_url = student_url + "guardians/" + guardian["id"] + "/"
        changed_guardian = self.patch(guardian_url, {"is_emergency_contact": False})
        self.assertEqual(changed_guardian.status_code, 200)
        self.assertFalse(changed_guardian.json()["is_emergency_contact"])
        self.assertEqual(len(self.client.get(student_url + "guardians/").json()), 1)
        address = self.put(student_url + "address/", {
            "address": "12 College Road", "city": "Pune", "state": "Maharashtra", "pincode": "411001",
        })
        self.assertEqual(address.status_code, 201, address.content)
        self.assertEqual(StudentAddress.objects.get(student_id=created["id"]).city, "Pune")
        changed_address = self.patch(student_url + "address/", {"city": "Mumbai"})
        self.assertEqual(changed_address.status_code, 200)
        self.assertEqual(changed_address.json()["city"], "Mumbai")
        self.assertEqual(self.client.get(student_url + "address/").json()["city"], "Mumbai")
        education = self.put(student_url + "previous-education/", {
            "qualification": "HSC", "institution": "City College", "passing_year": 2025,
        })
        self.assertEqual(education.status_code, 201, education.content)
        self.assertEqual(PreviousEducation.objects.get(student_id=created["id"]).qualification, "HSC")
        changed_education = self.patch(student_url + "previous-education/", {"institution": "New College"})
        self.assertEqual(changed_education.status_code, 200)
        self.assertEqual(changed_education.json()["institution"], "New College")
        self.assertEqual(self.client.get(student_url + "previous-education/").json()["institution"], "New College")
        self.assertEqual(self.client.delete(student_url + "address/").status_code, 204)
        self.assertEqual(self.client.delete(student_url + "previous-education/").status_code, 204)
        remove = self.client.delete(guardian_url)
        self.assertEqual(remove.status_code, 204)
        self.assertTrue(Guardian.objects.filter(pk=guardian["guardian_id"]).exists())

    def test_course_enrollment_duplicate_and_withdrawal(self):
        created = self.create_student()
        url = self.student_url(created["id"]) + "enrollments/"
        response = self.post(url, {"section": str(self.section.pk)})
        self.assertEqual(response.status_code, 201, response.content)
        enrollment_id = response.json()["id"]
        self.assertEqual(str(CourseEnrollment.objects.get(pk=enrollment_id).student_id), created["id"])
        duplicate = self.post(url, {"section": str(self.section.pk)})
        self.assertEqual(duplicate.status_code, 409)
        changed = self.patch(url + enrollment_id + "/", {"status": CourseEnrollment.Status.COMPLETED})
        self.assertEqual(changed.status_code, 200)
        self.assertEqual(changed.json()["status"], CourseEnrollment.Status.COMPLETED)
        withdrawn = self.client.delete(url + enrollment_id + "/")
        self.assertEqual(withdrawn.status_code, 200)
        self.assertEqual(withdrawn.json()["status"], CourseEnrollment.Status.WITHDRAWN)

    def test_student_can_read_and_update_own_contact_only(self):
        student_account = self.account("asha", AccountProfile.Role.STUDENT)
        created = self.create_student(account=str(student_account.pk))
        self.client.force_login(student_account.user)
        student_url = self.student_url(created["id"])
        detail = self.client.get(student_url)
        self.assertEqual(detail.status_code, 200)
        response = self.patch(student_url, {"phone": "+91 90000 00000"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["phone"], "+91 90000 00000")
        forbidden = self.patch(student_url, {"full_name": "Changed"})
        self.assertEqual(forbidden.status_code, 403)
        self.assertEqual(self.client.get(BASE).status_code, 403)

    def test_missing_student_and_invalid_relationship_are_client_errors(self):
        import uuid

        missing = self.client.get(self.student_url(str(uuid.uuid4())))
        self.assertEqual(missing.status_code, 404)
        bad = self.post(BASE, {"prn": "P-1", "roll_number": "1", "full_name": "Wrong cohort",
                               "program": str(self.program.pk), "cohort": str(uuid.uuid4())})
        self.assertEqual(bad.status_code, 400)

    def test_legacy_workspace_routes_remain_available(self):
        student_account = self.account("asha", AccountProfile.Role.STUDENT)
        created = self.create_student(account=str(student_account.pk))

        legacy_list = self.client.get(LEGACY_BASE + "students")
        self.assertEqual(legacy_list.status_code, 200)
        self.assertEqual(set(legacy_list.json()), {"count", "page", "page_size", "pages", "results"})
        legacy_detail = self.client.get(LEGACY_BASE + "students/" + created["id"])
        self.assertEqual(legacy_detail.status_code, 200)
        self.assertEqual(legacy_detail.json()["id"], created["id"])

        existing_profile = self.client.get(LEGACY_BASE + "profile/asha")
        self.assertEqual(existing_profile.status_code, 200)
        self.assertEqual(existing_profile.json()["identity"]["Full name"], "asha")
