import assert from 'node:assert/strict'
import test from 'node:test'
import { activityConflicts, timetableActivityConflicts, deliveryState, proposalFields } from '../src/activityOperations.js'
import { enrollApplicant } from '../src/studentEnrollment.js'
import { attendancePreview, parseAttendanceSheets } from '../src/attendanceImportData.js'
import { gradeAttempt, gradeStats, publishResult, resultHistory } from '../src/semesterGrading.js'
import { divisionWeek, makePeriods, studentTimetableDivision } from '../src/timetableData.js'
import { createTimetablePdf } from '../src/timetablePdf.js'

test('division timetable uses weekly hour rows, preserves shared lessons, and limits the PDF to one division', async () => {
  const board = { name: 'Third Year', department: 'Engineering', term: 'Fall 2026',
    divisions: ['TE-I', 'TE-II'], days: ['Monday', 'Tuesday'],
    periods: makePeriods('09:00', '14:00', 60, [{ start: '11:00', end: '12:00', label: 'Lunch break' }]) }
  const lessons = [
    { course: 'Systems Lab', cohort: 'TE-I', day: 'Monday', start: '09:00', end: '11:00',
      kind: 'Practical', room: 'Lab X', instructor: 'Faculty Alpha' },
    { course: 'Shared Seminar', cohort: 'TE-I', cohorts: board.divisions, scope: 'all', day: 'Tuesday',
      start: '12:00', end: '13:00', room: 'Hall', instructor: 'Faculty Shared' },
    { course: 'Other Society', cohort: 'TE-II', day: 'Monday', start: '09:30', end: '10:30',
      room: 'Room Y', instructor: 'Faculty Beta' },
  ]
  const first = divisionWeek(board, lessons, 'TE-I')
  assert.equal(first.length, 5, 'other divisions do not split the hour rows')
  assert.equal(first[0].slots[0].item.course, 'Systems Lab')
  assert.equal(first[0].slots[0].span, 2)
  assert.equal(first[1].slots[0], undefined)
  assert.equal(first[2].period.label, 'Lunch break')
  assert.equal(first[3].slots[1].item.course, 'Shared Seminar')
  assert.equal(divisionWeek(board, lessons, 'TE-II').find(row => row.period.start === '12:00').slots[1].item.course, 'Shared Seminar')

  const doc = await createTimetablePdf(board, lessons, 'wadia-blue', { division: 'TE-I' })
  const pdf = doc.output()
  assert.match(pdf, /Lecture hours/)
  assert.match(pdf, /Monday/)
  assert.match(pdf, /Systems Lab/)
  assert.match(pdf, /Shared Seminar/)
  assert.doesNotMatch(pdf, /Other Society|Faculty Beta/)
})

test('student division selection matches the SIS year and division in the same department', () => {
  const board = { department: 'Engineering', divisions: ['TE-I', 'TE2', 'Year 4 · B'] }
  const account = { department: 'Engineering', cohort: 'Year 3 · B' }
  assert.equal(studentTimetableDivision(board, account), 'TE2')
  assert.equal(studentTimetableDivision(board, { ...account, cohort: 'TE-I' }), 'TE-I')
  assert.equal(studentTimetableDivision(board, { ...account, cohort: 'Year 2 · B' }), '')
  assert.equal(studentTimetableDivision(board, { ...account, department: 'Computer Science' }), '')
  assert.equal(studentTimetableDivision({ ...board, divisions: ['TE-II', 'TE2'] }, account), '')
})

test('activity checks both calendars, permits touching boundaries, and restarts review on reschedule', () => {
  const activity = { id: 'a1', title: 'Fictional workshop', notes: 'Demo', date: '2025-11-18', term: 'Fall 2025', start: '09:10',
    end: '10:00', coordinator: 'Dr. Demo', venue: 'Room 4', department: 'Engineering', cohorts: ['Year 1 · A'], status: 'Approved', budget: 100, expected: 5 }
  const slot = { id: 'c1', term: activity.term, day: 'Tuesday', start: '09:00', end: '09:30', instructor: 'Dr. Demo',
    room: 'Room 4', department: 'Engineering', cohort: 'Year 1 · A' }

  assert.deepEqual(activityConflicts(activity, [], [slot])[0].reasons, ['Faculty', 'Room', 'Cohort'])
  assert.equal(timetableActivityConflicts(slot, [activity]).length, 1)
  assert.equal(activityConflicts({ ...activity, start: '09:30' }, [], [slot]).length, 0)
  assert.equal(activityConflicts(activity, [{ ...activity, id: 'a2', scheduleState: 'Cancelled' }], []).length, 0)
  assert.equal(deliveryState(activity, new Date('2025-11-18T05:00:00Z')), 'Awaiting completion report')
  assert.equal(deliveryState({ ...activity, completion: { status: 'Verified' } }), 'Delivered')

  const reviewed = [{ stage: 'Principal', decision: 'Approve' }]
  const edited = proposalFields({ ...activity, date: '2025-11-19' }, activity.cohorts, {}, { id: 'f1', name: 'Dr. Demo' }, { ...activity, reviews: reviewed })
  assert.equal(edited.status, 'Draft')
  assert.equal(edited.id, activity.id)
  assert.deepEqual(edited.reviews, reviewed)
})

