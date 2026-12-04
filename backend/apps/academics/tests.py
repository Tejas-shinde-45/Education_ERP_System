from uuid import uuid4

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
from apps.admissions.models import Application, EnrollmentDraft
from apps.examinations.models import Assessment
from apps.faculty.models import CourseTeachingAssignment, FacultyProfile
from apps.students.models import CourseEnrollment, Student
from apps.timetable.models import Room, TimetableEntry


BASE = "/api/academics/"


class AcademicApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.admin = self.account("academic-admin", AccountProfile.Role.SUPER_ADMIN)
        self.student_account = self.account("academic-student", AccountProfile.Role.STUDENT)
        self.faculty_account = self.account("academic-faculty", AccountProfile.Role.FACULTY)
        self.client.force_login(self.admin.user)
        self.department = Department.objects.create(code="COMP", name="Computer Engineering")
        self.other_department = Department.objects.create(code="CIVIL", name="Civil Engineering")
        self.program = Program.objects.create(
            department=self.department, code="BE-COMP", name="B.E. Computer Engineering"
        )
        self.year = AcademicYear.objects.create(
            label="2026-27", starts_on="2026-06-01", ends_on="2027-05-31"
        )
        self.term = Term.objects.create(
            academic_year=self.year, name="Semester 1", semester_number=1,
            starts_on="2026-06-15", ends_on="2026-12-20",
        )
        self.cohort = Cohort.objects.create(
            program=self.program, academic_year=self.year, year_of_study=1, section="A"
        )
        self.course = Course.objects.create(
            department=self.department, program=self.program, code="CS101", title="Programming"
        )
        self.section = CourseSection.objects.create(
            course=self.course, term=self.term, cohort=self.cohort, section_code="A"
        )

    def account(self, username, role):
        user = get_user_model().objects.create_user(username=username, password="test-password")
        return AccountProfile.objects.create(user=user, display_name=username, role=role)

    def student_url(self, resource, identifier=None):
        return BASE + resource + (f"/{identifier}/" if identifier else "/")

    def test_department_crud_search_pagination_and_deactivation(self):
        url = self.student_url("departments")
        created = self.client.post(url, {"code": "MATH", "name": "Mathematics"}, format="json")
        self.assertEqual(created.status_code, 201, created.data)
        department_id = created.data["id"]
        listing = self.client.get(url + "?search=MATH&page_size=1")
        self.assertEqual(listing.status_code, 200)
        self.assertEqual(listing.data["count"], 1)
        self.assertEqual(listing.data["results"][0]["id"], department_id)
        detail = self.client.get(self.student_url("departments", department_id))
        self.assertEqual(detail.data["name"], "Mathematics")
        replaced = self.client.put(self.student_url("departments", department_id), {
            "code": "MATH", "name": "Applied Mathematics", "is_active": True,
        }, format="json")
        self.assertEqual(replaced.status_code, 200)
        changed = self.client.patch(self.student_url("departments", department_id), {"name": "Applied Mathematics and Statistics"}, format="json")
        self.assertEqual(changed.status_code, 200)
        deleted = self.client.delete(self.student_url("departments", department_id))
        self.assertEqual(deleted.status_code, 204)
        self.assertFalse(Department.objects.get(pk=department_id).is_active)

    def test_program_academic_year_term_and_cohort_crud_and_filters(self):
        program_url = self.student_url("programs")
        program = self.client.post(program_url, {
            "department": str(self.other_department.pk), "code": "BE-CIVIL", "name": "B.E. Civil Engineering",
        }, format="json")
        self.assertEqual(program.status_code, 201, program.data)
        filtered_programs = self.client.get(program_url + f"?department={self.other_department.pk}")
        self.assertEqual(filtered_programs.data["count"], 1)
        self.assertEqual(filtered_programs.data["results"][0]["department_name"], "Civil Engineering")
        self.assertEqual(self.client.patch(self.student_url("programs", program.data["id"]), {"name": "Civil Eng."}, format="json").status_code, 200)

        year_url = self.student_url("academic-years")
        year = self.client.post(year_url, {
            "label": "2027-28", "starts_on": "2027-06-01", "ends_on": "2028-05-31",
        }, format="json")
        self.assertEqual(year.status_code, 201, year.data)
        invalid_year = self.client.post(year_url, {
            "label": "Invalid", "starts_on": "2028-06-01", "ends_on": "2028-05-31",
        }, format="json")
        self.assertEqual(invalid_year.status_code, 400)

        term_url = self.student_url("terms")
        term = self.client.post(term_url, {
            "academic_year": year.data["id"], "name": "Semester 1", "semester_number": 1,
            "starts_on": "2027-06-15", "ends_on": "2027-12-20",
        }, format="json")
        self.assertEqual(term.status_code, 201, term.data)
        terms = self.client.get(term_url + f"?academic_year={year.data['id']}")
        self.assertEqual(terms.data["count"], 1)
        self.assertEqual(terms.data["results"][0]["academic_year_label"], "2027-28")
        invalid_term = self.client.post(term_url, {
            "academic_year": year.data["id"], "name": "Semester 13", "semester_number": 13,
        }, format="json")
        self.assertEqual(invalid_term.status_code, 400)
        outside_year_term = self.client.post(term_url, {
            "academic_year": year.data["id"], "name": "Out of year", "semester_number": 2,
            "starts_on": "2027-05-01", "ends_on": "2027-12-01",
        }, format="json")
        self.assertEqual(outside_year_term.status_code, 400)

        cohort_url = self.student_url("cohorts")
        cohort = self.client.post(cohort_url, {
            "program": str(self.program.pk), "academic_year": year.data["id"],
            "year_of_study": 2, "section": "B",
        }, format="json")
        self.assertEqual(cohort.status_code, 201, cohort.data)
        cohorts = self.client.get(cohort_url + f"?program={self.program.pk}&academic_year={year.data['id']}")
        self.assertEqual(cohorts.data["count"], 1)
        self.assertEqual(cohorts.data["results"][0]["year_of_study"], 2)
        update = self.client.patch(self.student_url("cohorts", cohort.data["id"]), {"section": "C"}, format="json")
        self.assertEqual(update.status_code, 200)

    def test_course_and_section_relationship_validation_and_filters(self):
        course_url = self.student_url("courses")
        invalid_foreign_key = self.client.post(course_url, {
            "department": str(uuid4()), "code": "BAD-REF", "title": "Invalid department",
        }, format="json")
        self.assertEqual(invalid_foreign_key.status_code, 400)
        invalid_filter = self.client.get(self.student_url("programs") + "?department=not-a-uuid")
        self.assertEqual(invalid_filter.status_code, 400)
        invalid_course = self.client.post(course_url, {
            "department": str(self.department.pk), "program": str(self.client.post(
                self.student_url("programs"), {"department": str(self.other_department.pk), "code": "BE-X", "name": "Other"}, format="json"
            ).data["id"]), "code": "CSX", "title": "Invalid program link",
        }, format="json")
        self.assertEqual(invalid_course.status_code, 400)
        course = self.client.post(course_url, {
            "department": str(self.department.pk), "program": str(self.program.pk),
            "code": "CS201", "title": "Data Structures",
        }, format="json")
        self.assertEqual(course.status_code, 201, course.data)
        filtered_courses = self.client.get(course_url + f"?department={self.department.pk}&search=Data")
        self.assertIn(course.data["id"], [row["id"] for row in filtered_courses.data["results"]])

        section_url = self.student_url("course-sections")
        section = self.client.post(section_url, {
            "course": course.data["id"], "term": str(self.term.pk),
            "cohort": str(self.cohort.pk), "section_code": "B",
        }, format="json")
        self.assertEqual(section.status_code, 201, section.data)
        self.assertEqual(section.data["academic_year"], str(self.year.pk))
        invalid_section_reference = self.client.post(section_url, {
            "course": course.data["id"], "term": str(uuid4()), "section_code": "X",
        }, format="json")
        self.assertEqual(invalid_section_reference.status_code, 400)
        filtered_sections = self.client.get(section_url + f"?course={course.data['id']}&term={self.term.pk}")
        self.assertEqual(filtered_sections.data["count"], 1)
        changed = self.client.patch(self.student_url("course-sections", section.data["id"]), {"section_code": "C"}, format="json")
        self.assertEqual(changed.status_code, 200)
        self.assertEqual(changed.data["section_code"], "C")

        mismatched = self.client.post(section_url, {
            "course": course.data["id"], "term": str(self.term.pk),
            "cohort": str(self.client.post(self.student_url("cohorts"), {
                "program": str(self.client.post(self.student_url("programs"), {
                    "department": str(self.other_department.pk), "code": "BE-Y", "name": "Other Program",
                }, format="json").data["id"]), "academic_year": str(self.year.pk),
                "year_of_study": 1, "section": "Z",
            }, format="json").data["id"]),
            "section_code": "Z",
        }, format="json")
        self.assertEqual(mismatched.status_code, 400)

    def test_permissions_and_protected_deletion_preserve_module_relationships(self):
        student = Student.objects.create(
            account=self.student_account, program=self.program, cohort=self.cohort, entry_term=self.term,
            prn="PRN-ACADEMIC-1", roll_number="A1", full_name="Test Student",
        )
        application = Application.objects.create(
            application_number="APP-ACADEMIC-1", applicant_name="Applicant", program=self.program,
            intake_term=self.term,
        )
        draft = EnrollmentDraft.objects.create(application=application, cohort=self.cohort)
        faculty = FacultyProfile.objects.create(department=self.department, employee_number="FAC-ACADEMIC-1")
        assignment = CourseTeachingAssignment.objects.create(faculty=faculty, section=self.section, is_primary=True)
        room = Room.objects.create(name="Academic Test Room")
        timetable_entry = TimetableEntry.objects.create(
            section=self.section, faculty=faculty, room=room, weekday="monday", starts_at="09:00", ends_at="10:00",
        )
        assessment = Assessment.objects.create(section=self.section, title="Midterm")
        enrollment = CourseEnrollment.objects.create(student=student, section=self.section)

        cohort_students = self.client.get(self.student_url("cohorts", self.cohort.pk) + "students/")
        self.assertEqual(cohort_students.status_code, 200)
        self.assertEqual(cohort_students.data["count"], 1)
        self.assertEqual(cohort_students.data["results"][0]["prn"], student.prn)

        self.client.force_login(self.student_account.user)
        self.assertEqual(self.client.get(self.student_url("cohorts", self.cohort.pk) + "students/").status_code, 403)
        self.assertEqual(self.client.get(self.student_url("departments")).status_code, 200)
        denied = self.client.post(self.student_url("departments"), {"code": "NO", "name": "Not allowed"}, format="json")
        self.assertEqual(denied.status_code, 403)
        self.client.force_login(self.admin.user)

        protected_section = self.client.delete(self.student_url("course-sections", self.section.pk))
        self.assertEqual(protected_section.status_code, 409)
        self.assertTrue(CourseSection.objects.filter(pk=self.section.pk).exists())
        self.assertTrue(CourseTeachingAssignment.objects.filter(pk=assignment.pk).exists())
        self.assertTrue(TimetableEntry.objects.filter(pk=timetable_entry.pk).exists())
        self.assertTrue(Assessment.objects.filter(pk=assessment.pk).exists())
        self.assertTrue(CourseEnrollment.objects.filter(pk=enrollment.pk).exists())

        protected_cohort = self.client.delete(self.student_url("cohorts", self.cohort.pk))
        self.assertEqual(protected_cohort.status_code, 409)
        self.assertTrue(Student.objects.filter(pk=student.pk).exists())
        self.assertTrue(EnrollmentDraft.objects.filter(pk=draft.pk).exists())

        protected_year = self.client.delete(self.student_url("academic-years", self.year.pk))
        self.assertEqual(protected_year.status_code, 409)
        protected_term = self.client.delete(self.student_url("terms", self.term.pk))
        self.assertEqual(protected_term.status_code, 409)

        deactivated_program = self.client.delete(self.student_url("programs", self.program.pk))
        self.assertEqual(deactivated_program.status_code, 204)
        self.assertFalse(Program.objects.get(pk=self.program.pk).is_active)
        self.assertEqual(Application.objects.get(pk=application.pk).program_id, self.program.pk)

        blocked_department = self.client.delete(self.student_url("departments", self.department.pk))
        self.assertEqual(blocked_department.status_code, 409)
        self.assertTrue(Department.objects.get(pk=self.department.pk).is_active)

    def test_course_deactivation_keeps_sections_and_duplicate_keys_are_rejected(self):
        duplicate = self.client.post(self.student_url("courses"), {
            "department": str(self.department.pk), "program": str(self.program.pk),
            "code": self.course.code, "title": "Duplicate code",
        }, format="json")
        self.assertEqual(duplicate.status_code, 400)
        response = self.client.delete(self.student_url("courses", self.course.pk))
        self.assertEqual(response.status_code, 204)
        self.assertFalse(Course.objects.get(pk=self.course.pk).is_active)
        self.assertTrue(CourseSection.objects.filter(pk=self.section.pk).exists())

    def test_unauthenticated_requests_are_rejected(self):
        unauthenticated = APIClient()
        response = unauthenticated.get(self.student_url("departments"))
        self.assertIn(response.status_code, (401, 403))
