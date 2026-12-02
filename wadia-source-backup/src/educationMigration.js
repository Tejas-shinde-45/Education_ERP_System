import { activityRegister, seedCampus } from './campusData.js'
import { gradeAttempt } from './semesterGrading.js'

const version = 2

export function upgradeEducation(data) {
  const campus = data.campus || seedCampus()
  if (data.version >= version) return { ...data, campus }
  const originalStudents = new Map((data.campus ? seedCampus() : campus).accounts.filter(person => person.role === 'Student').map((person, index) =>
    [person.id, { prn: person.id, rollNumber: String(21 + index), cohort: person.year + ' · A' }]))
  const accounts = campus.accounts.map(person => ({ ...originalStudents.get(person.id), ...person }))
  const sampleStudent = accounts.find(person => person.role === 'Student' && person.active)
  const sampleCourse = campus.courses.find(item => item.studentIds.includes(sampleStudent?.id))
  const sampleFaculty = accounts.find(person => person.department === sampleStudent?.department && person.role === 'Faculty')
  const records = data.registers[activityRegister] || []
  const samples = sampleFaculty && sampleStudent ? [
    {
      id: 'demo-workshop-delivered', ownerId: sampleFaculty.id, coordinatorId: sampleFaculty.id,
      owner: sampleFaculty.name, coordinator: sampleFaculty.name, department: sampleFaculty.department,
      title: 'Applied systems workshop', type: 'Workshop', programme: sampleStudent.program || 'Undergraduate',
      year: '2025–26', term: 'Fall 2025', date: '2025-11-20', start: '14:00', end: '16:00', venue: 'Seminar Hall',
      cohorts: [sampleStudent.cohort || 'Year 2 · A'], budget: 8500, expected: 32, notes: 'Fictional activity used to illustrate the report and participation flow.',
      objectives: 'Apply experimental methods to a systems exercise.', mappings: { PO1: '3', PO5: '2', PSO1: '2' },
      status: 'Approved', scheduleState: 'Scheduled', reviews: [],
      completion: { actual: 31, spend: 7650, proceedings: 'Groups completed and demonstrated a lab exercise.', outcomes: 'Participants documented findings and reviewed feedback.',
        feedback: 'Learners requested a follow-up session.', recommendations: 'Offer a longer practice block.', photos: [],
        participants: [sampleStudent.id], status: 'Verified', certificates: true,
        reviews: [{ actor: 'Alex Morgan', decision: 'Verified', comment: 'Fictional demo evidence reviewed.', date: '2025-11-21T10:00:00Z' }] },
    },
    {
      id: 'demo-forum-to-report', ownerId: sampleFaculty.id, coordinatorId: sampleFaculty.id,
      owner: sampleFaculty.name, coordinator: sampleFaculty.name, department: sampleFaculty.department,
      title: 'Undergraduate research forum', type: 'Seminar', programme: sampleStudent.program || 'Undergraduate',
      year: '2025–26', term: 'Fall 2025', date: '2025-11-21', start: '14:00', end: '15:30', venue: 'Seminar Hall',
      cohorts: [sampleStudent.cohort || 'Year 2 · A'], budget: 4500, expected: 25, notes: 'Fictional approved event awaiting its completion report.',
      objectives: 'Review and discuss student research projects.', mappings: { PO10: '2' }, status: 'Approved', scheduleState: 'Scheduled', reviews: [],
    },
  ] : []
  const sampleResult = sampleStudent && sampleCourse ? [{
    id: 'demo-published-semester', studentId: sampleStudent.id, year: '2025–26', semester: '1', status: 'Published',
    attempts: [gradeAttempt({ credits: 3, internal: 24, external: 48, withLab: 'No' }, sampleCourse.id, 1, 'demo-published-attempt')],
    publishedAt: '2025-11-22T10:00:00Z', publishedBy: 'Alex Morgan',
  }] : []
  const evidenceId = 'activity-sar-demo-workshop-delivered'
  const demoEvidence = samples[0] && !records.some(item => item.id === samples[0].id) && !data.evidence.some(item => item.id === evidenceId)
    ? [{ id: evidenceId, activityId: samples[0].id, criterion: '2:2.1', title: samples[0].title + ' · Completion report',
      year: samples[0].year, department: samples[0].department, owner: samples[0].coordinator, notes: samples[0].completion.outcomes, status: 'Verified' }]
    : []
  return { ...data, version, registers: { ...data.registers, [activityRegister]: [...samples.filter(item => !records.some(record => record.id === item.id)), ...records] },
    evidence: [...data.evidence, ...demoEvidence],
    campus: { ...campus, accounts, attendanceImports: campus.attendanceImports || [], semesterResults: campus.semesterResults || sampleResult } }
}
