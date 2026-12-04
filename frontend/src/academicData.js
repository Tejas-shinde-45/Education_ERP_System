import { departments, students, sessions } from './data.js'
import catalog from './nba-catalog.json' with { type: 'json' }
import { seedStudentOperations } from './studentOperations.js'
export { sectionLabel } from './sarPackage.js'

export { catalog }
export const years = ['2025–26', '2026–27', '2024–25', '2023–24']
export const departmentNames = departments.map(({ name }) => name)
export const facultyNames = ['Dr. Ananya Bose', 'Prof. Karan Shah', 'Dr. Neel Iyer', 'Dr. Priya Menon', 'Prof. Rohit Das']

// Each register includes the terminology used for its title and owner fields.
const groups = {
  'Student records & support': [
    ['Guardians', 'Relationship', 'Student', 'Parent and emergency contact'],
    ['Course registration', 'Course section', 'Student', 'CS301 · Distributed Systems'],
    ['Academic progression', 'Milestone', 'Student', 'Semester progression review'],
    ['Student surveys', 'Survey', 'Student', 'Course feedback survey'],
    ['Career guidance', 'Case', 'Student', 'Career readiness consultation'],
    ['Industry training', 'Placement', 'Student', 'Industrial training placement'],
    ['Incubation', 'Project', 'Student', 'Campus innovation project'],
    ['Student achievements & evidence', 'Achievement', 'Student', 'Intercollegiate project finalist'],
    ['Inclusion & support', 'Support record', 'Student', 'Accessible learning review'],
    ['Grievances', 'Case', 'Student', 'Academic support request'],
  ],
  'Teaching & student outcomes': [
    ['Attendance records', 'Course', 'Student', 'CS301 · Distributed Systems', 'Attendance (%)'],
    ['Assessment marks', 'Assessment', 'Student', 'Internal assessment', 'Marks (%)'],
    ['Curriculum versions', 'Curriculum', 'Coordinator', 'Undergraduate curriculum revision'],
    ['Program outcomes', 'Outcome', 'Coordinator', 'PO1 · Engineering knowledge'],
    ['Course outcomes', 'Outcome', 'Instructor', 'CO1 · Evaluate distributed designs'],
    ['CO–PO mapping', 'Mapping', 'Instructor', 'CS301 CO1 → PO1', 'Mapping level (1–3)'],
    ['Attainment runs', 'Calculation run', 'Coordinator', 'Direct assessment attainment'],
    ['CO attainment', 'Course outcome', 'Instructor', 'CS301 · CO1', 'Attainment (%)'],
    ['PO attainment', 'Program outcome', 'Coordinator', 'PO1 · Engineering knowledge', 'Attainment (%)'],
    ['Annual intakes', 'Program', 'Coordinator', 'Approved undergraduate intake', 'Sanctioned seats'],
  ],
  'Faculty & research': [
    ['Qualifications & experience', 'Qualification', 'Faculty', 'Doctoral qualification review'],
    ['Workload & visiting faculty', 'Teaching assignment', 'Faculty', 'Semester teaching allocation', 'Teaching hours / week'],
    ['Appraisals', 'Appraisal', 'Faculty', 'Annual performance review'],
    ['Faculty leave', 'Leave request', 'Faculty', 'Academic conference leave'],
    ['Research & publications', 'Publication', 'Faculty', 'Applied systems research'],
    ['Books & chapters', 'Publication', 'Faculty', 'Foundations of applied computing'],
    ['Patents & prototypes', 'Innovation', 'Faculty', 'Smart laboratory prototype'],
    ['PhD supervision', 'Research topic', 'Faculty', 'Applied research supervision'],
    ['FDPs & MOOCs', 'Training', 'Faculty', 'Outcome based education workshop'],
    ['E-content & professional memberships', 'Resource', 'Faculty', 'Digital teaching resource'],
    ['Industry collaborations', 'Collaboration', 'Faculty', 'Industry advisory partnership'],
    ['Sponsored research, consultancy & grants', 'Project', 'Faculty', 'Industry sponsored research project', 'Funding (₹ lakh)'],
  ],
  'Campus & mentoring': [
    ['Activities & approvals', 'Activity', 'Coordinator', 'Industry expert seminar'],
    ['Mentoring', 'Mentoring case', 'Student', 'Academic progress discussion'],
    ['Parent–teacher meetings', 'Meeting', 'Student', 'Semester progress conference'],
    ['Laboratories & equipment', 'Facility', 'Coordinator', 'Undergraduate teaching laboratory'],
    ['Maintenance & safety', 'Inspection', 'Coordinator', 'Equipment and safety inspection'],
    ['Learning & computing resources', 'Resource', 'Coordinator', 'Student computing facility'],
    ['Technical staff', 'Assignment', 'Coordinator', 'Laboratory support roster'],
  ],
  'Quality & governance': [
    ['Academic audits', 'Audit', 'Coordinator', 'Internal academic audit'],
    ['Action taken reports', 'Action', 'Coordinator', 'Follow-up on course file review'],
    ['Improvement cycles', 'Initiative', 'Coordinator', 'Program outcome improvement'],
    ['Committees & meetings', 'Committee', 'Coordinator', 'Academic quality committee'],
    ['Institutional policies', 'Policy', 'Coordinator', 'Continuous assessment policy'],
    ['Budgets', 'Budget line', 'Coordinator', 'Laboratory modernization', 'Allocation (₹ lakh)'],
    ['SDG & education initiatives', 'Initiative', 'Coordinator', 'Sustainable campus initiative'],
  ],
}