const applicant = { id: 'application-1', status: 'Admitted', programme: 'B.Tech', department: 'Engineering', term: 'Fall 2026' }
const profile = { name: 'Fictional Student', prn: ' demo-01 ', rollNumber: '27', cohort: 'Year 1 · A', dateOfBirth: '2006-01-01',
  phone: '+91 9000000000', email: 'learner@example.invalid', guardianName: 'Fictional Guardian', guardianRelation: 'Parent',
  guardianPhone: '9000000001', address: 'Demo Street', city: 'Pune', state: 'Maharashtra', pincode: '411001',
  qualification: 'Class 12', institution: 'Fictional School', passingYear: '2025' }

test('enrollment validates identity and is linked to the admitted application', () => {
  const student = enrollApplicant(applicant, [], profile, '2026-11-25')
  assert.equal(student.prn, 'DEMO-01')
  assert.equal(student.applicantId, applicant.id)
  assert.equal(student.program, 'B.Tech')
  assert.throws(() => enrollApplicant({ ...applicant, id: 'application-2' }, [student], profile, '2026-11-25'), /PRN/)
  assert.throws(() => enrollApplicant({ ...applicant, studentId: student.id }, [], profile, '2026-11-25'), /eligible/)
  assert.throws(() => enrollApplicant({ ...applicant, status: 'Waitlisted' }, [], profile, '2026-11-25'), /eligible/)
})

const attendanceRows = [
  ['Sem III 2025-26'], ['No.', 'Roll No.', 'Name', 'PRN', 'Signals', 'Signals Lab'],
  ['Total no. of Lectures/PR Conducted', '', '', '', 10, 5], [],
  [1, 27, 'Fictional Student', 'DEMO-01', 8, 4],
]
const course = { id: 'signals', title: 'Signals', studentIds: ['s1'] }
const campus = { accounts: [{ id: 's1', name: 'Fictional Student', active: true, prn: 'DEMO-01', rollNumber: '27', cohort: 'Year 1 · A' }], attendanceImports: [] }
const selection = { included: true, columns: { 4: 'signals', 5: 'signals' } }
const input = { campus, courses: [course], year: '2025–26', semester: '3', cohort: 'Year 1 · A', replace: false,
  selections: { 0: selection, 1: selection } }

test('workbook preview aggregates mapped columns, reports invalid rows, and handles repeats safely', () => {
  const sheets = parseAttendanceSheets([{ name: 'Engineering A', rows: attendanceRows }])
  const preview = attendancePreview({ ...input, sheets })
  assert.deepEqual(preview.issues, [])
  const [total] = preview.proposed
  assert.equal(total.attended, 12)
  assert.equal(total.conducted, 15)
  assert.equal(attendancePreview({ ...input, sheets, campus: { ...campus, attendanceImports: [total] } }).proposed[0].state, 'Unchanged')
  const replaced = attendancePreview({ ...input, sheets, campus: { ...campus, attendanceImports: [{ ...total, attended: 9 }] } })
  assert.match(replaced.issues[0][2], /replacement/i)
  const duplicates = parseAttendanceSheets([{ name: 'First', rows: attendanceRows }, { name: 'Duplicate', rows: attendanceRows }])
  assert.match(attendancePreview({ ...input, sheets: duplicates }).issues[0][2], /duplicate/i)
  const bad = parseAttendanceSheets([{ name: 'Invalid', rows: [...attendanceRows, [2, 90, 'Unknown', '', 15, 3],
    [3, 27, 'Fictional Student', 'DEMO-01', 11, 5]] }])
  const errors = attendancePreview({ ...input, sheets: bad }).issues
  assert.equal(errors.length, 2)
  assert.match(errors[0][2], /roster/)
  assert.match(errors[1][2], /counts/)
})

test('backlogs clear on a passing published repeat while the initial attempt stays in the transcript', () => {
  const fail = gradeAttempt({ credits: 3, internal: 12, external: 20, withLab: 'No' }, 'signals', 1, 'a1')
  const pass = gradeAttempt({ credits: 3, internal: 24, external: 45, lab: 12, withLab: 'Yes' }, 'signals', 2, 'a2')
  assert.equal(fail.grade, 'F')
  assert.equal(pass.grade, 'A+')
  assert.equal(gradeStats([fail]).gpa, '0.00')
  const initial = { id: 'r1', studentId: 's1', year: '2025–26', semester: '1', status: 'Published', attempts: [fail] }
  const repeat = { id: 'r2', studentId: 's1', year: '2025–26', semester: '2', status: 'Draft', attempts: [pass] }
  assert.equal(resultHistory([initial, repeat], 's1').backlogs.length, 1)
  const published = publishResult([initial, repeat], repeat, { name: 'Demo Registrar' }, '2026-11-25T08:00:00Z')
  const history = resultHistory(published.results, 's1')
  assert.equal(history.backlogs.length, 0)
  assert.equal(history.published.length, 2)
  assert.equal(history.cumulative.gpa, '9.00')
  assert.equal(history.cumulative.earned, 3)
  const correction = { ...published.published, id: 'r3', replacesId: 'r2', status: 'Draft' }
  const corrected = publishResult([...published.results, correction], correction, { name: 'Demo Registrar' }, '2026-11-25T09:00:00Z')
  assert.equal(corrected.results.find(item => item.id === 'r2').status, 'Superseded')
  assert.equal(resultHistory(corrected.results, 's1').published.length, 2)
})
