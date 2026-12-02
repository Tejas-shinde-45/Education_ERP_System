import { catalog, criterionKey, departmentNames, modules, years } from './academicData.js'
import { activityRegister } from './campusData.js'
import { gradeAttempt } from './semesterGrading.js'

const seedVersion = 4
const dateFor = (year, month, day) => year.slice(0, 4) + '-' + String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0')
const add = (prior = [], rows) => {
  const existing = new Set(prior.map(item => item.id))
  return [...prior, ...rows.filter(item => !existing.has(item.id))]
}

export function seedCampusScale(data) {
  if (data.version >= seedVersion) return data
  const { campus, operations } = data
  const students = [], faculty = [], clubs = [], courses = [], attendance = [], assessments = [], attendanceImports = []
  const semesterResults = [], mentors = [], support = [], applicants = [], schedule = [], bills = [], payments = [], refunds = [], awards = []
  const activities = [], evidence = [], audit = []
  const registers = Object.fromEntries(modules.map(module => [module.id, []]))
  const variants = ['Aster', 'Birch', 'Cedar', 'Dahlia', 'Elm', 'Fern', 'Grove', 'Hazel', 'Iris', 'Juniper', 'Kite', 'Lotus']
  const statuses = ['Verified', 'Submitted', 'In review', 'Draft', 'Rejected']
  const sections = [...new Set(catalog.map(item => item.section))].map(section => catalog.find(item => item.section === section))
  const departments = departmentNames
  departments.forEach((department, d) => {
    const staff = Array.from({ length: 4 }, (_, i) => ({
      id: 'bulk-staff-' + d + '-' + i, name: 'Dr. ' + variants[d * 2 + i] + ' ' + ['Rane', 'Joshi', 'Mehta', 'Shah'][i],
      department, role: 'Faculty', designation: i === 0 ? 'Head of Department' : 'Lecturer', active: true,
      addons: i === 0 ? ['HOD', 'Class Teacher', 'Parent-Teacher'] : ['Parent-Teacher'],
    }))
    faculty.push(...staff)
    const learners = Array.from({ length: 24 }, (_, i) => ({
      id: 'bulk-student-' + d + '-' + i, prn: 'FIC-PRN-' + d + '-' + String(i + 1).padStart(2, '0'),
      name: variants[i % 12] + ' ' + ['Agarwal', 'Desai', 'Jain', 'Menon', 'Sharma'][d] + (i < 12 ? '' : ' ' + String(i + 1)),
      department, program: 'Undergraduate · ' + department, rollNumber: String(i + 101), year: i < 12 ? 'Year 1' : 'Year 2',
      gender: ['Women', 'Men', 'Undisclosed', 'Women'][i % 4],
      cohort: i < 12 ? 'Year 1 · A' : 'Year 2 · A', role: 'Student', active: true, addons: i % 8 === 0 ? ['Club Authority'] : [],
    }))
    students.push(...learners)
    const deptClubs = [0, 8, 16].map((index, i) => ({
      id: 'bulk-club-' + d + '-' + i, ownerId: learners[index].id, department,
      name: department + ' ' + ['Innovation Society', 'Outreach Club', 'Skills Collective'][i], focus: ['Applied inquiry', 'Community service', 'Peer learning'][i],
    }))
    clubs.push(...deptClubs)
    learners.forEach((student, i) => {
      const mentor = staff[i % staff.length]
      mentors.push({ id: 'bulk-mentor-' + student.id, studentId: student.id, facultyId: mentor.id, year: years[0], active: true })
      support.push({ id: 'bulk-support-' + student.id, studentId: student.id, authorId: mentor.id, type: i % 2 ? 'Follow-up' : 'Check-in',
        title: i % 2 ? 'Review attendance progress' : 'Semester check-in', notes: 'Fictional mentoring notes for the demo.', date: '2025-11-21', state: i % 3 ? 'Recorded' : 'Open' })
      const bill = { id: 'FIC-INV-' + d + '-' + i, studentId: student.id, student: student.name, department, year: years[i % years.length],
        amount: 3500000 + (i % 6) * 115000, due: '2026-01-31' }
      bills.push(bill)
      if (i % 4 !== 0) {
        const payment = { id: 'bulk-pay-' + student.id, invoiceId: bill.id, amount: Math.round(bill.amount * (i % 3 === 1 ? 1 : 0.5)),
          mode: i % 2 ? 'UPI' : 'Bank transfer', reference: 'FIC-TRANSFER-' + d + '-' + i, date: '2025-11-17',
          statement: i % 3 ? { reference: 'FIC-STMT-' + d + '-' + i, date: '2025-11-18' } : null }
        payments.push(payment)
        if ([1, 5, 10, 14, 17].includes(i)) refunds.push({ id: 'bulk-refund-' + student.id, paymentId: payment.id, invoiceId: bill.id,
          amount: 60000 + i * 1000, reason: 'Fictional lab fee adjustment', date: '2025-11-20',
          status: i % 3 === 1 ? 'Processed' : i % 3 === 2 ? 'Requested' : 'Rejected',
          reference: i % 3 === 1 ? 'FIC-REF-' + d + '-' + i : '' })
      }
      if (i % 4 === 0) awards.push({ id: 'bulk-award-' + student.id, invoiceId: bill.id, amount: 125000 + i * 5000,
        title: i % 8 ? 'Access Grant' : 'Academic Merit Award', type: i % 8 ? 'Financial aid' : 'Scholarship',
        status: i % 8 ? 'Awarded' : 'Applied', date: '2025-11-19' })
      const status = ['Submitted', 'Under review', 'Admitted', 'Waitlisted', 'Rejected'][i % 5]
      applicants.push({ id: 'FIC-APP-' + d + '-' + i, name: variants[(i + 4) % variants.length] + ' Applicant ' + (d * 24 + i + 1),
        department, programme: student.program, term: 'Fall 2026', status, history: [{ status, reason: 'Illustrative admissions review.',
          author: 'Demo Registrar', date: '2026-07-15T09:30:00Z' }] })
    })
    const courseNames = ['Foundations', 'Applied Methods', 'Data and Analysis', 'Laboratory Practice', 'Professional Skills', 'Research Design']
    years.forEach((year, y) => {
      const sections = courseNames.map((topic, i) => {
        const id = 'FIC-' + (d + 1) + (y + 1) + (101 + i)
        const instructor = staff[i % staff.length]
        const course = { id, title: id + ' · ' + topic, department, facultyId: instructor.id, year,
          studentIds: learners.slice(i % 2 ? 12 : 0, i % 2 ? 24 : 12).map(student => student.id) }
        if (y === 0 || y === 1) schedule.push({ id: 'bulk-slot-' + id, course: course.title, instructor: instructor.name, room: 'Block ' + (d + 1) + ' · ' + (101 + i),
          department, cohort: i % 2 ? 'Year 2 · A' : 'Year 1 · A', term: y ? 'Fall 2026' : 'Fall 2025',
          day: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][i], start: '10:00', end: '11:00' })
        for (let j = 0; j < 8; j += 1) {
          const date = dateFor(year, j < 4 ? 10 : 11, 3 + (j % 4) * 6 + i % 3)
          attendance.push({ id: id + ':' + date, courseId: id, year, date, topic: topic + ' · Session ' + (j + 1),
            entries: Object.fromEntries(course.studentIds.map((studentId, n) => [studentId, ['Present', 'Absent', 'Present', 'Present', 'Late', 'Present', 'Present', 'Excused', 'Present', 'Present'][(n + j + i) % 10]])) })
        }
        for (let j = 0; j < 2; j += 1) assessments.push({ id: id + ':assessment-' + j, courseId: id, year,
          title: j ? 'Final assessment' : 'Midterm assessment', maximum: 100,
          marks: Object.fromEntries(course.studentIds.map((studentId, n) => [studentId, 48 + (n * 9 + i * 13 + j * 5) % 49])) })
        course.studentIds.forEach((studentId, n) => attendanceImports.push({ id: JSON.stringify([year, '1', id, studentId]),
          studentId, courseId: id, year, semester: '1', attended: 11 + (n + i) % 9, conducted: 20,
          filename: 'Fictional-semester-attendance.xlsx', sheet: department, row: n + 5, importedAt: dateFor(year, 11, 25) + 'T08:00:00Z' }))
        return course
      })
      courses.push(...sections)
      learners.forEach((student, n) => {
        const attempts = sections.filter(course => course.studentIds.includes(student.id)).map((course, i) =>
          gradeAttempt({ credits: 3 + i % 2, internal: 8 + (n + i) % 22, external: 18 + (n * 5 + i) % 51, withLab: 'No' },
            course.id, 1, course.id + ':' + student.id))
        semesterResults.push({ id: 'bulk-result-' + student.id + '-' + y, studentId: student.id, year, semester: '1', attempts,
          status: n % 8 ? 'Published' : 'Draft', publishedBy: 'Demo Registrar', publishedAt: dateFor(year, 11, 25) + 'T09:00:00Z' })
      })
      deptClubs.forEach((club, i) => {
        for (let j = 0; j < 5; j += 1) {
          const coordinator = staff[i]
          const owner = learners.find(item => item.id === club.ownerId)
          const id = club.id + '-' + y + '-' + j
          const status = ['Approved', 'Submitted', 'HOD approved', 'Draft', 'Approved'][j]
          const day = 2 + i * 5 + j
          const date = dateFor(year, 9, day)
          const item = { id, title: club.name + ' · ' + ['Workshop', 'Community visit', 'Student showcase', 'Induction', 'Reflection session'][j], clubId: club.id,
            year, term: 'Fall ' + year.slice(0, 4), department, owner: owner.name, ownerId: owner.id, coordinator: coordinator.name, coordinatorId: coordinator.id,
            programme: owner.program, date, start: '14:00', end: '16:00', venue: 'Activities Room ' + (d + 1), cohorts: [owner.cohort],
            type: j === 1 ? 'Industrial visit' : 'Club event', notes: 'Fictional club activity for testing.', objectives: 'Practice and reflect on applied learning.',
            expected: 18 + j * 3, budget: 3000 + i * 250, mappings: { PO1: '3', ['PO' + (i + 4)]: '2', PSO1: '1' },
            status, scheduleState: 'Scheduled', reviews: [] }
          if (j === 0) {
            const verification = { actor: staff[0].name, date: date + 'T11:00:00Z', decision: 'Verified', comment: 'Seeded demonstration review.' }
            item.completion = { actual: 16, spend: 2450 + i * 200, proceedings: 'Students completed a practical activity and group discussion.',
              outcomes: 'Participants explained their approach and documented improvements.', feedback: 'Positive peer feedback.', recommendations: 'Repeat in the following term.',
              participants: [owner.id, learners[(i * 8 + 1) % learners.length].id], photos: [], status: 'Verified', certificates: true, reviews: [verification] }
            evidence.push({ id: 'activity-sar-' + id, activityId: id, criterion: '2:2.1', title: item.title + ' · Completion report', year, department,
              owner: owner.name, notes: item.completion.outcomes, status: 'Verified', reviewedBy: staff[0].name, reviewedAt: verification.date })
          }
          activities.push(item)
        }
      })
      for (let i = 0; i < 42; i += 1) {
        const item = sections[i] || catalog[(i * 13 + d * 7 + y * 3) % catalog.length]
        evidence.push({ id: 'bulk-sar-' + d + '-' + y + '-' + i, criterion: criterionKey(item), title: item.title + ' · ' + department + ' evidence file',
          year, department, owner: staff[i % staff.length].name, notes: 'Fictional evidence summary. Includes a departmental review and a follow-up recommendation for the next academic cycle.',
          status: statuses[(i + d + y) % statuses.length] })
      }
      for (const module of modules) {
        if (module.id === activityRegister) continue
        for (let i = 0; i < 6; i += 1) {
          const owner = module.owner === 'Student' ? learners[i] : staff[i % staff.length]
          const value = !module.metric ? '' : module.metric.includes('%') ? 66 + (i * 7 + d) % 34 :
            module.metric.includes('Mapping') ? 1 + i % 3 : module.metric.includes('seats') ? 40 + i * 10 : 10 + i * 2
          registers[module.id].push({ id: 'bulk-register-' + module.id + '-' + d + '-' + y + '-' + i,
            title: module.example + ' · ' + ['Review', 'Portfolio', 'Lab', 'Roster', 'Brief', 'Follow-up'][i],
            owner: owner.name, department, year, value, status: ['Completed', 'Active', 'In review', 'Pending', 'Draft', 'Completed'][i],
            notes: 'Fictional departmental record.' })
        }
      }
    })
    for (let i = 0; i < 12; i += 1) audit.push({ id: 'bulk-audit-' + d + '-' + i, date: '2025-11-' + (10 + i) + 'T09:00:00Z',
      actor: staff[i % staff.length].name, actorId: staff[i % staff.length].id, action: ['Recorded attendance', 'Reviewed submission', 'Assigned mentor'][i % 3],
      area: ['Academics', 'Activities', 'Mentoring'][i % 3], target: 'Fictional record ' + (d * 12 + i + 1) })
  })
  registers[activityRegister] = activities
  const seededGender = new Map(students.map(person => [person.id, person.gender]))
  const accounts = add(campus.accounts, [...faculty, ...students]).map(person => !person.gender && seededGender.has(person.id)
    ? { ...person, gender: seededGender.get(person.id) } : person)
  return {
    ...data, version: seedVersion,
    registers: { ...data.registers, ...Object.fromEntries(Object.entries(registers).map(([key, rows]) => [key, add(data.registers[key], rows)])) },
    evidence: add(data.evidence, evidence),
    campus: { ...campus, accounts, clubs: add(campus.clubs, clubs),
      courses: add(campus.courses, courses), attendance: add(campus.attendance, attendance), assessments: add(campus.assessments, assessments),
      attendanceImports: add(campus.attendanceImports, attendanceImports), semesterResults: add(campus.semesterResults, semesterResults),
      mentors: add(campus.mentors, mentors), support: add(campus.support, support), audit: add(campus.audit, audit) },
    operations: { ...operations, applicants: add(operations.applicants, applicants), schedule: add(operations.schedule, schedule),
      bills: add(operations.bills, bills), payments: add(operations.payments, payments), refunds: add(operations.refunds, refunds), awards: add(operations.awards, awards) },
  }
}
