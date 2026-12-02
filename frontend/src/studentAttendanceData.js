const recordedStates = new Set(['Present', 'Late', 'Absent', 'Excused'])

// Keep workbook totals separate from session records because they may cover the same classes.
export function studentAttendanceBySubject(courses, campus, studentId, year) {
  const subjects = new Map(courses.filter(course => course.studentIds.includes(studentId) &&
    (!course.year || course.year === year)).map(course => [course.id, {
    id: course.id, title: course.title, attended: 0, absent: 0, excused: 0, lastSession: '', updatedAt: '',
  }]))
  const auditTimes = new Map()
  if (campus.audit) {
    for (const { area, before, after, date } of campus.audit) {
      if (area !== 'attendance' || !recordedStates.has(after?.entries?.[studentId])) continue
      if (before?.date === after.date && before?.entries?.[studentId] === after.entries[studentId]) continue
      if (!auditTimes.has(after.id) || auditTimes.get(after.id) < date) auditTimes.set(after.id, date)
    }
  }
  for (const record of campus.attendance) {
    const subject = subjects.get(record.courseId)
    const status = record.entries?.[studentId]
    if (!subject || record.year !== year || !recordedStates.has(status)) continue
    if (status === 'Excused') subject.excused++
    else if (status === 'Absent') subject.absent++
    else subject.attended++
    if (record.date > subject.lastSession) subject.lastSession = record.date
    const updatedAt = record.entryUpdatedAt?.[studentId] || auditTimes.get(record.id)
    if (updatedAt && updatedAt > subject.updatedAt) subject.updatedAt = updatedAt
  }
  const imports = new Map()
  for (const record of campus.attendanceImports || []) {
    if (record.studentId !== studentId || record.year !== year || !subjects.has(record.courseId) ||
      !Number.isFinite(record.conducted) || !Number.isFinite(record.attended) ||
      record.conducted <= 0 || record.attended < 0 || record.attended > record.conducted) continue
    const previous = imports.get(record.courseId)
    if (!previous || (record.importedAt || '') > (previous.importedAt || '')) imports.set(record.courseId, record)
  }
  for (const [id, subject] of subjects) {
    const imported = imports.get(id)
    if (!imported) continue
    if (subject.lastSession) {
      subject.workbookUpdatedAt = imported.importedAt || ''
      continue
    }
    subject.attended = imported.attended
    subject.absent = imported.conducted - imported.attended
    subject.updatedAt = imported.importedAt || ''
    subject.importedSemester = imported.semester
  }
  return [...subjects.values()]
}
