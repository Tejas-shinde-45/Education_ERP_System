const blank = value => value === '' || value == null
const normalized = value => String(value ?? '').trim().toUpperCase()
const uniqueKey = (...parts) => JSON.stringify(parts)

export function parseAttendanceSheets(sheets) {
  return sheets.map(({ name, rows }, index) => {
    const header = rows.findIndex(row => row.some(value => /^roll\s*(?:no\.?|number)$/i.test(String(value).trim())))
    const conducted = rows.findIndex((row, position) => position > header && row.some(value => /(?:lectures|classes|pr).*\bconducted\b/i.test(String(value))))
    const error = header < 0 ? 'Roll No. header missing.' : conducted < 0 ? 'Classes conducted row missing.' : ''
    if (error) return { id: String(index), name, error, columns: [], learners: [] }
    const labels = rows[header].map(value => String(value ?? '').trim())
    const roll = labels.findIndex(value => /^roll\s*(?:no\.?|number)$/i.test(value))
    const prn = labels.findIndex(value => /^prn\b/i.test(value))
    const firstSubject = Math.max(roll, prn, labels.findIndex(value => /^(?:full |student )?name$/i.test(value))) + 1
    const columns = labels.flatMap((label, column) => column >= firstSubject && label
      ? [{ id: String(column), label, total: rows[conducted][column] }] : [])
    const learners = rows.slice(conducted + 1).flatMap((row, position) => {
      const registration = prn < 0 ? '' : normalized(row[prn])
      const rollNumber = normalized(row[roll])
      if ((!registration && !rollNumber) || /^(?:TOTAL|AVERAGE|SUMMARY|SIGNATURE|ROLL)/.test(rollNumber)) return []
      return [{ position: conducted + 2 + position, registration, rollNumber, values: row }]
    })
    return { id: String(index), name, error: columns.length && learners.length ? '' : 'No subject columns or student rows found.', columns, learners }
  })
}

export function attendancePreview({ sheets, selections, campus, courses, year, semester, cohort, replace }) {
  const issues = []
  const proposed = []
  const IDs = new Set()
  const existing = new Map((campus.attendanceImports || []).map(item => [item.id, item]))
  for (const sheet of sheets) {
    const selection = selections[sheet.id]
    if (!selection?.included) continue
    if (sheet.error) {
      issues.push([sheet.name, '—', sheet.error])
      continue
    }
    const chosen = new Map(courses.map(course => [course.id, course]))
    const byCourse = new Map()
    for (const column of sheet.columns) {
      const mapping = selection.columns[column.id]
      const course = chosen.get(mapping)
      if (mapping === 'skip') continue
      if (!course || blank(column.total) || !Number.isSafeInteger(Number(column.total)) || Number(column.total) < 0) {
        issues.push([sheet.name, column.label, !course ? 'Map this column to an assigned course or skip it.' : 'Conducted total must be a non-negative whole number.'])
      } else {
        byCourse.set(course.id, [...(byCourse.get(course.id) || []), column])
      }
    }
    for (const [courseId, columns] of byCourse) {
      const course = chosen.get(courseId)
      const roster = campus.accounts.filter(person => person.active && course.studentIds.includes(person.id))
      const conducted = columns.reduce((sum, column) => sum + Number(column.total), 0)
      for (const learner of sheet.learners) {
        const byPrn = learner.registration ? roster.filter(person => normalized(person.prn || person.id) === learner.registration) : []
        const matched = byPrn.length || !cohort || !learner.rollNumber ? byPrn : roster.filter(person =>
          person.cohort === cohort && normalized(person.rollNumber) === learner.rollNumber)
        const parts = columns.map(column => learner.values[Number(column.id)])
        const attended = parts.reduce((sum, value) => sum + Number(value), 0)
        if (matched.length !== 1 || conducted === 0 ||
          parts.some((value, i) => blank(value) || !Number.isSafeInteger(Number(value)) || Number(value) < 0 || Number(value) > Number(columns[i].total))) {
          issues.push([sheet.name, learner.position, matched.length !== 1 ? 'Student PRN or roll number does not uniquely match this course roster.' : 'Check attended and conducted counts.'])
          continue
        }
        const student = matched[0]
        const id = uniqueKey(year, semester, courseId, student.id)
        if (IDs.has(id)) {
          issues.push([sheet.name, learner.position, 'Duplicate student and course in the selected sheets.'])
          continue
        }
        IDs.add(id)
        const prior = existing.get(id)
        const state = !prior ? 'New' : prior.attended === attended && prior.conducted === conducted ? 'Unchanged' : 'Replacement'
        if (state === 'Replacement' && !replace) issues.push([sheet.name, learner.position, 'Different totals already exist. Enable replacement to update them.'])
        proposed.push({ id, year, semester, courseId, studentId: student.id, attended, conducted, sheet: sheet.name,
          row: learner.position, state, student: student.name, course: course.title })
      }
    }
  }
  return { issues, proposed }
}
