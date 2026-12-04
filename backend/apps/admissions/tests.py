from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from apps.accounts.models import AccountProfile
from apps.academics.models import AcademicYear, Cohort, Department, Program, Term
from apps.admissions.models import Application, ApplicationDecision, EnrollmentDraft
from apps.students.models import Guardian, PreviousEducation, Student, StudentAddress, StudentGuardian


BASE = "/api/admissions/"


class AdmissionsApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.admin = self.account("admissions-admin", AccountProfile.Role.SUPER_ADMIN)
        self.student_account = self.account("admissions-student", AccountProfile.Role.STUDENT)
        self.client.force_login(self.admin.user)
        self.department = Department.objects.create(code="COMP", name="Computer Engineering")
        self.program = Program.objects.create(department=self.department, code="BE-COMP", name="B.E. Computer Engineering")
        self.year = AcademicYear.objects.create(label="2026-27", starts_on="2026-06-01", ends_on="2027-05-31")
        self.term = Term.objects.create(academic_year=self.year, name="Semester 1", semester_number=1)
        self.cohort = Cohort.objects.create(program=self.program, academic_year=self.year, year_of_study=1, section="A")

    def account(self, username, role):
        user = get_user_model().objects.create_user(username=username, password="test-password")
        return AccountProfile.objects.create(user=user, display_name=username, role=role)

    def post(self, url, payload=None):
        return self.client.post(url, payload or {}, format="json")

    def create_application(self, number="APP-2026-001", name="Asha Patil"):
        response = self.post(BASE + "applications/", {
            "application_number": number,
            "applicant_name": name,
            "program": str(self.program.pk),
            "intake_term": str(self.term.pk),
        })
        self.assertEqual(response.status_code, 201, response.content)
        return response.data

    def decide(self, application_id, decision_status="admitted", reason="Meets admission criteria"):
        return self.post(f"{BASE}applications/{application_id}/decisions/", {
            "status": decision_status, "reason": reason,
        })

    def make_draft_ready(self, application_id):
        response = self.post(f"{BASE}applications/{application_id}/enrollment-draft/")
        self.assertIn(response.status_code, (200, 201), response.data)
        draft_id = response.data["id"]
        patch = self.client.patch(f"{BASE}enrollment-drafts/{draft_id}/", {
            "current_step": 3,
            "full_name": "Asha Patil",
            "prn": "PRN-2026-001",
            "roll_number": "101",
            "cohort": str(self.cohort.pk),
            "date_of_birth": "2007-04-12",
            "phone": "+919876543210",
            "email": "asha@example.edu",
            "guardian_name": "Meera Patil",
            "guardian_relationship": "mother",
            "guardian_phone": "+919876543211",
            "address": "12 College Road",
            "city": "Pune",
            "state": "Maharashtra",
            "pincode": "411001",
            "previous_qualification": "HSC",
            "previous_institution": "City Junior College",
            "passing_year": 2025,
        }, format="json")
        self.assertEqual(patch.status_code, 200, patch.content)
        return draft_id

    def test_application_create_detail_update_search_filter_and_permissions(self):
        created = self.create_application()
        self.assertEqual(created["status"], Application.Status.SUBMITTED)
        listing = self.client.get(BASE + "applications/?search=asha&status=submitted&page_size=1")
        self.assertEqual(listing.status_code, 200)
        self.assertEqual(listing.data["count"], 1)
        self.assertEqual(listing.data["results"][0]["id"], created["id"])
        duplicate = self.post(BASE + "applications/", {
            "application_number": "APP-2026-001",
            "applicant_name": "Duplicate Applicant",
            "program": str(self.program.pk),
            "intake_term": str(self.term.pk),
        })
        self.assertEqual(duplicate.status_code, 409)
        invalid = self.post(BASE + "applications/", {
            "application_number": "APP-2026-002", "applicant_name": "Missing academic link",
            "program": "not-a-uuid", "intake_term": str(self.term.pk),
        })
        self.assertEqual(invalid.status_code, 400)
        detail = self.client.get(f"{BASE}applications/{created['id']}/")
        self.assertEqual(detail.data["program_name"], self.program.name)
        updated = self.client.patch(f"{BASE}applications/{created['id']}/", {"applicant_name": "Asha P."}, format="json")
        self.assertEqual(updated.status_code, 200, updated.data)
        self.client.force_login(self.student_account.user)
        self.assertEqual(self.client.get(BASE + "applications/").status_code, 403)
        forbidden_decision = self.decide(created["id"], "admitted", "Unauthorized attempt")
        self.assertEqual(forbidden_decision.status_code, 403)
        self.assertEqual(Application.objects.get(pk=created["id"]).status, Application.Status.SUBMITTED)
        self.client.logout()
        self.assertEqual(self.client.get(BASE + "applications/").status_code, 403)

    def test_decision_history_transitions_final_state_and_draft_creation(self):
        application = self.create_application()
        created = self.decide(application["id"], "under_review", "Documents being reviewed")
        self.assertEqual(created.status_code, 201, created.data)
        waitlisted = self.decide(application["id"], "waitlisted", "Cohort currently full")
        self.assertEqual(waitlisted.status_code, 201, waitlisted.data)
        admitted = self.decide(application["id"], "admitted", "Seat available")
        self.assertEqual(admitted.status_code, 201, admitted.data)
        history = self.client.get(f"{BASE}applications/{application['id']}/decision-history/")
        self.assertEqual(len(history.data), 3)
        self.assertEqual(history.data[-1]["status"], "admitted")
        self.assertEqual(self.post(f"{BASE}applications/{application['id']}/enrollment-draft/").status_code, 201)
        rejected_transition = self.decide(application["id"], "rejected", "Changed mind")
        self.assertEqual(rejected_transition.status_code, 409)
        self.assertEqual(ApplicationDecision.objects.filter(application_id=application["id"]).count(), 3)

    def test_invalid_decision_and_draft_cohort_validation(self):
        application = self.create_application()
        invalid = self.decide(application["id"], "submitted", "Cannot submit as a decision")
        self.assertEqual(invalid.status_code, 400)
        not_admitted = self.post(f"{BASE}applications/{application['id']}/enrollment-draft/")
        self.assertEqual(not_admitted.status_code, 409)
        self.decide(application["id"])
        draft_id = self.post(f"{BASE}applications/{application['id']}/enrollment-draft/").data["id"]
        other_department = Department.objects.create(code="CIVIL", name="Civil")
        other_program = Program.objects.create(department=other_department, code="BE-CIVIL", name="B.E. Civil")
        other_cohort = Cohort.objects.create(program=other_program, academic_year=self.year, year_of_study=1, section="A")
        invalid_cohort = self.client.patch(f"{BASE}enrollment-drafts/{draft_id}/", {"cohort": str(other_cohort.pk)}, format="json")
        self.assertEqual(invalid_cohort.status_code, 400)

    def test_completion_creates_normalized_records_and_is_idempotent(self):
        application = self.create_application()
        self.assertEqual(self.decide(application["id"]).status_code, 201)
        draft_id = self.make_draft_ready(application["id"])
        completed = self.post(f"{BASE}enrollment-drafts/{draft_id}/complete/")
        self.assertEqual(completed.status_code, 201, completed.data)
        student_id = completed.data["student"]["id"]
        student = Student.objects.get(pk=student_id)
        self.assertEqual(student.account, None)
        self.assertEqual(student.program, self.program)
        self.assertEqual(student.entry_term, self.term)
        self.assertEqual(Application.objects.get(pk=application["id"]).enrolled_student, student)
        self.assertEqual(EnrollmentDraft.objects.get(pk=draft_id).current_step, 4)
        self.assertEqual(Guardian.objects.count(), 1)
        self.assertEqual(StudentGuardian.objects.get(student=student).relationship, "parent")
        self.assertTrue(StudentAddress.objects.filter(student=student, city="Pune").exists())
        self.assertTrue(PreviousEducation.objects.filter(student=student, passing_year=2025).exists())
        repeated = self.post(f"{BASE}enrollment-drafts/{draft_id}/complete/")
        self.assertEqual(repeated.status_code, 200, repeated.data)
        self.assertEqual(repeated.data["student"]["id"], student_id)
        self.assertEqual(Student.objects.count(), 1)

    def test_completion_rejects_missing_fields_and_duplicate_prn(self):
        application = self.create_application()
        self.decide(application["id"])
        draft_id = self.post(f"{BASE}applications/{application['id']}/enrollment-draft/").data["id"]
        incomplete = self.post(f"{BASE}enrollment-drafts/{draft_id}/complete/")
        self.assertEqual(incomplete.status_code, 400)
        self.assertEqual(Student.objects.count(), 0)

        existing = Student.objects.create(program=self.program, cohort=self.cohort, prn="PRN-2026-001",
                                           roll_number="100", full_name="Existing Student")
        self.make_draft_ready(application["id"])
        duplicate = self.post(f"{BASE}enrollment-drafts/{draft_id}/complete/")
        self.assertEqual(duplicate.status_code, 409)
        self.assertIsNone(Application.objects.get(pk=application["id"]).enrolled_student_id)
        self.assertFalse(StudentAddress.objects.filter(student=existing).exists())
        self.assertFalse(PreviousEducation.objects.filter(student=existing).exists())

    def test_completion_can_associate_compatible_existing_student(self):
        existing = Student.objects.create(
            program=self.program, cohort=self.cohort, entry_term=self.term,
            prn="PRN-EXISTING-1", roll_number="77", full_name="Existing Student",
        )
        application = self.create_application()
        self.decide(application["id"])
        draft_id = self.post(f"{BASE}applications/{application['id']}/enrollment-draft/").data["id"]
        saved = self.client.patch(f"{BASE}enrollment-drafts/{draft_id}/", {
            "cohort": str(self.cohort.pk), "prn": existing.prn,
        }, format="json")
        self.assertEqual(saved.status_code, 200, saved.data)
        associated = self.post(f"{BASE}enrollment-drafts/{draft_id}/complete/", {
            "student_id": str(existing.pk),
        })
        self.assertEqual(associated.status_code, 200, associated.data)
        self.assertEqual(associated.data["student"]["id"], str(existing.pk))
        self.assertEqual(Application.objects.get(pk=application["id"]).enrolled_student, existing)
        self.assertEqual(EnrollmentDraft.objects.get(pk=draft_id).current_step, 4)
        self.assertEqual(Student.objects.count(), 1)
        self.assertEqual(Guardian.objects.count(), 0)
