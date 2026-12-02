import { students, sessions } from './data.js'
import { departmentNames, facultyNames, years } from './academicData.js'

export const activeYear = years[0]
export const activityRegister = 'activities-approvals'
export const approvalStages = ['HOD', 'IQAC', 'Principal']
export const attendanceStates = ['Present', 'Late', 'Absent', 'Excused']
export const listRoles = ['Super Admin', 'Faculty', 'Student']
const studentDepartments = [0, 2, 3, 1, 4]

export function seedCampus() {
  const people = students.map((student, index) => ({ ...student, department: departmentNames[studentDepartments[index]] }))
  const faculty = facultyNames.map((name, index) => ({ id: 'FAC-' + (101 + index), name, department: departmentNames[index] }))
  const accounts = [
    { id: 'admin', name: 'Alex Morgan', role: 'Super Admin', department: '', active: true, addons: ['IQAC', 'Principal'] },
    ...faculty.map((person, index) => ({ ...person, role: 'Faculty', active: true, addons: index === 0 ? ['HOD', 'Parent-Teacher', 'Class Teacher'] : ['Parent-Teacher'] })),
    ...people.map((person, index) => ({ ...person, role: 'Student', active: true, addons: index === 0 ? ['Club Authority'] : [] })),
  ]
  const courses = sessions.map((session, index) => ({
    id: session.course.split(' · ')[0], title: session.course, department: faculty[index].department,
    facultyId: faculty[index].id, studentIds: people.filter(person => person.department === faculty[index].department || person.id === people[0].id).map(person => person.id),
  }))
  const attendance = courses.flatMap(course => ['2025-11-11', '2025-11-13', '2025-11-18'].map((date, index) => ({
    id: course.id + ':' + date, courseId: course.id, date, year: activeYear, topic: ['Introduction', 'Core concepts', 'Practice session'][index],
    entries: Object.fromEntries(course.studentIds.map((id, position) => [id, (position + index) % 4 === 3 ? 'Absent' : 'Present'])),
  })))
  const assessments = courses.map(course => ({ id: course.id + ':midterm', courseId: course.id, title: 'Midterm assessment', year: activeYear, maximum: 100,
    marks: Object.fromEntries(course.studentIds.map((id, i) => [id, 78 + i * 6])) }))
  const mentors = people.map((person, i) => ({ id: 'mentor-' + i, studentId: person.id, facultyId: faculty[studentDepartments[i]].id, year: activeYear, active: true }))
  const support = [{ id: 'support-example', studentId: people[0].id, authorId: faculty[0].id, type: 'Check-in', title: 'Semester progress review', notes: 'Review course attendance at the next meeting.', date: '2025-11-18', state: 'Recorded' }]
  return { accounts, courses, attendance, assessments, mentors, support, audit: [] }
}

export const isAdmin = account => account?.role === 'Super Admin'
export const has = (account, addon) => Boolean(account?.addons.includes(addon))
export const displayPerson = (campus, id) => campus.accounts.find(account => account.id === id)?.name || id
export const uid = () => crypto.randomUUID()

export function availableCourses(campus, account) {
  return campus.courses.filter(course => isAdmin(account) || (account.role === 'Student'
    ? course.studentIds.includes(account.id)
    : course.facultyId === account.id || (has(account, 'HOD') && course.department === account.department)))
}

export function roster(campus, account) {
  return campus.accounts.filter(person => person.role === 'Student' && person.active && (
    isAdmin(account) || (account.role === 'Student' ? person.id === account.id
      : (has(account, 'HOD') && account.department === person.department)
      || (has(account, 'Class Teacher') && availableCourses(campus, account).some(course => course.studentIds.includes(person.id)))
      || (has(account, 'Parent-Teacher') && campus.mentors.some(item => item.active && item.facultyId === account.id && item.studentId === person.id)))))
}

export function approvalOptions(record, account) {
  const stage = { Submitted: 'HOD', 'HOD approved': 'IQAC', 'IQAC approved': 'Principal' }[record.status]
  if (!stage) return ''
  if (stage === 'HOD' && (isAdmin(account) || (has(account, 'HOD') && account.department === record.department))) return stage
  if (stage !== 'HOD' && isAdmin(account) && has(account, stage)) return stage
  return ''
}

export function reviewActivity(record, account, decision, reason) {
  const stage = approvalOptions(record, account)
  if (!stage || !['Approve', 'Return', 'Reject'].includes(decision) || !reason.trim()) {
    throw new Error('Select an available review decision and provide a comment.')
  }
  const status = decision === 'Return' ? 'Draft' : decision === 'Reject' ? 'Rejected'
    : { HOD: 'HOD approved', IQAC: 'IQAC approved', Principal: 'Approved' }[stage]
  return { ...record, status, reviews: [...(record.reviews || []), { stage, decision, reason: reason.trim(), actor: account.name, date: new Date().toISOString() }] }
}

export function auditEntry(account, action, area, target, before, after) {
  return { id: uid(), date: new Date().toISOString(), actor: account.name, actorId: account.id, action, area, target, before, after }
}

export function teachingReport(campus, mode, year, department) {
  const courses = new Map(campus.courses.map(course => [course.id, course]))
  const counts = new Map()
  const records = mode === 'attendance' ? campus.attendance : campus.assessments
  for (const record of records) {
    const course = courses.get(record.courseId)
    if (!course || (year && record.year !== year) || (department && course.department !== department)) continue
    const group = counts.get(course.department) || { total: 0, score: 0 }
    const values = Object.values(mode === 'attendance' ? record.entries : record.marks)
    for (const value of values) {
      if (mode === 'attendance' && value === 'Excused') continue
      group.total += 1
      group.score += mode === 'attendance' ? (['Present', 'Late'].includes(value) ? 100 : 0) : value * 100 / record.maximum
    }
    counts.set(course.department, group)
  }
  return Array.from(counts, ([name, item]) => [name, item.total, item.total ? Math.round(item.score / item.total * 100) / 100 : 0])
}
