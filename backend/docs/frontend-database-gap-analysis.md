# Education ERP frontend-to-database gap analysis

**Status:** Analysis only. No Django model, migration, endpoint, database, or frontend code was changed for this report. No migration was generated or applied.

## 1. Executive summary

The current frontend exposes 19 top-level pages (17 sidebar entries plus Reports & analytics and Settings). The Academic modules page contains 46 generic register types, and NBA SAR Center supplies evidence records against a bundled static criterion catalog. Recent UI changes include a standalone preview data provider, direct module URLs, a broader preview sidebar, study-material metadata/filters, and improved audit/evidence presentation.

The application already has **65 concrete Django models in 13 apps**, plus the abstract `TimestampedModel` base. Existing models cover the main entities represented by the forms: students and guardians, admissions and enrollment, academic structure, attendance, examinations/results, finance, mentoring, clubs, activities/approvals/completions, files, audit, quality evidence, and timetable resources.

### Immediate schema conclusion

For the current frontend request/response and persistence contracts, this review identifies:

| Proposed change | Count | Decision |
|---|---:|---|
| New model/table required now | 0 | None established by the current screens; compatibility storage already persists the current shapes. |
| Existing model requiring fields now | 0 | The new study-material and audit fields fit existing JSON/detail fields and existing audit rows. |
| New relationship required now | 0 | Existing model links cover the normalized business relationships; the active compatibility paths currently use JSON keys in several places. |
| Existing constraint change required now | 0 | No current frontend rule demonstrates a missing database constraint that must be added before this UI can persist. |

This does **not** mean the normalized architecture is fully connected to the UI. The main workspace API still stores many feature records in `WorkspaceState.records` JSON arrays. The dominant gap is the adapter/data-ownership boundary: for example, the Finance page edits workspace JSON while normalized `Invoice`, `Payment`, `Refund`, and `FinancialAward` models also exist. Replacing compatibility storage with normalized storage should be a separately approved migration and API project, not a schema expansion inferred from page names.

One relationship merits explicit future investigation: `StudyMaterial.course_key` is a string key into the JSON `campus/courses` collection rather than a foreign key to `Course` or `CourseSection`. This matches the current workspace contract. If courses are moved to normalized academic tables, decide whether materials attach to a `Course` or a term-specific `CourseSection`; do not add a foreign key until the source of truth and migration mapping are chosen.

## 2. Frontend module inventory

“Frontend status” describes the current screen and its persistence contract, not whether every screen is backed by a normalized model. Most writes flow through `educationServices.js` to `/api/workspace/`; standalone preview uses browser local storage instead.

| Module | Feature | Frontend status | Data involved | Persistence required / current persistence |
|---|---|---|---|---|
| Overview | KPI cards, admission/attendance/fee charts, timetable/activity summaries | Implemented; figures combine calculated workspace summaries with static sample chart series | Student, faculty, attendance, finance, timetable, activity aggregates | Metrics can be calculated; underlying records persist through workspace collections or feature handlers. Static chart fixtures need no table. |
| Manage notices | Create, target, edit/publish, attach PDF, read state | Implemented | Notice body/category/priority/audience, attachment, acknowledgements | Django `StudentUpdate`, `WorkspaceDocument`, and its `acknowledged_by` M2M; preview local state. |
| Student profile | Identity/contact, family, health, career, achievements, resume, event history | Implemented | Student identity and sensitive profile sections, files, activities | `WorkspaceStudentProfile.sections` JSON, `WorkspaceDocument`, `AccountProfile`; normalized student/contact tables also exist but are not the sole source for every field. |
| Activities audit log | Search/filter/inspect audit events and snapshots | Implemented | Actor, action, entity, before/after, reason, timestamp | `WorkspaceAudit.entry` JSON for workspace operations; `AuditEvent` for account/workspace changes; preview records locally. |
| Students & Admissions | Directory, profiles, student listing and navigation | Implemented | Student identity, program/cohort, status and contact | Most directory data is `campus/accounts` JSON plus `AccountProfile`; normalized `Student` and related models exist. |
| Admissions decisions | Search/filter application queue, decision history/reason, onboarding wizard, enrollment | Implemented | Applicant, intake/program, decision history, enrollment draft and student | Current screen edits `operations/applicants` JSON. `Application`, `ApplicationDecision`, `EnrollmentDraft`, and `Student` already model this domain but are not the current workspace collection owner. |
| Faculty & HR | Faculty directory and generic faculty/research registers | Implemented with generic register forms | Faculty account/department plus qualifications, workload, leave, publications, research, training | `AccountProfile`, `FacultyProfile`, `CourseTeachingAssignment`; generic registers are `WorkspaceState` JSON. No detailed HR-specific forms currently establish further fields. |
| Academics | Subject/course view, attendance and assessment workspace, study materials | Implemented; materials use dedicated workspace routes | Course/section, faculty assignment, division, attendance/marks, material files and bookmarks | Courses/attendance/marks in workspace JSON; study material in `StudyMaterial`/`MaterialAccess` with `WorkspaceDocument`. |
| Timetable | Board configuration, weekly lessons, conflict checks, undo/redo, export | Implemented | Timetable boards, days/periods, course/faculty/room/division placements | Main editor stores board/lesson arrays in `PlannerBook`; separate `Room`/`TimetableEntry` tables exist but are not the editor's current storage. |
| Finance | Invoices, payments/reconciliation, refunds, scholarships/awards, receipts | Implemented as a demo ledger with local validation/calculation | Invoice, payment, statement reference, refund, financial aid | Main UI changes `operations/bills`, `payments`, `refunds`, and `awards` in `WorkspaceState`. Normalized finance models already exist. No money is transferred by this UI. |
| Examinations | Assessment marks and semester result/repeat/backlog workflow | Implemented | Assessments, enrollment marks, result versions/attempts/grades | Current UI uses `campus/assessments` and `campus/semesterResults` workspace JSON. Normalized examination/result models exist. |
| Mentoring & student support | Assignments, support records, student summaries, family/health notifications | Implemented | Student, mentor, academic year, support case, profile notification | Main records use `campus/mentors`/`campus/support` JSON; student profile notices use `ProfileNotification`. `MentorAssignment` and `SupportRecord` exist but are not the general workspace collection contract. |
| Activities & approvals | Club calendar plus general activity proposals, review stages, allocations, completion, participants and evidence | Implemented | Activity, owner/coordinator, event dates, approvals, budget, completion, attendance/attachments | Club events use `WorkspaceClubEvent`; general activities use `WorkspaceActivity.data`; allocations and audit have workspace tables. Normalized activity lifecycle models also exist. |
| Student clubs | Club catalog/roles, proposals/events/calendar, registration, attendance, certificates and alerts | Implemented | Club, student/account, event, roles, registrations, attendance, files/alerts | The active API uses `WorkspaceClub*` tables and `WorkspaceDocument`; separate `StudentClub` and `ClubMembership` are also present. This is a duplicate domain representation to resolve before future migration. |
| Academic modules | Search/filter/paginate, generic CRUD and CSV/Excel/Word/PDF export across 46 register types | Implemented as a common generic register UI | Generic title, owner, department, year, status, optional metric and notes | `register/<module-id>` collections in `WorkspaceState.records`; preview uses local storage. The screen does not currently have 46 distinct relational forms. |
| NBA SAR Center | Criterion catalog, evidence register, review status, scoped reports and PDF/SAR exports | Implemented; criterion catalog/templates are bundled files | Criterion, evidence title/link, owner, department/year, status, notes, activity reference | Current evidence is the `evidence` workspace JSON collection; `QualityEvidence` exists for normalized evidence. The catalog is static and needs no database table. |
| Users & audit | Account/role/add-on management and administrative views | Implemented | Django user, `AccountProfile`, role add-ons, audit events | Account changes use `AccountProfile`/`AccountPermission`; campus directory extras are workspace JSON; audit events use existing audit models. |
| Reports & analytics | Cohort/profile summaries, exports, calculated attainment and SAR reports | Implemented | Aggregates of existing records and generic quality/evidence rows | Calculated at read/export time; persist source records, not report output. No table required for these calculations. |
| Settings | Theme selection | Implemented | User interface preference | `localStorage`; no database persistence required by current behavior. |

