import { randomUUID } from 'node:crypto'
import { activeYear } from '../src/campusData.js'
import { presentation } from './presentationPreview.mjs'

export const maxMaterialBytes = 25 * 1024 * 1024
const currentSemester = process.env.EDUCATION_SEMESTER_PARITY === 'even' ? 2 : 1
const academicYear = process.env.EDUCATION_ACADEMIC_YEAR || activeYear
const courseTypes = ['THEORY', 'LAB', 'ELECTIVE', 'AUDIT']
const categories = ['LECTURE_NOTES', 'PPT_SLIDES', 'LAB_MANUAL', 'QUESTION_BANK', 'REFERENCE']
const mimeTypes = {
  PDF: 'application/pdf',
  PPT: 'application/vnd.ms-powerpoint',
  PPTX: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
}
const now = () => new Date().toISOString()
const scope = (row, other) => row.division === other.division && (!row.lab_batch || row.lab_batch === other.lab_batch)
const legacyId = (...parts) => 'legacy:' + JSON.stringify(parts)
const field = (value) => (typeof value === 'string' ? value.trim() : '')

export function createAcademics({ all, one, run, person, identity, requireValue, permitted }) {
  function sync(courses) {
    run("delete from student_subject_enrollments where id like 'legacy:%'")
    run("delete from faculty_subject_allocations where id like 'legacy:%'")
    const date = now()
    for (const course of courses) {
      if (!course.id || !course.department || !course.title) continue
      const [prefix, ...titleParts] = course.title.split(' · ')
      const code = course.code || (titleParts.length ? prefix : course.id)
      const name = course.name || titleParts.join(' · ') || course.title
      const type = courseTypes.includes(course.course_type)
        ? course.course_type
        : /\b(lab|laboratory)\b/i.test(name)
          ? 'LAB'
          : 'THEORY'
      const year = course.academic_year || course.year || academicYear
      const semester = Number(course.semester || currentSemester)
      run('insert or ignore into academic_departments(name) values(?)', course.department)
      const department = one('select id from academic_departments where name=?', course.department).id
      run(
        `insert into subjects values(?,?,?,?,?,?,?,?,?,?,?,?,?)
        on conflict(id) do update set code=excluded.code, name=excluded.name, short_name=excluded.short_name,
        course_type=excluded.course_type, credits=excluded.credits, lecture_hours=excluded.lecture_hours,
        tutorial_hours=excluded.tutorial_hours, practical_hours=excluded.practical_hours, semester=excluded.semester,
        department_id=excluded.department_id, updated_at=excluded.updated_at`,
        course.id,
        code,
        name,
        course.short_name || name,
        type,
        course.credits ?? null,
        course.lecture_hours ?? null,
        course.tutorial_hours ?? null,
        course.practical_hours ?? null,
        semester,
        department,
        date,
        date,
      )
      const divisions = new Set()
      for (const enrollment of course.enrollments ||
        (course.studentIds || []).map((student_id) => ({ student_id }))) {
        const student = person(enrollment.student_id)
        if (!student?.active || student.role !== 'Student') continue
        const details = identity(student)
        const division = enrollment.division || details.Division || course.division || 'A'
        divisions.add(division)
        run(
          'insert or ignore into student_subject_enrollments values(?,?,?,?,?,?,?,?,?)',
          legacyId(course.id, student.id, year, semester),
          student.id,
          course.id,
          year,
          semester,
          division,
          enrollment.lab_batch || details['Lab sub-batch'] || null,
          enrollment.status === 'DROPPED' ? 'DROPPED' : 'ACTIVE',
          date,
        )
      }
      const assignments =
        course.allocations ||
        [...(divisions.size ? divisions : [course.division || 'A'])].map((division) => ({
          faculty_id: course.facultyId,
          division,
        }))
      for (const allocation of assignments) {
        if (!allocation.faculty_id || !allocation.division || person(allocation.faculty_id)?.role !== 'Faculty')
          continue
        const { faculty_id, division, lab_batch = '', role = 'PRIMARY', is_active = true } = allocation
        run(
          'insert or ignore into faculty_subject_allocations values(?,?,?,?,?,?,?,?,?,?)',
          legacyId(course.id, faculty_id, year, semester, division, lab_batch, role),
          faculty_id,
          course.id,
          year,
          semester,
          division,
          lab_batch || null,
          role,
          Number(Boolean(is_active)),
          date,
        )
      }
    }
  }

  const subjects = () =>
    all(
      'select s.*,d.name department from subjects s join academic_departments d on d.id=s.department_id order by s.name,s.code',
    )
  const enrollment = (actor, subject) =>
    one(
      `select * from student_subject_enrollments
    where student_id=? and subject_id=? and academic_year=? and semester=? and status='ACTIVE'`,
      actor.id,
      subject.id,
      academicYear,
      subject.semester,
    )
  const assignments = (subject) =>
    all(
      `select a.*,json_extract(p.data,'$.name') name from faculty_subject_allocations a
    join person p on p.id=a.faculty_id where subject_id=? and academic_year=? and semester=? and is_active=1
    and json_extract(p.data,'$.active')=1 and json_extract(p.data,'$.role')='Faculty'`,
      subject.id,
      academicYear,
      subject.semester,
    )
  const isHod = (actor, subject) =>
    actor.role === 'Faculty' && actor.addons?.includes('HOD') && actor.department === subject.department
  const administers = (actor, subject) => actor.role === 'Super Admin' || isHod(actor, subject)
  const isCurrent = (subject) => subject.semester % 2 === currentSemester % 2
  function access(actor, subject, allocations) {
    const student = actor.role === 'Student' ? enrollment(actor, subject) : null
    const own = actor.role === 'Faculty' ? allocations.filter((row) => row.faculty_id === actor.id) : []
    return { student, own, allowed: Boolean(student || own.length || administers(actor, subject)) }
  }

  function materials(actor, subject, rights) {
    return all(
      `select m.*,json_extract(p.data,'$.name') uploaded_by_name, coalesce(b.is_viewed,0) is_viewed,
      coalesce(b.is_bookmarked,0) is_bookmarked,b.last_accessed_at
      from study_materials m join person p on p.id=m.uploaded_by_faculty_id
      left join student_material_bookmarks b on b.material_id=m.id and b.student_id=?
      where subject_id=? and academic_year=? and semester=? and deleted_at is null order by unit_number,created_at desc`,
      actor.id,
      subject.id,
      academicYear,
      subject.semester,
    )
      .filter((row) => canRead(actor, subject, rights, row))
      .map((row) => ({
        ...row,
        target_divisions: JSON.parse(row.target_divisions),
        can_manage: canManage(actor, subject, row),
      }))
  }
  function canRead(actor, subject, rights, row) {
    if (!rights.allowed || row.deleted_at || row.academic_year !== academicYear || row.semester !== subject.semester)
      return false
    if (administers(actor, subject) || row.uploaded_by_faculty_id === actor.id) return true
    const targets = all('select * from study_material_targets where material_id=?', row.id)
    if (rights.student) return Boolean(row.is_published && targets.some((target) => scope(target, rights.student)))
    return Boolean(
      row.is_published &&
      targets.some((target) =>
        rights.own.some(
          (own) =>
            own.division === target.division &&
            (!own.lab_batch || !target.lab_batch || own.lab_batch === target.lab_batch),
        ),
      ),
    )
  }
  const canManage = (actor, subject, row) =>
    actor.role === 'Faculty' && (row.uploaded_by_faculty_id === actor.id || isHod(actor, subject))

  function metadata(body) {
    const title = field(body.title),
      description = field(body.description),
      unit = body.unit_number
    requireValue(
      title && title.length <= 160 && description.length <= 1500,
      'Enter a title (up to 160 characters) and an optional description (up to 1,500 characters).',
    )
    requireValue(
      Number.isInteger(unit) && unit >= 0 && unit <= 6 && categories.includes(body.category),
      'Choose a unit and category.',
    )
    requireValue(
      body.is_published === undefined || typeof body.is_published === 'boolean',
      'Choose a valid publication status.',
    )
    return [title, description, unit, body.category, Number(body.is_published !== false)]
  }

  function upload(actor, subject, own, body) {
    const divisions = body.target_divisions
    permitted(
      Array.isArray(divisions) &&
        divisions.length > 0 &&
        divisions.length <= 50 &&
        divisions.every((division) => own.some((a) => a.division === division)),
    )
    const values = metadata(body)
    const filename = field(body.file?.name)
    const type = filename.split('.').at(-1)?.toUpperCase()
    requireValue(
      filename.lastIndexOf('.') > 0 &&
        Object.hasOwn(mimeTypes, type) &&
        filename.length <= 200 &&
        !/[\\/\x00-\x1f\x7f]/.test(filename),
      'Choose a PDF, PPT or PPTX file.',
    )
    const declared = field(body.file.mime)
    requireValue(
      !declared || declared === 'application/octet-stream' || declared === mimeTypes[type],
      'The file type must match its extension.',
    )
    requireValue(
      typeof body.file.base64 === 'string' && body.file.base64.length <= Math.ceil(maxMaterialBytes / 3) * 4,
      'Files must be 25 MB or smaller.',
      413,
    )
    const bytes = Buffer.from(body.file.base64, 'base64')
    requireValue(bytes.length > 0 && bytes.length <= maxMaterialBytes, 'Choose a non-empty file up to 25 MB.', 413)
    let valid = false
    try {
      if (type === 'PDF')
        valid =
          /^%PDF-\d\.\d/.test(bytes.subarray(0, 8).toString()) && bytes.subarray(-1024).includes(Buffer.from('%%EOF'))
      else {
        presentation(bytes, type)
        valid = true
      }
    } catch {
      /* A non-PowerPoint container must fail validation. */
    }
    requireValue(valid, 'The file contents do not match the selected document format.')
    const id = randomUUID(),
      doc = randomUUID(),
      date = now(),
      unique = [...new Set(divisions)]
    const [title, description, unit, category, published] = values
    run('insert into document values(?,?,?,?,?,?)', doc, actor.id, 'study_material', filename, mimeTypes[type], bytes)
    run(
      `insert into study_materials(id,subject_id,uploaded_by_faculty_id,academic_year,semester,title,description,
      unit_number,category,file_url,original_file_name,file_type,file_size_bytes,target_divisions,is_published,created_at,updated_at,document_id)
      values(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id,
      subject.id,
      actor.id,
      academicYear,
      subject.semester,
      title,
      description,
      unit,
      category,
      'academics/materials/' + id + '/download',
      filename,
      type,
      bytes.length,
      JSON.stringify(unique),
      published,
      date,
      date,
      doc,
    )
    for (const division of unique) {
      const batches = own.filter((a) => a.division === division).map((a) => a.lab_batch || '')
      for (const batch of batches.includes('') ? [''] : new Set(batches))
        run('insert into study_material_targets values(?,?,?)', id, division, batch)
    }
    return { id }
  }

  function track(actor, row, download, bookmark) {
    if (actor.role !== 'Student') return
    const prior = one(
      'select * from student_material_bookmarks where student_id=? and material_id=?',
      actor.id,
      row.id,
    )
    const accessed = bookmark === undefined
    run(
      `insert into student_material_bookmarks values(?,?,?,?,?,?) on conflict(student_id,material_id)
      do update set is_viewed=excluded.is_viewed,is_bookmarked=excluded.is_bookmarked,last_accessed_at=excluded.last_accessed_at`,
      prior?.id || randomUUID(),
      actor.id,
      row.id,
      Number(accessed || prior?.is_viewed || 0),
      Number(bookmark ?? prior?.is_bookmarked ?? 0),
      accessed ? now() : prior?.last_accessed_at || null,
    )
    if (download) run('update study_materials set download_count=download_count+1 where id=?', row.id)
    if (accessed && !prior?.is_viewed) run('update study_materials set view_count=view_count+1 where id=?', row.id)
  }

  function route(method, path, body, actor) {
    const [, collection, key, action] = path.split('/').map(decodeURIComponent)
    if (method === 'GET' && collection === 'subjects' && !key) {
      return {
        academicYear,
        semesterLabel: currentSemester === 1 ? 'Odd semesters' : 'Even semesters',
        subjects: subjects()
          .filter(isCurrent)
          .flatMap((subject) => {
            const allocations = assignments(subject),
              rights = access(actor, subject, allocations)
            if (!rights.allowed) return []
            const faculty = allocations.filter((a) =>
              rights.student
                ? scope(a, rights.student)
                : !rights.own.length || rights.own.some((own) => own.division === a.division),
            )
            return [
              {
                ...subject,
                faculty: [...new Set(faculty.map((a) => a.name))],
                divisions: rights.student
                  ? [rights.student.division]
                  : [...new Set((rights.own.length ? rights.own : allocations).map((a) => a.division))],
                uploadDivisions: [...new Set(rights.own.map((a) => a.division))],
                materialCount: materials(actor, subject, rights).filter(
                  (m) => actor.role !== 'Student' || m.is_published,
                ).length,
              },
            ]
          }),
      }
    }

    const row = collection === 'materials' && one('select * from study_materials where id=?', key)
    const subject = subjects().find((s) => s.id === (row ? row.subject_id : key))
    requireValue(subject && isCurrent(subject), 'Subject or material unavailable.', 404)
    const rights = access(actor, subject, assignments(subject))
    permitted(rights.allowed)
    if (collection === 'subjects' && action === 'materials') {
      if (method === 'GET') return materials(actor, subject, rights)
      if (method === 'POST') return upload(actor, subject, rights.own, body)
    }
    if (row && collection === 'materials') {
      permitted(canRead(actor, subject, rights, row))
      if (method === 'POST' && action === 'bookmark') {
        permitted(rights.student)
        requireValue(typeof body.bookmark === 'boolean', 'Choose a bookmark status.')
        track(actor, row, false, body.bookmark)
        return { is_bookmarked: body.bookmark }
      }
      if (method === 'POST' && ['edit', 'delete'].includes(action)) {
        permitted(canManage(actor, subject, row))
        if (action === 'edit') {
          run(
            'update study_materials set title=?,description=?,unit_number=?,category=?,is_published=?,updated_at=? where id=?',
            ...metadata(body),
            now(),
            row.id,
          )
        } else {
          const date = now()
          run('update study_materials set deleted_at=?,updated_at=? where id=?', date, date, row.id)
        }
        return {}
      }
      if (method === 'GET' && ['preview', 'download'].includes(action)) {
        const doc = one('select bytes,mime from document where id=?', row.document_id)
        const bytes = Buffer.from(doc.bytes)
        let response
        if (action === 'preview' && row.file_type !== 'PDF') {
          try {
            response = { slides: presentation(bytes, row.file_type, true), type: row.file_type }
          } catch {
            requireValue(false, 'This presentation could not be previewed. Download it to open the original.', 422)
          }
        } else {
          response = { file: { bytes, mime: doc.mime } }
        }
        track(actor, row, action === 'download')
        return response
      }
    }
    requireValue(false, 'Unknown Academics endpoint.', 404)
  }
  return { sync, route }
}
