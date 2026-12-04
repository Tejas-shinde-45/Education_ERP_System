# Education ERP model relationships

These models are derived from the ERP frontend in `frontend/src`. The prior schema drafts are out of scope for this design.

## Ownership map

| App | Models owned | Purpose |
|---|---|---|
| `accounts` | `AccountProfile`, `AccountPermission`, `AuditEvent` | ERP role/add-on profile over Django's user, plus account-scoped audit events |
| `academics` | `Department`, `Program`, `AcademicYear`, `Term`, `Cohort`, `Course`, `CourseSection` | Academic master data and scheduled course sections |
| `students` | `Student`, `Guardian`, `StudentGuardian`, `StudentAddress`, `PreviousEducation`, `CourseEnrollment` | Student identity/SIS details, onboarding profile details and course registration |
| `admissions` | `Application`, `ApplicationDecision`, `EnrollmentDraft` | Applicant queue, decision history, and resumable admitted-student onboarding |
| `faculty` | `FacultyProfile`, `CourseTeachingAssignment`, `FacultyPortfolio`, `FacultyContribution` | Faculty directory, teaching assignments, and individual NBA evidence |
| `attendance` | `AttendanceSession`, `AttendanceRecord`, `AttendanceImportBatch`, `AttendanceImportRecord` | Per-session attendance and separately imported semester totals with workbook provenance |
| `examinations` | `Assessment`, `AssessmentMark`, `SemesterResult`, `ResultAttempt` | Assessment marks and versioned semester results with retained attempts |
| `timetable` | `Room`, `TimetableEntry` | Reusable rooms and course schedule entries |
| `finance` | `Invoice`, `Payment`, `Refund`, `FinancialAward` | Bills, payments/reconciliation, refund decisions and scholarship/aid awards |
| `mentoring` | `MentorAssignment`, `SupportRecord` | Mentor/student links and student support history |
| `activities` | `Activity`, `ActivityCohort`, `ActivityOutcomeMapping`, `ActivityApproval`, `ActivityCompletion`, `ActivityParticipant`, `CompletionReview`, `ActivityAttachment` | Activity scheduling, cohort targets, staged review, completion and participation evidence |
| `clubs` | `StudentClub`, `ClubMembership` | Student-owned clubs and their student memberships |
| `quality` | `AcademicRegisterRecord`, `QualityEvidence`, `CompletionItem` | Academic registers, NBA/SAR evidence, and the module delivery tracker |

No dashboard model was added. Dashboard cards, report rows, balances, attendance rates, GPA summaries, and SAR coverage are derived from the underlying records. Audit events remain in `accounts`; there is no separate audit app.

## Important fields and relationships

### Accounts

- `AccountProfile.user` is a one-to-one link to Django's configured user model. `role` matches the frontend's Super Admin, Faculty, and Student roles; permission add-ons are separate rows.
- `AccountPermission.account` and `addon` have a uniqueness constraint so an add-on is not assigned twice.
- `AuditEvent.actor` optionally references an account profile. `before` and `after` are JSON snapshots because the frontend audit events capture changes from different domains; they are not used as general business storage.

### Academic structure and people

- `Department` owns programs, courses, faculty, clubs, activities, and quality records.
- `Program` belongs to a department. `Cohort` belongs to a program and academic year and captures year of study and section.
- `Term` belongs to an academic year. `Course` belongs to a department and can optionally be associated with a program. `CourseSection` joins a course to a term and optional cohort.
- `Student` has a unique institute PRN and a unique roll number within its cohort. It references a program and cohort and can optionally link to an account profile. Department is obtained through the program rather than copied onto the student.
- `Guardian` is related to students through `StudentGuardian`; a student can have multiple guardians. A conditional uniqueness constraint allows at most one primary guardian per student.
- `StudentAddress` is one-to-one with a student. `PreviousEducation` is also one-to-one because the current onboarding wizard captures one previous qualification.
- `CourseEnrollment` joins a student to a course section. Its student/section pair is unique; attendance and assessment records reference this enrollment instead of repeating student-course membership.
- `FacultyProfile` optionally links one-to-one to an account and belongs to a department. `CourseTeachingAssignment` links faculty to sections and supports multiple faculty assignments while preventing duplicate faculty/section pairs.
- `FacultyPortfolio` links one-to-one to an account and optionally to its profile photo. `FacultyContribution` stores dated, categorized evidence and optionally links to a PDF in `WorkspaceDocument`.

### Admissions and enrollment

- `Application` references a program and intake term, and tracks the current decision status. Its optional one-to-one `enrolled_student` records the resulting SIS student.
- Each `ApplicationDecision` belongs to an application and records status, reason, actor, and timestamp, preserving decision history.
- An admitted application can have one `EnrollmentDraft`. Its columns represent the actual multi-step wizard fields, including guardian, address, and prior-education fields; no generic JSON draft is used.
- Completion of enrollment should create the `Student`, `StudentAddress`, `StudentGuardian`, and `PreviousEducation` rows and link the student back to the application. That workflow is not implemented here.

### Attendance, examinations, scheduling, and finance