### Shared frontend storage behavior

- Preview provider: `wadia-standalone-erp-v1` and `wadia-standalone-account-v1` in browser local storage. These records are fictional and are not database rows.
- Theme: browser local storage.
- Academic-module sample fixture code also has a separate `askshree_education_erp_academic_v1` local-storage key. The main workspace provider and this fixture helper should not be mistaken for separate backend tables.
- Static dashboards, NBA catalog/templates, sample charts, and generated PDF/CSV/XLSX exports are presentation or fixture data, not persistent entities.

## 3. Existing model inventory

All concrete models below inherit `id` (UUID primary key), `created_at`, and `updated_at` from `accounts.TimestampedModel`, except `WorkspaceState`, which defines its collection string primary key and JSON/revision fields directly. No custom `db_table` declarations were found; Django therefore uses the standard `<app_label>_<model_name>` table names. Relationships are actual Django FK/O2O/M2M definitions; fields not shown as relationships are scalar/JSON/file values. `WorkspaceState`'s `collection` is its table primary key.

### accounts — 3 concrete models

| Model / default table | Existing fields (relationships indicated) | Purpose |
|---|---|---|
| `AccountProfile` / `accounts_accountprofile` | `user` (one-to-one to configured Django user), `display_name`, `role`, `is_active`, `workspace_department` | ERP identity and role. |
| `AccountPermission` / `accounts_accountpermission` | `account` (FK to AccountProfile), `addon` | HOD/IQAC/principal/class-teacher/club/faculty-coordinator permission add-ons. Unique account/add-on constraint. |
| `AuditEvent` / `accounts_auditevent` | `actor` (nullable FK to AccountProfile), `action`, `area`, `target`, `occurred_at`, `before`, `after` | Account/workspace audit snapshots; indexes by area/time and actor/time. |

### students — 10 concrete models

| Model / default table | Existing fields | Purpose |
|---|---|---|
| `WorkspaceDocument` / `students_workspacedocument` | `owner` (FK AccountProfile), `name`, `mime`, `content` (binary) | Stored notice/profile/material/activity document bytes. |
| `WorkspaceStudentProfile` / `students_workspacestudentprofile` | `account` (one-to-one AccountProfile), `sections` (JSON) | Flexible identity/family/health/career/achievement/resume profile sections. |
| `StudentUpdate` / `students_studentupdate` | `author` (FK AccountProfile), `content` (JSON), `document` (nullable FK WorkspaceDocument), `acknowledged_by` (M2M AccountProfile) | Notices/updates, optional attachment and read acknowledgements. |
| `ProfileNotification` / `students_profilenotification` | `recipient` and `student` (FK AccountProfile), `section` | Notify mentors/teachers when protected student sections change. |
| `Student` / `students_student` | `account` (nullable one-to-one AccountProfile), `program` (FK Program), `cohort` (FK Cohort), `entry_term` (nullable FK Term), `prn`, `roll_number`, `full_name`, `date_of_birth`, `phone`, `email`, `is_active` | Normalized learner identity/enrollment anchor; normalized PRN uniqueness and cohort/roll uniqueness; indexes by program/status and name. |
| `Guardian` / `students_guardian` | `full_name`, `phone` | Guardian contact identity. |
| `StudentGuardian` / `students_studentguardian` | `student` (FK Student), `guardian` (FK Guardian), `relationship`, `is_primary`, `is_emergency_contact` | Student/guardian relationship; unique pair and conditional one-primary guardian per student. |
| `StudentAddress` / `students_studentaddress` | `student` (one-to-one Student), `address`, `city`, `state`, `pincode` | Normalized student address. |
| `PreviousEducation` / `students_previouseeducation` | `student` (one-to-one Student), `qualification`, `institution`, `passing_year` | Prior education record. |
| `CourseEnrollment` / `students_courseenrollment` | `student` (FK Student), `section` (FK CourseSection), `status` | Student section enrollment; unique student/section and status indexes. |

### admissions — 3 concrete models

| Model / default table | Existing fields | Purpose |
|---|---|---|
| `Application` / `admissions_application` | `application_number`, `applicant_name`, `program` (FK Program), `intake_term` (FK Term), `status`, `enrolled_student` (nullable one-to-one Student) | Application and resulting enrollment link; application number unique, indexed program/status and term/status. |
| `ApplicationDecision` / `admissions_applicationdecision` | `application` (FK Application), `status`, `reason`, `recorded_by` (nullable FK AccountProfile), `recorded_at` | Decision history. |
| `EnrollmentDraft` / `admissions_enrollmentdraft` | `application` (one-to-one Application), `current_step`, `full_name`, `prn`, `roll_number`, `cohort` (nullable FK Cohort), `date_of_birth`, `phone`, `email`, `guardian_name`, `guardian_relationship`, `guardian_phone`, `address`, `city`, `state`, `pincode`, `previous_qualification`, `previous_institution`, `passing_year` | Resumable onboarding draft, with step range check. |

