CREATE TABLE IF NOT EXISTS clubs (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, short_code TEXT NOT NULL UNIQUE COLLATE NOCASE,
  logo_url TEXT, description TEXT NOT NULL, department_id INTEGER REFERENCES academic_departments(id),
  is_active INTEGER NOT NULL DEFAULT 1, notify_hod INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS clubs_department ON clubs(department_id, is_active);
CREATE TABLE IF NOT EXISTS club_memberships (
  id TEXT PRIMARY KEY, club_id TEXT NOT NULL REFERENCES clubs(id), user_id TEXT NOT NULL REFERENCES person(id),
  user_type TEXT NOT NULL CHECK(user_type IN ('FACULTY','STUDENT')), role_title TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1, assigned_by_admin_id TEXT REFERENCES person(id), created_at TEXT NOT NULL,
  UNIQUE(club_id,user_id)
);
CREATE INDEX IF NOT EXISTS club_memberships_user ON club_memberships(user_id,is_active);
CREATE UNIQUE INDEX IF NOT EXISTS one_student_club ON club_memberships(user_id) WHERE user_type='STUDENT' AND is_active=1;
CREATE TABLE IF NOT EXISTS club_events (
  id TEXT PRIMARY KEY, club_id TEXT NOT NULL REFERENCES clubs(id), created_by_student_id TEXT REFERENCES person(id),
  title TEXT NOT NULL, slug TEXT NOT NULL UNIQUE, short_description TEXT NOT NULL, full_description TEXT NOT NULL,
  thumbnail_url TEXT REFERENCES document(id), event_date TEXT NOT NULL, start_time TEXT NOT NULL, end_time TEXT NOT NULL,
  venue_name TEXT NOT NULL, room_number TEXT NOT NULL, expected_participants INTEGER NOT NULL CHECK(expected_participants>0),
  status TEXT NOT NULL CHECK(status IN ('DRAFT','PENDING_APPROVAL','CHANGES_REQUESTED','APPROVED_PUBLISHED','REJECTED','COMPLETED')),
  reviewer_faculty_id TEXT REFERENCES person(id), reviewer_remarks TEXT, reviewed_at TEXT, created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL, deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS club_calendar ON club_events(event_date,status,deleted_at);
CREATE INDEX IF NOT EXISTS club_event_queue ON club_events(club_id,status,deleted_at);
CREATE TABLE IF NOT EXISTS event_attendances (
  id TEXT PRIMARY KEY, event_id TEXT NOT NULL REFERENCES club_events(id), student_prn TEXT NOT NULL,
  student_id TEXT REFERENCES person(id), participation_role TEXT NOT NULL CHECK(participation_role IN ('ATTENDEE','ORGANIZER','VOLUNTEER','WINNER')),
  attendance_status TEXT NOT NULL CHECK(attendance_status IN ('PRESENT','ABSENT')),
  certificate_url TEXT, certificate_document_id TEXT REFERENCES document(id), certificate_issued_at TEXT,
  marked_by_student_id TEXT REFERENCES person(id), verified_at TEXT NOT NULL, created_at TEXT NOT NULL,
  UNIQUE(event_id,student_prn)
);
CREATE INDEX IF NOT EXISTS attendance_prn ON event_attendances(student_prn);
CREATE INDEX IF NOT EXISTS attendance_student ON event_attendances(student_id,attendance_status);
CREATE TABLE IF NOT EXISTS club_event_registration (
  event_id TEXT NOT NULL REFERENCES club_events(id), student_id TEXT NOT NULL REFERENCES person(id),
  registered_at TEXT NOT NULL, PRIMARY KEY(event_id,student_id)
);
CREATE TABLE IF NOT EXISTS club_alerts (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES person(id), event_id TEXT NOT NULL REFERENCES club_events(id),
  message TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS club_alerts_user ON club_alerts(user_id,created_at);
