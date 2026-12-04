# Faculty API

The normalized Faculty API is mounted at `/api/faculty/` and uses the existing Django session authentication and active `AccountProfile`. No login, account, or workspace behavior is changed.

## Faculty profiles

| Method | Path | Access and behavior |
| --- | --- | --- |
| GET | `/` | Paginated faculty directory. Super Admins see all profiles; Faculty users see their own linked profile; Students can read active profiles. |
| POST | `/` | Super Admin only. Creates a profile. Body: `account` (active Faculty AccountProfile UUID or null), `department` (active Department UUID), `employee_number` (optional), `designation`, and `is_active`. Returns the profile with department/account labels and assignment count (`201`). |
| GET | `/{id}/` | Profile details. Faculty users can retrieve only their own linked profile. |
| PUT/PATCH | `/{id}/` | Super Admin can update all profile fields. Faculty can PATCH only their own `designation`. |
| DELETE | `/{id}/` | Super Admin only. Deactivates the FacultyProfile and preserves account, assignments, and timetable references (`204`). |
| GET | `/{id}/assignments/` | Super Admin or the profile owner. Paginated teaching assignments with course, section, term, academic year, and cohort details. |
| GET | `/{id}/workload/` | Super Admin or the profile owner. Returns `assignment_count`, `assigned_sections`, and counts grouped by term and academic year. |

Directory filters: `department`, `designation` (contains), `employee_number` (contains), and `is_active=true|false`. Search supports employee number, designation, account display name, and department. Ordering supports `employee_number`, `designation`, department/account name, `is_active`, and creation time.

## Teaching assignments

| Method | Path | Access and behavior |
| --- | --- | --- |
| GET | `/teaching-assignments/` | Paginated list. Super Admins see all assignments; Faculty users see their own. |
| POST | `/teaching-assignments/` | Super Admin only. Body: `faculty` UUID, `section` UUID, and optional `is_primary`. Returns the expanded assignment (`201`). |
| GET | `/teaching-assignments/{id}/` | Super Admin or the assigned faculty member. |
| PUT/PATCH | `/teaching-assignments/{id}/` | Super Admin only. Updates faculty, section, and/or `is_primary`. |
| DELETE | `/teaching-assignments/{id}/` | Super Admin only. Deletes the assignment record (`204`); existing timetable entries remain intact because they reference FacultyProfile and CourseSection independently. |

Assignment filters: `faculty`, `section`, `course`, `department`, `term`, `academic_year` (UUIDs), and `is_primary=true|false`. Search supports faculty employee number/name/department, course code/title, section, term, and year. Ordering supports faculty, course, section, term, primary flag, and creation time.

Both list endpoints use page-number pagination (`page`, `page_size`), default size 25 and maximum 100. Invalid IDs/filters and relationship validation errors return `400`; duplicate database conflicts return `409`.

## Assignment validation and module relationships

- Only active faculty profiles can be assigned. A linked account must remain an active Faculty account.
- The faculty department must match the course department. The course, department, and any linked course/cohort programs must be active and internally consistent; a cohort academic year must match the section term's year.
- The model's unique `(faculty, section)` constraint is preserved. Different faculty members can be assigned to the same section; the API does not invent a one-faculty-per-section rule.
- Academic year and term are returned from the section's existing Term relationship; no duplicate values are stored on assignments.
- Timetable entries directly reference FacultyProfile. Attendance and Examinations reference sections/enrollments, not FacultyProfile, so the API does not add new links to those apps.
- Workload is assignment count by term. There is no hours-per-week field in the current models, so this API does not estimate teaching hours.