### faculty — 2 concrete models

| Model / default table | Existing fields | Purpose |
|---|---|---|
| `FacultyProfile` / `faculty_facultyprofile` | `account` (nullable one-to-one AccountProfile), `department` (FK Department), `employee_number`, `designation`, `is_active` | Normalized faculty identity; employee number unique when present. |
| `CourseTeachingAssignment` / `faculty_courseteachingassignment` | `faculty` (FK FacultyProfile), `section` (FK CourseSection), `is_primary` | Teaching allocation; unique faculty/section and lookup index. |

### academics — 9 concrete models

| Model / default table | Existing fields | Purpose |
|---|---|---|
| `StudyMaterial` / `academics_studymaterial` | `course_key` (indexed string, not FK), `owner` (FK AccountProfile), `document` (FK WorkspaceDocument), `details` (JSON), `divisions` (JSON), `deleted`, `views`, `downloads` | Material metadata/access counts tied to workspace course ID. |
| `MaterialAccess` / `academics_materialaccess` | `material` (FK StudyMaterial), `student` (FK AccountProfile), `viewed`, `bookmarked` | Per-account view/bookmark state; unique material/student. |
| `Department` / `academics_department` | `code`, `name`, `is_active` | Department catalog; code/name unique. |
| `Program` / `academics_program` | `department` (FK Department), `code`, `name`, `is_active` | Program catalog; code unique and name unique within department. |
| `AcademicYear` / `academics_academicyear` | `label`, `starts_on`, `ends_on` | Academic year; label unique and valid date ordering. |
| `Term` / `academics_term` | `academic_year` (FK AcademicYear), `name`, `semester_number`, nullable `starts_on`/`ends_on` | Term/semester; unique year/semester and range/date checks. |
| `Cohort` / `academics_cohort` | `program` (FK Program), `academic_year` (FK AcademicYear), `year_of_study`, `section` | Cohort; unique program/year/study-year/section and study-year range check. |
| `Course` / `academics_course` | `department` (FK Department), nullable `program` (FK Program), `code`, `title`, `is_active` | Normalized course catalog; code unique. |
| `CourseSection` / `academics_coursesection` | `course` (FK Course), `term` (FK Term), nullable `cohort` (FK Cohort), `section_code` | Course offering per term; unique course/term/section code. |

### attendance — 4 concrete models

| Model / default table | Existing fields | Purpose |
|---|---|---|
| `AttendanceSession` / `attendance_attendancesession` | `section` (FK CourseSection), `held_on`, `topic`, nullable `recorded_by` (FK AccountProfile) | Class session; section/date index. |
| `AttendanceRecord` / `attendance_attendancerecord` | `session` (FK AttendanceSession), `enrollment` (FK CourseEnrollment), `status` | Per-enrollment presence/absence; unique session/enrollment and enrollment/status index. |
| `AttendanceImportBatch` / `attendance_attendanceimportbatch` | `term` (FK Term), `source_filename`, `replace_existing`, `status`, nullable `imported_by` (FK AccountProfile), nullable `imported_at` | Attendance workbook import lifecycle. |
| `AttendanceImportRecord` / `attendance_attendanceimportrecord` | `batch` (FK AttendanceImportBatch), `enrollment` (FK CourseEnrollment), `attended_sessions`, `conducted_sessions`, `sheet_name`, `source_row` | Per-student import result; unique enrollment/batch, check attended <= conducted, lookup index. |

### examinations — 4 concrete models

| Model / default table | Existing fields | Purpose |
|---|---|---|
| `Assessment` / `examinations_assessment` | `section` (FK CourseSection), `title`, `maximum_marks`, nullable `held_on` | Assessment definition; unique section/title and positive maximum marks. |
| `AssessmentMark` / `examinations_assessmentmark` | `assessment` (FK Assessment), `enrollment` (FK CourseEnrollment), `marks` | Mark per assessment/enrollment; unique pair and nonnegative check. |
| `SemesterResult` / `examinations_semesterresult` | `student` (FK Student), `term` (FK Term), `version`, `status`, nullable self-FK `replaces`, nullable `published_at`, nullable `published_by` (FK AccountProfile) | Versioned result publication/history. |
| `ResultAttempt` / `examinations_resultattempt` | `result` (FK SemesterResult), `enrollment` (FK CourseEnrollment), `attempt_number`, `credits`, `internal_marks`, `external_marks`, nullable `lab_marks`, `total_marks`, `grade`, `grade_points` | Per-course attempt within a result; unique result/enrollment/attempt and mark/credit validity checks. |

### finance — 4 concrete models

| Model / default table | Existing fields | Purpose |
|---|---|---|
| `Invoice` / `finance_invoice` | `invoice_number`, `student` (FK Student), `academic_year` (FK AcademicYear), `amount`, `due_date` | Student bill; unique number, student/due index, positive amount check. |
| `Payment` / `finance_payment` | `invoice` (FK Invoice), `amount`, `method`, `reference`, `paid_on`, nullable `statement_reference`, nullable `statement_date` | Payment and statement reconciliation; positive amount and reference uniqueness/checks. |
| `Refund` / `finance_refund` | `payment` (FK Payment), `amount`, `reason`, `status`, `requested_on`, nullable `reference`, nullable `decided_at`, `decision_note`, nullable `decided_by` (FK AccountProfile) | Refund request/decision; positive amount and reference constraints. |
| `FinancialAward` / `finance_financialaward` | `invoice` (FK Invoice), `title`, `award_type`, `amount`, `status`, `awarded_on` | Scholarship/aid applied to an invoice; positive amount check. |

### mentoring — 2 concrete models

| Model / default table | Existing fields | Purpose |
|---|---|---|
| `MentorAssignment` / `mentoring_mentorassignment` | `student` (FK Student), `faculty` (FK FacultyProfile), `academic_year` (FK AcademicYear), `is_active` | Year-scoped mentoring assignment; unique student/faculty/year plus student/faculty active indexes. |
| `SupportRecord` / `mentoring_supportrecord` | `student` (FK Student), nullable `author` (FK AccountProfile), `record_type`, `title`, `details`, `record_date`, `status` | Student support/mentoring note; student/date index. |

### activities — 11 concrete models