export const modules = Object.entries(groups).flatMap(([group, registers]) =>
  registers.map(([name, subject, owner, example, metric]) => ({
    id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, ''),
    group, name, subject, owner, example, metric,
  })),
)

export const evidenceModule = { name: 'SAR evidence register', subject: 'Evidence title', owner: 'Coordinator', evidence: true }
const storageKey = 'askshree_education_erp_academic_v1'

function studentDepartment(student) {
  return departmentNames.find(department => student.program.includes(department)) ||
    (student.program.startsWith('BBA') ? 'Business' : 'Arts & Humanities')
}

export function createSampleAcademicData() {
  const registers = {}
  for (const [index, module] of modules.entries()) {
    registers[module.id] = years.flatMap((year, yearIndex) => students.map((student, personIndex) => ({
      id: `${module.id}-${yearIndex}-${personIndex}`,
      title: module.name === 'Attendance records' ? sessions[personIndex % sessions.length].course : module.example,
      owner: module.owner === 'Student' ? student.name : facultyNames[personIndex],
      department: module.owner === 'Student' ? studentDepartment(student) : departmentNames[personIndex],
      year,
      status: (module.name === 'Activities & approvals'
        ? ['Completed', 'Submitted', 'HOD approved', 'Admin approved', 'Draft']
        : ['Completed', 'In review', 'Active', 'Completed', 'Pending'])[(index + personIndex + yearIndex) % 5],
      value: module.metric ? sampleMetric(module, student, personIndex, yearIndex) : '',
      notes: 'Fictional academic ERP sample.',
    })))
  }
  const criteria = ['A1', '1.1', '2.1', '3.1', '4.1', '5.1', '6.1', '7.1', '8.1', '9.1']
  return {
    registers,
    operations: seedStudentOperations(),
    evidence: catalog.filter(item => criteria.includes(item.code)).flatMap((item, index) =>
      years.map((year, yearIndex) => ({
        id: `evidence-${item.section}-${item.code}-${yearIndex}`,
        criterion: `${item.section}:${item.code}`,
        title: item.title,
        department: departmentNames[index % departmentNames.length],
        owner: facultyNames[index % facultyNames.length],
        year,
        status: ['Verified', 'Submitted', 'Draft'][(index + yearIndex) % 3],
        notes: 'Fictional sample evidence reference.',
      }))),
  }
}

function sampleMetric(module, student, person, year) {
  if (module.name === 'Attendance records') return Math.max(0, student.attendance - year * 3)
  if (module.metric.includes('%')) return 62 + person * 6 - year * 4
  if (module.metric.includes('Mapping')) return (person % 3) + 1
  if (module.metric.includes('hours')) return 12 + person * 2 - year
  if (module.metric.includes('seats')) return 60 + person * 30
  return 4 + person * 2 - year
}

export function loadAcademicData() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey))
    if (saved?.registers && Array.isArray(saved.evidence)) {
      return saved.operations ? saved : { ...saved, operations: seedStudentOperations() }
    }
  } catch { /* Use demo records if saved data is unavailable. */ }
  return createSampleAcademicData()
}

export function saveAcademicData(data) {
  localStorage.setItem(storageKey, JSON.stringify(data))
}

export const criterionKey = item => `${item.section}:${item.code}`