- `AttendanceSession` belongs to a course section. `AttendanceRecord` references both the session and the student's `CourseEnrollment`; the session/enrollment pair is unique.
- Imported semester totals are separate: `AttendanceImportBatch` stores workbook name, term, import status, and actor; `AttendanceImportRecord` links each row to an enrollment and stores attended/conducted counts, sheet, and source row. Session attendance is not overwritten by an import.
- `Assessment` belongs to a course section. `AssessmentMark` links an assessment to a course enrollment with one mark per pair.
- `SemesterResult` belongs to a student and term, has draft/published/superseded status, and can point to the result version it replaces. `ResultAttempt` links the result to a course enrollment and stores the marks, credits, grade, points, and attempt number used in the published transcript snapshot.
- `TimetableEntry` references a course section, faculty member, and room, with weekday and start/end times. The database checks that end time follows start time and indexes common conflict-search columns.
- `Invoice` belongs to a student and academic year. `Payment` belongs to an invoice and stores amount, method, reference, date, and optional matched statement reference/date. `Refund` belongs to a payment; `FinancialAward` belongs to an invoice.
- Financial balances are calculated from invoice, payment, processed-refund, and applied-award rows. Amounts use decimal fields. Provider events and accounting ledger integrations are not represented because the current frontend does not implement them.

### Mentoring, activities, clubs, and quality

- `MentorAssignment` joins student, faculty, and academic year. `SupportRecord` belongs to a student and optionally records the account that authored the note.
- The workspace's bulk Parent-Teacher assignment subtab saves dated academic-year assignments in the existing `WorkspaceState` collection `campus/mentors`. These rows also drive the Parent-Teacher's assigned student roster and access to student profile requests.
- `Activity` belongs to a department, term, coordinator, and owner; program and club links are optional. Target cohorts are a many-to-many relationship through `ActivityCohort`; outcome codes/levels are separate `ActivityOutcomeMapping` rows.
- Activity review history is stored as `ActivityApproval` rows. A completion report is one-to-one with its activity and owns student links, verification history, and attachment metadata.
- `StudentClub.owner` references a student; club membership is a many-to-many relationship through `ClubMembership`.
- `AcademicRegisterRecord` supports the frontend's 46-register UI, whose records share title, owner label, department, academic year, status, optional numeric metric and notes. The owner remains a text label because the frontend accepts free text rather than selecting a linked person.
- `QualityEvidence` stores the criterion key, year, department, owner label, status, notes, and optional URL. It can optionally reference an activity, and a review can reference the account profile that performed it.
- `CompletionItem` stores module delivery gaps and ideas, their acceptance checklist, status, and verification. Its optional `updated_by` references the last editor's `AccountProfile`. The `revision` detects concurrent edits, and `completion_module_status_idx` supports filtering by module and status.
- The NBA catalog is static frontend JSON, and SAR/report totals are calculated from evidence and academic records; neither was duplicated as a database model.

## ER diagram

