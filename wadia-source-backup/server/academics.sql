CREATE TABLE IF NOT EXISTS academic_departments (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS subjects (
  id TEXT PRIMARY KEY, code TEXT NOT NULL, name TEXT NOT NULL, short_name TEXT NOT NULL,
  course_type TEXT NOT NULL CHECK(course_type IN ('THEORY','LAB','ELECTIVE','AUDIT')),
  credits REAL, lecture_hours REAL, tutorial_hours REAL, practical_hours REAL,
  semester INTEGER NOT NULL CHECK(semester BETWEEN 1 AND 8),
  department_id INTEGER NOT NULL REFERENCES academic_departments(id),
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS subjects_department ON subjects(department_id);
CREATE TABLE IF NOT EXISTS student_subject_enrollments (
  id TEXT PRIMARY KEY, student_id TEXT NOT NULL REFERENCES person(id), subject_id TEXT NOT NULL REFERENCES subjects(id),
  academic_year TEXT NOT NULL, semester INTEGER NOT NULL, division TEXT NOT NULL, lab_batch TEXT,
  status TEXT NOT NULL CHECK(status IN ('ACTIVE','DROPPED')), created_at TEXT NOT NULL,
  UNIQUE(student_id, subject_id, academic_year, semester)
);
CREATE INDEX IF NOT EXISTS enrollments_subject ON student_subject_enrollments(subject_id, academic_year, semester);
CREATE TABLE IF NOT EXISTS faculty_subject_allocations (
  id TEXT PRIMARY KEY, faculty_id TEXT NOT NULL REFERENCES person(id), subject_id TEXT NOT NULL REFERENCES subjects(id),
  academic_year TEXT NOT NULL, semester INTEGER NOT NULL, division TEXT NOT NULL, lab_batch TEXT,
  role TEXT NOT NULL CHECK(role IN ('PRIMARY','CO_FACULTY','LAB_ASSISTANT')),
  is_active INTEGER NOT NULL CHECK(is_active IN (0,1)), created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS allocations_unique ON faculty_subject_allocations(faculty_id, subject_id, academic_year, semester, division, coalesce(lab_batch,''), role);
CREATE INDEX IF NOT EXISTS allocations_subject ON faculty_subject_allocations(subject_id, academic_year, semester);
CREATE TABLE IF NOT EXISTS study_materials (
  id TEXT PRIMARY KEY, subject_id TEXT NOT NULL REFERENCES subjects(id),
  uploaded_by_faculty_id TEXT NOT NULL REFERENCES person(id),
  academic_year TEXT NOT NULL, semester INTEGER NOT NULL, title TEXT NOT NULL, description TEXT,
  unit_number INTEGER NOT NULL CHECK(unit_number BETWEEN 0 AND 6),
  category TEXT NOT NULL CHECK(category IN ('LECTURE_NOTES','PPT_SLIDES','LAB_MANUAL','QUESTION_BANK','REFERENCE')),
  file_url TEXT NOT NULL, original_file_name TEXT NOT NULL, file_type TEXT NOT NULL CHECK(file_type IN ('PDF','PPT','PPTX')),
  file_size_bytes INTEGER NOT NULL, target_divisions TEXT NOT NULL CHECK(json_valid(target_divisions)),
  is_published INTEGER NOT NULL DEFAULT 1 CHECK(is_published IN (0,1)),
  view_count INTEGER NOT NULL DEFAULT 0, download_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT,
  document_id TEXT NOT NULL UNIQUE REFERENCES document(id)
);
CREATE INDEX IF NOT EXISTS materials_subject ON study_materials(subject_id, academic_year, semester, deleted_at);
CREATE INDEX IF NOT EXISTS materials_uploader ON study_materials(uploaded_by_faculty_id);
CREATE TABLE IF NOT EXISTS study_material_targets (
  material_id TEXT NOT NULL REFERENCES study_materials(id), division TEXT NOT NULL, lab_batch TEXT NOT NULL DEFAULT '',
  PRIMARY KEY(material_id, division, lab_batch)
);
CREATE TABLE IF NOT EXISTS student_material_bookmarks (
  id TEXT PRIMARY KEY, student_id TEXT NOT NULL REFERENCES person(id),
  material_id TEXT NOT NULL REFERENCES study_materials(id), is_viewed INTEGER NOT NULL DEFAULT 0,
  is_bookmarked INTEGER NOT NULL DEFAULT 0, last_accessed_at TEXT, UNIQUE(student_id, material_id)
);
CREATE INDEX IF NOT EXISTS bookmarks_material ON student_material_bookmarks(material_id);