| Model / default table | Existing fields | Purpose |
|---|---|---|
| `WorkspaceActivity` / `activities_workspaceactivity` | `source_key`, `data` (JSON), `deleted` | Active general-activity compatibility record; source key unique. |
| `WorkspaceAllocation` / `activities_workspaceallocation` | `event` (FK WorkspaceActivity), `kind`, `target`, `data` (JSON) | Resource/budget/other allocations for compatibility activities. |
| `WorkspaceAudit` / `activities_workspaceaudit` | `entry` (JSON) | Append-only audit record for compatibility activity operations. |
| `Activity` / `activities_activity` | `title`, `activity_type`, `department` (FK Department), nullable `program` (FK Program), `term` (FK Term), `coordinator` (FK FacultyProfile), `owner` (FK AccountProfile), nullable `club` (FK StudentClub), nullable `room` (FK Room), `target_cohorts` (M2M through ActivityCohort), nullable `event_date`, nullable `starts_at`/`ends_at`, `venue`, `expected_participants`, `planned_budget`, `description`, `learning_objectives`, `status`, `schedule_status` | Normalized activity domain model with budget/time checks and department/date, term/status indexes. |
| `ActivityCohort` / `activities_activitycohort` | `activity` (FK Activity), `cohort` (FK Cohort) | Activity target cohorts; unique activity/cohort. |
| `ActivityOutcomeMapping` / `activities_activityoutcomemapping` | `activity` (FK Activity), `outcome_code`, `mapping_level` | Activity/outcome mapping; unique activity/outcome and level range 1–3. |
| `ActivityApproval` / `activities_activityapproval` | `activity` (FK Activity), `stage`, `decision`, `reason`, `reviewer` (FK AccountProfile), `reviewed_at` | Approval-stage history; stage/time index. |
| `ActivityCompletion` / `activities_activitycompletion` | `activity` (one-to-one Activity), `actual_participants`, `actual_spend`, `proceedings`, `outcomes`, `feedback`, `recommendations`, `status`, `certificates_issued` | Completion report; nonnegative spend check. |
| `ActivityParticipant` / `activities_activityparticipant` | `completion` (FK ActivityCompletion), `student` (FK Student) | Completion participant; unique completion/student. |
| `CompletionReview` / `activities_completionreview` | `completion` (FK ActivityCompletion), `decision`, `comment`, `reviewer` (FK AccountProfile), `reviewed_at` | Completion review history. |
| `ActivityAttachment` / `activities_activityattachment` | `completion` (FK ActivityCompletion), `storage_key`, `original_filename`, `content_type`, nullable `uploaded_by` (FK AccountProfile) | Completion document metadata; unique storage key. |

### clubs — 7 concrete models

| Model / default table | Existing fields | Purpose |
|---|---|---|
| `WorkspaceClub` / `clubs_workspaceclub` | `source_key`, `name`, `short_code`, `department` (string), `description`, `notify_hod` | Active compatibility club catalog; source key and short code unique. |
| `WorkspaceClubRole` / `clubs_workspaceclubrole` | `club` (FK WorkspaceClub), `account` (FK AccountProfile), `designation` | Compatibility club roles; unique club/account. |
| `WorkspaceClubEvent` / `clubs_workspaceclubevent` | `source_key`, `club` (FK WorkspaceClub), nullable `creator` (FK AccountProfile), nullable `poster` (FK WorkspaceDocument), `status`, `date`, `details` (JSON), `deleted`, `registered` (M2M AccountProfile) | Active event proposal/calendar/registration record. |
| `WorkspaceClubAttendance` / `clubs_workspaceclubattendance` | `event` (FK WorkspaceClubEvent), `student` (FK AccountProfile), `prn`, `role`, `status`, nullable `certificate` (FK WorkspaceDocument), `certificate_url` | Attendance/certificate tracking; unique event/PRN. |
| `WorkspaceClubAlert` / `clubs_workspaceclubalert` | `account` (FK AccountProfile), `event` (FK WorkspaceClubEvent), `message` | Club workflow alerts. |
| `StudentClub` / `clubs_studentclub` | `owner` (FK Student), `department` (FK Department), `name`, `focus`, `members` (M2M Student through ClubMembership) | Separate normalized club catalog; unique name within department. |
| `ClubMembership` / `clubs_clubmembership` | `club` (FK StudentClub), `student` (FK Student), `role`, nullable `joined_on` | Normalized club membership; unique club/student. |

### quality — 3 concrete models

| Model / default table | Existing fields | Purpose |
|---|---|---|
| `WorkspaceState` / `quality_workspacestate` | `collection` (string PK), `records` (JSON list), `revision` | Versioned collection storage for the current React workspace, including campus, operations, registers, and evidence. |
| `AcademicRegisterRecord` / `quality_academicregisterrecord` | `register_key`, `title`, `owner_name`, `department` (FK Department), `academic_year` (FK AcademicYear), `status`, nullable `metric_value`, `notes` | Normalized quality-register row; indexed by register/year/department. |
| `QualityEvidence` / `quality_qualityevidence` | `criterion_key`, `title`, `department` (FK Department), `academic_year` (FK AcademicYear), `owner_name`, `status`, `source_url`, `notes`, nullable `activity` (FK Activity), nullable `reviewed_by` (FK AccountProfile), nullable `reviewed_at` | Normalized accreditation evidence; indexed by criterion/year/department. |

### timetable — 3 concrete models

| Model / default table | Existing fields | Purpose |
|---|---|---|
| `PlannerBook` / `timetable_plannerbook` | `name`, `boards` (JSON list), `lessons` (JSON list), `revision` | Active timetable editor snapshot; unique name and optimistic revision. |
| `Room` / `timetable_room` | `name`, `is_active` | Room catalog; case-insensitive trimmed name uniqueness. |
| `TimetableEntry` / `timetable_timetableentry` | `section` (FK CourseSection), `faculty` (FK FacultyProfile), `room` (FK Room), `weekday`, `starts_at`, `ends_at` | Normalized timetable placement; day/time indexes and end-after-start check. |

### Model/migration coverage note

The model apps have migrations in the repository. Current model source is the field inventory source for this report. The project-wide root URL configuration includes the workspace API; app-specific route files for admissions, attendance, finance, examinations, faculty, and mentoring are not all included there. A model and migration existing does not prove the current SPA uses that model or that the app-specific endpoint is reachable from the root URL configuration.

## 4. Model gap analysis