```mermaid
erDiagram
    AUTH_USER ||--|| ACCOUNT_PROFILE : has
    ACCOUNT_PROFILE ||--o{ ACCOUNT_PERMISSION : granted
    ACCOUNT_PROFILE o|--o{ AUDIT_EVENT : acts

    DEPARTMENT ||--o{ PROGRAM : owns
    DEPARTMENT ||--o{ COURSE : offers
    DEPARTMENT ||--o{ FACULTY_PROFILE : employs
    ACADEMIC_YEAR ||--o{ TERM : contains
    ACADEMIC_YEAR ||--o{ COHORT : contains
    PROGRAM ||--o{ COHORT : groups
    PROGRAM ||--o{ STUDENT : enrolls
    COHORT ||--o{ STUDENT : groups
    COURSE ||--o{ COURSE_SECTION : offered_as
    TERM ||--o{ COURSE_SECTION : schedules
    COHORT o|--o{ COURSE_SECTION : targets
    ACCOUNT_PROFILE o|--o| STUDENT : profile
    ACCOUNT_PROFILE o|--o| FACULTY_PROFILE : profile
    FACULTY_PROFILE ||--o{ COURSE_TEACHING_ASSIGNMENT : assigned
    COURSE_SECTION ||--o{ COURSE_TEACHING_ASSIGNMENT : taught_by

    STUDENT ||--o{ STUDENT_GUARDIAN : linked
    GUARDIAN ||--o{ STUDENT_GUARDIAN : linked
    STUDENT ||--o| STUDENT_ADDRESS : lives_at
    STUDENT ||--o| PREVIOUS_EDUCATION : completed
    STUDENT ||--o{ COURSE_ENROLLMENT : registers
    COURSE_SECTION ||--o{ COURSE_ENROLLMENT : contains

    PROGRAM ||--o{ APPLICATION : receives
    TERM ||--o{ APPLICATION : intake
    APPLICATION ||--o{ APPLICATION_DECISION : history
    APPLICATION ||--o| ENROLLMENT_DRAFT : drafts
    APPLICATION o|--o| STUDENT : results_in
    COURSE_SECTION ||--o{ ATTENDANCE_SESSION : has
    ATTENDANCE_SESSION ||--o{ ATTENDANCE_RECORD : records
    COURSE_ENROLLMENT ||--o{ ATTENDANCE_RECORD : attendance
    TERM ||--o{ ATTENDANCE_IMPORT_BATCH : imports
    ATTENDANCE_IMPORT_BATCH ||--o{ ATTENDANCE_IMPORT_RECORD : rows
    COURSE_ENROLLMENT ||--o{ ATTENDANCE_IMPORT_RECORD : totals_for

    COURSE_SECTION ||--o{ ASSESSMENT : assesses
    ASSESSMENT ||--o{ ASSESSMENT_MARK : marks
    COURSE_ENROLLMENT ||--o{ ASSESSMENT_MARK : receives
    STUDENT ||--o{ SEMESTER_RESULT : receives
    TERM ||--o{ SEMESTER_RESULT : for_term
    SEMESTER_RESULT ||--o{ RESULT_ATTEMPT : contains
    COURSE_ENROLLMENT ||--o{ RESULT_ATTEMPT : attempts
    COURSE_SECTION ||--o{ TIMETABLE_ENTRY : scheduled
    FACULTY_PROFILE ||--o{ TIMETABLE_ENTRY : teaches
    ROOM ||--o{ TIMETABLE_ENTRY : hosts

    STUDENT ||--o{ INVOICE : billed
    ACADEMIC_YEAR ||--o{ INVOICE : billed_for
    INVOICE ||--o{ PAYMENT : paid_by
    PAYMENT ||--o{ REFUND : may_refund
    INVOICE ||--o{ FINANCIAL_AWARD : credited_by
    STUDENT ||--o{ MENTOR_ASSIGNMENT : mentored
    FACULTY_PROFILE ||--o{ MENTOR_ASSIGNMENT : mentors
    ACADEMIC_YEAR ||--o{ MENTOR_ASSIGNMENT : during
    STUDENT ||--o{ SUPPORT_RECORD : supported
    ACCOUNT_PROFILE o|--o{ SUPPORT_RECORD : authors

    STUDENT ||--o{ STUDENT_CLUB : owns
    DEPARTMENT ||--o{ STUDENT_CLUB : sponsors
    STUDENT_CLUB ||--o{ CLUB_MEMBERSHIP : has
    STUDENT ||--o{ CLUB_MEMBERSHIP : joins
    DEPARTMENT ||--o{ ACTIVITY : organizes
    TERM ||--o{ ACTIVITY : schedules
    FACULTY_PROFILE ||--o{ ACTIVITY : coordinates
    ACCOUNT_PROFILE ||--o{ ACTIVITY : owns
    STUDENT_CLUB o|--o{ ACTIVITY : proposes
    ROOM o|--o{ ACTIVITY : venue
    ACTIVITY ||--o{ ACTIVITY_COHORT : targets
    COHORT ||--o{ ACTIVITY_COHORT : targeted_by
    ACTIVITY ||--o{ ACTIVITY_OUTCOME_MAPPING : maps
    ACTIVITY ||--o{ ACTIVITY_APPROVAL : reviewed
    ACTIVITY ||--o| ACTIVITY_COMPLETION : completed
    ACTIVITY_COMPLETION ||--o{ ACTIVITY_PARTICIPANT : lists
    STUDENT ||--o{ ACTIVITY_PARTICIPANT : participates
    ACTIVITY_COMPLETION ||--o{ COMPLETION_REVIEW : verified
    ACTIVITY_COMPLETION ||--o{ ACTIVITY_ATTACHMENT : evidence
    DEPARTMENT ||--o{ ACADEMIC_REGISTER_RECORD : scopes
    ACADEMIC_YEAR ||--o{ ACADEMIC_REGISTER_RECORD : scopes
    DEPARTMENT ||--o{ QUALITY_EVIDENCE : scopes
    ACADEMIC_YEAR ||--o{ QUALITY_EVIDENCE : scopes
    ACTIVITY o|--o{ QUALITY_EVIDENCE : supports
    ACCOUNT_PROFILE o|--o{ QUALITY_EVIDENCE : reviews
    ACCOUNT_PROFILE o|--o{ COMPLETION_ITEM : updates
```

## Assumptions and unresolved frontend details

- The account app uses Django's configured user model through a profile; login/session behavior is outside this model-layer task.
- The frontend's sample term labels, cohorts, department names, grading bands, and role permissions are demo data/policy. They are represented as records or explicit choices where the UI supplies a stable value, but the official grading scale and authorization policy still require institutional confirmation.
- Timetable room values and activity venues are free text in the UI. `Room` supplies a reusable normalized timetable resource; activity keeps its entered venue label and can optionally link to a room. Backend code should reconcile a known room label when saving.
- Cross-row rules—timetable overlap checks, invoice balance caps, assessment mark limits against a different row's maximum, and consistency between a result's student/term and each attempt's enrollment—cannot be expressed as simple row constraints. They must be enforced transactionally by the future service layer.
- Import jobs currently have frontend preview/review behavior. Persisted batch and row provenance is modeled, but validation outcomes and row-level error details are not defined by a backend contract yet.
- No migrations were generated or applied. The app model layer is the only database implementation in scope.
