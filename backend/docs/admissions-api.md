# Admissions API

All endpoints are mounted at `/api/admissions/` and require the existing authenticated Django session plus an active `super_admin` ERP profile. Admissions applicants do not have an ownership link or a separate login role in the current schema, so this API does not expose applicant self-service access.

## Applications

| Method | Path | Behavior |
| --- | --- | --- |
| GET | `/applications/` | Paginated application list. Supports `search`, `status`, `program`, `intake_term`, `academic_year`, `created_after`, and `created_before`. |
| POST | `/applications/` | Creates and submits an application with initial status `submitted`. Body: `application_number`, `applicant_name`, `program`, `intake_term`. Returns `201`. |
| GET | `/applications/{id}/` | Application details, academic labels, linked student PRN if enrolled, and decision history. |
| PUT/PATCH | `/applications/{id}/` | Updates applicant name, application number, program, or intake term while the application is not admitted, rejected, or enrolled. |
| GET | `/applications/{id}/decision-history/` | Ordered decision history for the application. |
| POST | `/applications/{id}/decisions/` | Records a controlled status transition. Body: `status` (`under_review`, `waitlisted`, `admitted`, or `rejected`) and nonempty `reason`. Returns application and decision with `201`. |
| POST | `/applications/{id}/review/` | Moves an eligible application to `under_review`. Body: `reason`. |
| POST | `/applications/{id}/approve/` | Admits an eligible application. Body: `reason`. |
| POST | `/applications/{id}/reject/` | Rejects an eligible application. Body: `reason`. |
| POST | `/applications/{id}/enrollment-draft/` | Creates a draft for an admitted application (`201`) or returns its existing draft (`200`). |

Applications are submitted when created because the existing model has no draft/submission timestamp or draft status. The API does not invent a submission field or application status.

## Decisions

| Method | Path | Behavior |
| --- | --- | --- |
| GET | `/decisions/` | Paginated decision list; supports `search`, `status`, `application`, `program`, `intake_term`, `academic_year`, and date filters. |
| GET | `/decisions/{id}/` | Decision detail, including application and recording administrator. |

Decision records are append-only through this API. Creating one directly, editing one, or deleting one is not supported; use the application workflow actions.

## Enrollment drafts

| Method | Path | Behavior |
| --- | --- | --- |
| GET | `/enrollment-drafts/` | Paginated draft list; supports `search`, `status`, `application`, `program`, `intake_term`, `academic_year`, and `cohort`. |
| GET | `/enrollment-drafts/{id}/` | Draft details and completion/student summary. |
| PUT/PATCH | `/enrollment-drafts/{id}/` | Saves wizard fields and current step (0–4). Cohort must match the application program and intake academic year. Completed drafts are read-only. |
| POST | `/enrollment-drafts/{id}/complete/` | Explicitly completes enrollment. With `{}` it validates and creates normalized Student, Guardian link, address, and previous education records. With `{"student_id":"<uuid>"}` it links a compatible existing Student without duplicating their related records. It then links the student to the application and marks step 4. Creation returns `201`; association or retry returns `200`. |

List endpoints use page-number pagination with default `page_size=25` and maximum 100. Application decisions cannot be repeated after an application is admitted or rejected. Enrollment completion requires all student, guardian, address, previous-education, and cohort fields. A missing field returns `400`; invalid state or duplicate records return `409` where applicable.

## Enrollment implementation notes

- Enrollment creates `Student` with `account=None`; account/login provisioning is not represented by the Admissions workflow.
- `Application.enrolled_student` is the completion marker already present in the schema. It makes retries idempotent without adding a completion column.
- Student creation and related normalized records are wrapped in one database transaction. PRN and cohort roll-number uniqueness constraints remain enforced by the Student model/database.
- Existing-student association checks program, intake year, optional draft cohort/PRN, entry term, and whether another application already references the student.
- `EnrollmentDraft` remains a preparation record and does not itself create a Student until the explicit `/complete/` action.