| Frontend feature | Existing model/storage | Required change | Classification | Reason |
|---|---|---|---|---|
| Student directory and onboarding | Student, AccountProfile, Program, Cohort, Term, CourseEnrollment, Application, EnrollmentDraft | None for current data shape; connect onboarding API to these normalized models before treating workspace JSON as source of truth. | Reuse existing model | Fields and links already cover applicant-to-enrollment and student/program/cohort. Current UI instead edits `operations/applicants` and workspace account collections. |
| Admission decision history | ApplicationDecision | No new table. Replace or map JSON history to this model when integrating. | Reuse existing model | Model stores status, reason, actor and timestamp. |
| Faculty directory/teaching assignments | FacultyProfile, AccountProfile, CourseTeachingAssignment | No schema change. Map directory and course assignment IDs to normalized IDs. | Reuse existing model | Required identity, department, active state and course assignment entities exist. |
| Attendance entry/import | AttendanceSession, AttendanceRecord, AttendanceImportBatch, AttendanceImportRecord | No schema change. Connect `campus/attendance` and import workflows to these models if normalized persistence is desired. | Reuse existing model | Models include session, enrollment, status, import source, and batch/result. |
| Assessment/semester results | Assessment, AssessmentMark, SemesterResult, ResultAttempt | No schema change. Replace `campus/assessments`/`campus/semesterResults` JSON adapter only after ID/grade migration mapping is defined. | Reuse existing model | Current schema already represents assessment marks, versioned results and repeat attempts. |
| Finance | Invoice, Payment, Refund, FinancialAward | No schema change. Integrate the UI ledger with existing finance models before production transactions. | Reuse existing model | Core bill, payment/reconciliation, refund, aid entities and amount constraints exist. UI labels demo transactions; it does not transfer funds. |
| Mentor/support | MentorAssignment, SupportRecord, ProfileNotification | No schema change. Decide which student identity source these features should use. | Reuse existing model | Models cover year-scoped mentor assignment and dated support cases; profile-change notifications exist. |
| Student profile | Student, Guardian, StudentGuardian, StudentAddress, PreviousEducation, WorkspaceStudentProfile, WorkspaceDocument | No new field for current flexible sections; select normalized ownership for phone/address/guardian/history before expanding. | Further investigation required | The screen mixes identity in `campus/accounts`, `WorkspaceStudentProfile.sections`, and normalized Student relations. Duplicating the same contact data further would create conflicting sources. |
| Student notices and read receipts | StudentUpdate, WorkspaceDocument, `acknowledged_by` M2M AccountProfile | None. | Reuse existing model | Notice content/audience, optional PDF and per-account acknowledgement already fit. |
| Study material upload/bookmark/view/download | StudyMaterial, MaterialAccess, WorkspaceDocument | No immediate field. Decide a Course vs CourseSection FK only if course source is normalized. | Further investigation required | Current `course_key` matches workspace course IDs; file/details/division/bookmark counters are already persisted. A relational course FK cannot be added safely until those IDs map to Course/Section rows. |
| Timetable builder | PlannerBook; also Room and TimetableEntry | None for current planner contract. Choose either PlannerBook JSON or relational entries as the source of truth. | Further investigation required | UI posts a whole board/lesson snapshot, while normalized TimetableEntry is not the active editor store. Avoid writing both. |
| General activities, approvals, completion and audit | WorkspaceActivity, WorkspaceAllocation, WorkspaceAudit; normalized Activity, ActivityApproval, ActivityCompletion, ActivityParticipant, CompletionReview, ActivityAttachment, ActivityOutcomeMapping, ActivityCohort | No new model. Plan a migration/adapter from JSON to normalized Activity lifecycle if needed. | Further investigation required | The workspace handler currently creates JSON-backed WorkspaceActivity and audit entries; richer normalized equivalents already exist. |
| Student clubs/events/attendance | WorkspaceClub, WorkspaceClubRole, WorkspaceClubEvent, WorkspaceClubAttendance, WorkspaceClubAlert; also StudentClub/ClubMembership | No new model. Resolve which club model family owns production data. | Further investigation required | Two club catalogs and membership/event shapes exist. New tables now would worsen duplication. |
| Academic modules (46 generic registers) | `WorkspaceState` keys `register/<module-id>`; AcademicRegisterRecord exists | No new model for current generic form fields. Further domain-specific persistence needs a requirements pass. | Further investigation required | All current modules share title/owner/department/year/status/optional metric/notes; the UI has no distinct structured entities for each register. |
| NBA evidence/SAR | WorkspaceState `evidence`; QualityEvidence; static `nba-catalog.json` and templates | No new table. Map evidence rows to QualityEvidence only if the normalized store becomes authoritative. | Reuse existing model | Criterion/title/department/year/owner/status/link/notes and review fields fit existing QualityEvidence; the catalog is reference data. |
| User/role permissions | AccountProfile, AccountPermission, Django auth User | None. | Reuse existing model | Existing account and add-on permission schema represents current roles. |
| Dashboard, cohort reports and exports | Source models/WorkspaceState plus calculated frontend/backend summaries | None. | No database change | A metric/report output is derived. Persist source records and calculation/version metadata only if a future audit requirement calls for it. |
| Theme and display preferences | Browser local storage | None. | No database change | Current behavior is browser-specific preference storage. |

## 5. Proposed new Django models

**None proposed for immediate implementation.** No current implemented form requires a persistent entity that cannot be represented by an existing normalized model or the existing versioned workspace collection contract.

Do not create separate “notice”, “student”, “payment”, “attendance”, “activity”, “club”, “evidence”, or “timetable” tables solely because those pages exist: those entities already have models. The 46 Academic modules registers are intentionally generic at this UI stage; creating 46 models from their titles would invent requirements.

Future normalization candidates are decisions, not approved new models:

1. Confirm a single Activity owner: either migrate `WorkspaceActivity.data` into `Activity` and its lifecycle children, or explicitly retain the compatibility model. Existing normalized fields cover current activity forms; no new completion or approval model is evident.
2. Confirm a single Club owner: migrate `WorkspaceClub*` data into `StudentClub`/`ClubMembership` plus an event model if the existing club-event model remains necessary. `WorkspaceClubEvent` already serves the current API, so creating a third club/event representation is not justified.
3. Decide whether `StudyMaterial.course_key` should point to `Course` or `CourseSection`. This requires a stable ID mapping and term/division ownership decision first.
4. For each generic register that later gains unique required fields, validation, permissions, or lifecycle, specify those requirements and then compare to `AcademicRegisterRecord`/`QualityEvidence` before proposing an app-specific model.

No speculative field list is supplied for these candidates because the current frontend does not establish the missing business rules or target relationship.

## 6. Existing model modifications

**Immediate additions: none.** In particular:

- Study-material `unit_number`, category, description, publication state, original file name and target divisions are stored in existing `StudyMaterial.details`/`divisions` JSON and `WorkspaceDocument`.
- Audit-log properties are stored in existing `WorkspaceAudit.entry`; account audit properties are stored in `AuditEvent`.
- Activity/club-specific fields currently stored under workspace JSON have existing compatibility columns. The normalized Activity models also already contain core event, approval, completion, participant and attachment fields.
- The new local preview provider uses browser storage; it must not be interpreted as a request for backend columns.

The only candidate field/relationship review is the string `StudyMaterial.course_key`. Replacing it with an FK has data-migration impact (existing key strings and workspace courses); it is **not** a proposed migration until course identity is normalized.

## 7. Relationship analysis

| Source model | Relationship | Target model | Cardinality | Reason |
|---|---|---|---|---|
| AccountProfile | OneToOne | Django user | 1:1 | Login identity to ERP role/profile. |
| Student | OneToOne (nullable) | AccountProfile | 1:0..1 | Student academic record can link to a login. |
| FacultyProfile | OneToOne (nullable) | AccountProfile | 1:0..1 | Faculty employment record to login. |
| Program | FK | Department | many:1 | Program organization. |
| Cohort | FK | Program and AcademicYear | many:1 to each | Year/program cohort. |
| CourseSection | FK | Course, Term, optional Cohort | many:1 | Term-specific course offering. |
| CourseTeachingAssignment | FK | FacultyProfile and CourseSection | many:1 to each | Teaching allocations. |
| Student | FK | Program, Cohort, optional entry Term | many:1 | Student academic placement. |
| StudentGuardian | FK/FK | Student and Guardian | many:1 to each | Join entity for role/primary/emergency metadata. |
| CourseEnrollment | FK/FK | Student and CourseSection | many:1 to each | Enrollment; pair unique. |
| Application | FK/FK/O2O | Program, intake Term, optional enrolled Student | many:1 and 1:0..1 | Applicant-to-course structures and resulting student. |
| ApplicationDecision / EnrollmentDraft | FK / OneToOne | Application | many:1 / 1:1 | Decision history and one current draft. |
| AttendanceSession | FK | CourseSection | many:1 | A class session in an offering. |
| AttendanceRecord | FK/FK | AttendanceSession and CourseEnrollment | many:1 to each | A status for one enrollment in one session. |
| Assessment / AssessmentMark | FK / FK+FK | CourseSection; Assessment and CourseEnrollment | standard | Assessment marks by enrolled learner. |
| SemesterResult / ResultAttempt | FK/FK, nullable self-FK | Student, Term, AccountProfile; result, CourseEnrollment | standard | Versioned semester publication and course attempts. |
| Invoice / Payment / Refund / FinancialAward | FK chain | Student/AcademicYear, Invoice, Payment, Invoice | standard | Billing, receipts, refunds and awards. |
| MentorAssignment / SupportRecord | FK | Student, FacultyProfile, AcademicYear, AccountProfile author | many:1 | Student support history. |
| WorkspaceDocument | FK | AccountProfile owner | many:1 | File ownership. |
| StudentUpdate | FK + M2M | AccountProfile author, WorkspaceDocument, AccountProfile acknowledgers | standard | Notice target/read relationships and optional attachment. |
| WorkspaceStudentProfile | OneToOne | AccountProfile | 1:1 | Flexible profile sections. |
| Activity | FK/M2M | Department, Program, Term, FacultyProfile, AccountProfile, StudentClub, Room, Cohort | standard; cohorts through ActivityCohort | Activity planning and scopes. |
| ActivityApproval/ActivityCompletion | FK / OneToOne | Activity; completion reviews/participants via child models | history/1:1 | Review and closeout lifecycle. |
| StudentClub / ClubMembership | FK/FK through M2M | Student, Department; StudentClub and Student | many:1 | Normalized club owner/member relationship. |
| WorkspaceClubEvent | FK + M2M | WorkspaceClub, AccountProfile creator, WorkspaceDocument poster, AccountProfile registrants | standard | Active compatibility event lifecycle. |
| QualityEvidence | FK | Department, AcademicYear, optional Activity, optional reviewer AccountProfile | many:1 | Evidence scope and review. |
| TimetableEntry | FK | CourseSection, FacultyProfile, Room | many:1 | Normalized scheduled placement. |

### ER diagram (focused on core relational ownership)

The diagram shows existing models only. JSON compatibility collections and duplicate club/activity paths are shown separately so they are not mistaken for proposed relational models.

```mermaid
erDiagram
  AUTH_USER ||--|| ACCOUNT_PROFILE : has
  ACCOUNT_PROFILE ||--o| STUDENT : linked
  ACCOUNT_PROFILE ||--o| FACULTY_PROFILE : linked
  DEPARTMENT ||--o{ PROGRAM : contains
  DEPARTMENT ||--o{ COURSE : owns
  PROGRAM ||--o{ COHORT : groups
  ACADEMIC_YEAR ||--o{ COHORT : groups
  ACADEMIC_YEAR ||--o{ TERM : contains
  COURSE ||--o{ COURSE_SECTION : offered_as
  TERM ||--o{ COURSE_SECTION : scheduled_in
  COHORT o|--o{ COURSE_SECTION : targets
  PROGRAM ||--o{ STUDENT : admits
  COHORT ||--o{ STUDENT : places
  STUDENT ||--o{ COURSE_ENROLLMENT : enrolls
  COURSE_SECTION ||--o{ COURSE_ENROLLMENT : includes
  APPLICATION }o--|| PROGRAM : applies_to
  APPLICATION }o--|| TERM : intake
  APPLICATION ||--o{ APPLICATION_DECISION : history
  APPLICATION ||--o| ENROLLMENT_DRAFT : draft
  STUDENT ||--o{ INVOICE : billed
  INVOICE ||--o{ PAYMENT : paid_by
  PAYMENT ||--o{ REFUND : refunded
  INVOICE ||--o{ FINANCIAL_AWARD : credited
  COURSE_SECTION ||--o{ ATTENDANCE_SESSION : has
  ATTENDANCE_SESSION ||--o{ ATTENDANCE_RECORD : records
  COURSE_ENROLLMENT ||--o{ ATTENDANCE_RECORD : attendance
  STUDENT ||--o{ SEMESTER_RESULT : receives
  TERM ||--o{ SEMESTER_RESULT : for
  ACTIVITY ||--o{ ACTIVITY_APPROVAL : reviewed
  ACTIVITY ||--o| ACTIVITY_COMPLETION : closes
  STUDENT ||--o{ ACTIVITY_PARTICIPANT : attends
  STUDENT ||--o{ CLUB_MEMBERSHIP : joins
  STUDENT_CLUB ||--o{ CLUB_MEMBERSHIP : has
  DEPARTMENT ||--o{ STUDENT_CLUB : sponsors
  DEPARTMENT ||--o{ QUALITY_EVIDENCE : scopes
  ACADEMIC_YEAR ||--o{ QUALITY_EVIDENCE : scopes
  COURSE_SECTION ||--o{ TIMETABLE_ENTRY : schedules
  FACULTY_PROFILE ||--o{ TIMETABLE_ENTRY : teaches
  ROOM ||--o{ TIMETABLE_ENTRY : hosts
  WORKSPACE_STATE }o--|| WORKSPACE_COLLECTION : stores_json_rows
```

`WORKSPACE_COLLECTION` is a conceptual label for rows in `WorkspaceState.records`, not another Django model/table. `WorkspaceActivity` and `WorkspaceClub*` are existing compatibility model families and intentionally are not drawn as duplicate edges to the normalized Activity/StudentClub family.

## 8. Workspace compatibility analysis

### What the current API persists

`/api/workspace/state` is backed by `quality.WorkspaceState`. Each collection row has a string key, a JSON list of record objects, and a revision. The workspace writer checks that incoming values are lists, IDs are strings and unique within the list, and the optimistic revision matches. `seed_wadia` initializes collections from the demo fixture under `campus/*`, `operations/*`, `register/*`, and `evidence`.

The state snapshot is a **hybrid**, not a single normalized ORM query:

- Campus directories, many attendance/assessment/support records, operations/applicants/bills/payments/refunds/awards, generic registers and evidence are `WorkspaceState.records` JSON.
- Timetable boards and lessons are read/written through `PlannerBook` JSON.
- Notices and read receipts use `StudentUpdate` and its attachment/acknowledgement relations.
- Student profile sections use `WorkspaceStudentProfile.sections` JSON; documents use `WorkspaceDocument`.
- Study materials use `StudyMaterial` and `MaterialAccess`, but course definitions and IDs are still read from the workspace course collection.
- General activity feeds use `WorkspaceActivity.data`, allocation rows use `WorkspaceAllocation`, and activity audit uses `WorkspaceAudit.entry`.
- Clubs/events/registrations/attendance use `WorkspaceClub*` normalized rows whose event-specific fields are in `WorkspaceClubEvent.details` JSON.
- Account identity and permissions use `AccountProfile`/`AccountPermission`; generic campus-account rows also carry fields in JSON.

### Overlap and ownership recommendations

| Domain | Current compatibility owner | Existing normalized alternative | Recommendation |
|---|---|---|---|
| Student | `campus/accounts` and profile-section JSON | Student, Guardian, StudentGuardian, StudentAddress, PreviousEducation, CourseEnrollment | Keep the current adapter for compatibility; choose canonical identity/contact fields before adding profile columns. Migrate through explicit IDs and preserve PRN/roll constraints. |
| Admissions | `operations/applicants` JSON | Application, ApplicationDecision, EnrollmentDraft | Map IDs/history to normalized rows before enabling both paths. Do not dual-write. |
| Attendance / exams | `campus/attendance`, `campus/assessments`, `campus/semesterResults` JSON | AttendanceSession/Record/Import*; Assessment/Mark/SemesterResult/Attempt | Existing tables appear sufficient; API and fixture mapping are the gap. |
| Finance | `operations/bills/payments/refunds/awards` JSON | Invoice, Payment, Refund, FinancialAward | Existing tables appear sufficient. Treat normalization as important before real financial posting; current UI is demo ledger only. |
| Timetable | `PlannerBook.boards/lessons` JSON | Room, TimetableEntry | Choose one source of truth. The current board configuration is richer than TimetableEntry and may need a mapping/design before switching. |
| Activities | `WorkspaceActivity.data`, WorkspaceAllocation, WorkspaceAudit | Activity and lifecycle children; Account AuditEvent | Avoid dual ownership. A deliberate migration can map current JSON fields into existing relational children; use WorkspaceAudit only if compatibility audit remains its own stream. |
| Clubs | WorkspaceClub/WorkspaceClubEvent/attendance/role/alert | StudentClub/ClubMembership; Activity can reference StudentClub | Resolve duplicate club catalogs before adding fields/models. Current API and seed use WorkspaceClub. |
| Quality | WorkspaceState `register/*` and `evidence` | AcademicRegisterRecord, QualityEvidence | Keep generic JSON while the UI remains generic; map stable registers/evidence into normalized rows only after record semantics/ownership are approved. |
| Material | StudyMaterial plus string course key | Course/CourseSection, MaterialAccess | Current model works with workspace course IDs. Choose the FK target during course normalization. |

### Workspace behavior risks (not schema requests)

- JSON allows frontend evolution without migrations but does not give each collection a typed database schema or foreign-key enforcement. API-level checks and revision locks are therefore important.
- IDs and field names are shared by JavaScript and Python. Workspace migrations need explicit JSON versioning/mapping; changing `id`, `status`, or nested shapes can break old browser and database snapshots.
- WorkspaceState optimistic revision is global to the workspace snapshot and prevents stale writes, but it is not a per-collection conflict model.
- Preview local-storage rows are local to one browser and must never be described as PostgreSQL-saved data.
- `WorkspaceDocument.content` stores bytes in the relational database. For larger production files, object storage and metadata/reference tables may be a scaling decision; it is not required by the observed frontend fields.

## 9. Data integrity and business rules

### Existing protections relevant to the UI

- Identity: AccountProfile one-to-one auth user; Student's normalized PRN is unique after case/space normalization; roll number is unique within cohort; account permission add-ons are unique.
- Academics: unique program code and department/name; academic year end >= start; term year/semester uniqueness, semester/date checks; unique cohort tuple and year range; unique course code and course/term/section code.
- Student enrollment: unique Student/CourseSection; guardian pair unique and conditional one-primary guardian; one-to-one address and previous-education rows.
- Admissions: unique application number; one EnrollmentDraft per application; decision timestamps and scope indexes.
- Attendance/exams: one attendance record per session/enrollment; valid import session totals; one mark per assessment/enrollment and nonnegative marks; result version/attempt uniqueness and grade/mark range checks.
- Finance: positive invoice/payment/refund/award amounts, references/statement identity constraints, indexes for student invoices and invoice payments.
- Activities: nonnegative planned/actual spend; valid start/end ordering; unique activity/cohort and activity/outcome; outcome level 1–3; unique completion participant.
- Clubs: unique club roles, event/PRN attendance, department/club name and club/student membership.
- Timetable: normalized entries have end-after-start checks and lookup indexes. The current PlannerBook service validates board/day/period scope and faculty/room/division overlaps in Python inside a transaction; those overlap rules are not database exclusion constraints.
- Compatibility state: collection primary key; service validates unique record IDs per submitted list and revision match. JSON nested references are not foreign keys.

### Additional integrity decisions to make before normalization

1. Choose canonical identity keys for workspace ID, username, UUID model PK, PRN, and course key; document conversion rules.
2. Preserve audit history during transitions. WorkspaceAudit has append-only enforcement from its migrations; account AuditEvent and workspace audit are separate streams today.
3. Keep deletion behavior consistent: current normalized records commonly use `PROTECT` for institutional history and `CASCADE` for child links; workspace events use soft-delete flags. Decide archival rules before translating deletes.
4. Ensure finance reconciliation/refund updates run transactionally against one invoice/payment; the normalized models support relationships, while the present demo reducer is frontend state.
5. If normalized timetable entries become active, enforce schedule conflict rules under concurrent writes (transaction/locking or a PostgreSQL exclusion strategy), not only client-side checks.
6. Profile sections contain health/family data. Apply role-level visibility, change audit and least-privilege policy if those JSON sections are split or moved; do not copy sensitive JSON into another model.

No new database-level check/index/unique constraint is proposed solely from the latest frontend edits. Any stronger rules above need product confirmation and existing-data review.

## 10. PostgreSQL environment configuration audit

### Current settings behavior

- `settings.py` reads `DJANGO_SECRET_KEY`, `DJANGO_DEBUG`, `DJANGO_DB_ENGINE`, `DJANGO_SQLITE_PATH`, `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_HOST`, `POSTGRES_PORT`, `DATABASE_URL`/`POSTGRES_URL`, `WADIA_HOSTED_DEMO`, and host/CSRF variables from the process environment.
- It does **not** load a `.env` file itself (`python-dotenv`/`load_dotenv` is not used). A developer must export variables or use a launcher that loads them.
- SQLite defaults for local debug (`DJANGO_DEBUG=1`); production defaults to PostgreSQL. `WADIA_HOSTED_DEMO=1` rejects SQLite and requires a PostgreSQL URL.
- When `DATABASE_URL` or `POSTGRES_URL` is present with PostgreSQL selected, settings parse it and override the individual PostgreSQL connection values. This is compatible with Render's `DATABASE_URL` connection string.
- `render.yaml` provisions a PostgreSQL database and supplies `DATABASE_URL` from its connection string, sets `WADIA_HOSTED_DEMO=1`, and generates `DJANGO_SECRET_KEY`; it does not hardcode a DB password. `DEBUG` is disabled through `DJANGO_DEBUG=0`.
- The root `.gitignore` ignores `.env` and `.env.*` but re-includes `.env.example`. This is the correct exclusion pattern; the local real environment file was not read or copied into this report.

### Configuration gap

The current `backend/.env.example` uses `SECRET_KEY`, `DEBUG`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_HOST`, `DB_PORT`, and `ALLOWED_HOSTS`. Those names do **not** match the names read by this settings module. As written, copying that example to `backend/.env` and expecting Django to load it will not configure the app. It is also not loaded automatically. The example is placeholder-only and safe to commit, but should be aligned in a later configuration task; this mission explicitly does not modify it.

Expected local keys for this codebase are `DJANGO_SECRET_KEY`, `DJANGO_DEBUG`, `DJANGO_DB_ENGINE`, and either `DATABASE_URL`/`POSTGRES_URL` or `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_HOST`, `POSTGRES_PORT`. `DJANGO_ALLOWED_HOSTS` and `DJANGO_CSRF_TRUSTED_ORIGINS` are the configured names, not `ALLOWED_HOSTS`. This report does not include any actual values.

## 11. Implementation priority

This is a recommended sequence for any separately authorized backend-integration phase; it is not permission to implement it now.

| Priority | Work | Why / boundary |
|---|---|---|
| Critical | Choose and document the source of truth for each domain that has both `WorkspaceState`/compatibility storage and normalized models. | Prevent divergent duplicate records before backend/API work. Start with students/admissions, finance, attendance/exams, activities/clubs, timetable and quality. |
| Critical | Map workspace IDs and fixture records to existing model UUIDs/codes, define transactional import/backfill and rollback. | Existing user/demo data must not be orphaned or silently duplicated. |
| High | Connect the main SPA API handlers to existing normalized admissions, finance, attendance, examination and mentoring models where that is the approved owner. | Current screen writes for these domains are primarily JSON even though tables exist. This is API/service work; likely no new schema. |
| High | Resolve the duplicate Activity and club model families; preserve WorkspaceAudit append-only history. | Both relational and compatibility structures already persist overlapping records. |
| High | Define course identity/section semantics for StudyMaterial and timetable before adding a relationship. | Course IDs currently originate in JSON; current string keys cannot be safely converted without a mapping. |
| Medium | Decide whether student profile identity/family/health/career values remain JSON or move into existing normalized Student/Guardian/address/education models. | Avoid conflicting copies of personal and sensitive data. |
| Medium | Document/test integrity rules at service and transaction boundaries, especially timetable conflicts, finance reconciliation and status transitions. | Existing constraints cover many scalar rules; cross-row rules need coordinated writes. |
| Low | Normalize individual generic Academic modules only if a module gets distinct required fields, relational reporting, or independent lifecycle rules. | The present UI shares one generic record schema; modeling all register labels now would be speculative. |

## Explicit proposed database change list for review

1. **Approve now:** no new tables, fields, relationships, migrations, or constraint changes from this analysis.
2. **Approve separately if desired:** an API/data migration plan to use existing normalized models instead of workspace JSON for established domains.
3. **Do not approve yet:** a foreign key for `StudyMaterial.course_key`; determine Course vs CourseSection and map workspace IDs first.
4. **Do not approve yet:** new tables for generic Academic module labels; obtain distinct field, lifecycle, relationship and reporting requirements first.
5. **Configuration follow-up only:** correct the names/loading behavior in `backend/.env.example` in a separate authorized task. Render's managed `DATABASE_URL` path is already supported.

## Inspection notes

- Inspected the 19 top-level page routes, relevant React components/data services, local-storage preview provider, static datasets, Django model files, migrations, root and workspace URLs, workspace handlers, seed command/fixture path, settings, requirements and Render blueprint.
- Count: **65 concrete models**, **19 top-level frontend pages/modules**, and **46 generic Academic register types**.
- No database connection was opened, no migrations were applied, no tests were run, and no model/API/deployment/frontend code was modified as part of this analysis.
