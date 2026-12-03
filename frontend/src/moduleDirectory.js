import { catalog, modules, sectionLabel } from './academicData.js'

const group = (name, description, connected, nba, sections = []) => ({ name, description, connected, nba, sections })
const section = (name, description, target = name, nba, connected) => ({ name, description, target, nba, connected })

export const parentTeacherAssignmentPage = 'Assign Parent-Teachers'
export const parentTeacherPages = [
  'Activities & approvals', 'Profile change requests', 'Student clubs', 'Mentoring & student support',
  parentTeacherAssignmentPage,
]

const registerCriteria = {
  Guardians: [9], 'Course registration': [2, 4], 'Academic progression': [4], 'Student surveys': [2, 8, 9],
  'Career guidance': [4, 9], 'Industry training': [2, 4], Incubation: [4, 6], 'Inclusion & support': [9], Grievances: [9],
  'Curriculum versions': [1], 'Program outcomes': [1, 3], 'Course outcomes': [1, 3], 'CO–PO mapping': [1, 3],
  'Attainment runs': [3], 'CO attainment': [3], 'PO attainment': [3], 'Annual intakes': [4, 5],
  'Qualifications & experience': [5], 'Workload & visiting faculty': [5], Appraisals: [5, 8], 'Faculty leave': [5],
  'Research & publications': [6], 'Books & chapters': [6], 'Patents & prototypes': [6], 'PhD supervision': [6],
  'FDPs & MOOCs': [5, 6], 'E-content & professional memberships': [6], 'Industry collaborations': [2, 6],
  'Sponsored research, consultancy & grants': [6], 'Laboratories & equipment': [7], 'Maintenance & safety': [7],
  'Learning & computing resources': [7], 'Technical staff': [7], 'Academic audits': [8, 9],
  'Action taken reports': [8], 'Improvement cycles': [8], 'Committees & meetings': [8, 9],
  'Institutional policies': [9], Budgets: [7, 9], 'SDG & education initiatives': [8, 9],
}

const registersWithDedicatedViews = new Set([
  'Activities & approvals', 'Attendance records', 'Assessment marks', 'Mentoring',
  'Parent–teacher meetings', 'Student achievements & evidence',
])
export const registerModules = modules.filter(item => !registersWithDedicatedViews.has(item.name))
const registerSections = registerModules.map(item => ({
  ...section(item.name, 'Records ' + item.subject.toLowerCase() + ' details, ownership, academic year, department and status.' +
    (item.metric ? ' Tracks ' + item.metric + '.' : ''), item.id, registerCriteria[item.name]),
  group: item.group,
}))

const reportSpecs = [
  ['Attendance by department', 'Summarizes session attendance across departments.', [2, 4]],
  ['Imported semester attendance', 'Summarizes attendance totals imported from semester workbooks.', [2, 4]],
  ['Assessment performance', 'Compares marks and results for recorded assessments.', [3, 4]],
  ['Course registration', 'Counts student enrolments in course sections.', [2, 4]],
  ['Student financials', 'Summarizes student invoices, collections, refunds and aid.', [9]],
  ['Faculty workload', 'Compares teaching assignments and workload.', [5]],
  ['Faculty research output', 'Summarizes recorded faculty research and publications.', [6]],
  ['Student–faculty ratio', 'Compares registered students and instructors across departments.', [5]],
  ['CO attainment', 'Summarizes recorded course outcome attainment.', [3]],
  ['PO attainment', 'Summarizes recorded programme outcome attainment.', [3]],
  ['Activity approval status', 'Counts proposals by approval status.', [2, 9]],
  ['Activity delivery and spending', 'Compares proposed budgets and delivered activities.', [2, 9]],
  ['Activity PO / PSO coverage', 'Shows outcomes mapped to student activities.', [2, 3]],
  ['NBA evidence coverage', 'Compares evidence coverage across SAR sections.', [1, 2, 3, 4, 5, 6, 7, 8, 9]],
  ['Academic audits', 'Summarizes recorded academic audit activity.', [8, 9]],
]
export const directoryReportTypes = reportSpecs.map(([name]) => name)
const sarSections = [...new Set(catalog.map(item => item.section))].map(key => {
  const heading = catalog.find(item => item.section === key && item.code === key) || catalog.find(item => item.section === key)
  const name = sectionLabel(key)
  return section(/^\d+$/.test(key) ? name + ' · ' + heading.title : name, heading.description, 'criterion:' + key,
    /^\d+$/.test(key) ? [Number(key)] : [])
})

export const moduleDirectory = [
  group('Overview', 'Shows a role-specific home dashboard for students, faculty and administrators.', ['My Profile', 'Academics', 'Faculty & HR', 'Timetable', 'Finance'], [4, 5, 9], [
    section('Campus dashboard', 'Shows enrolments, faculty counts, attendance, schedules and finance summaries.', '#campus-dashboard'),
    section('Student notice', 'Shows the highest-priority active notice as a compact card until it expires.', '#student-notices', [9], ['Manage notices']),
    section('Notifications', 'Shows active notices from the top bar and lightens cards once a student opens them.', '#notice-notifications-title', [9], ['Manage notices']),
  ]),
  group('Manage notices', 'Publishes and targets announcements, priorities and document attachments.', ['Overview', 'My Profile', 'Users & audit'], [9], [
    section('Notice composer', 'Creates announcements for selected student audiences and optionally expires them after a chosen date.', '#notice-composer'),
  ]),
  group('My Profile', 'Opens the signed-in student or faculty member’s profile and evidence.', ['Students & Admissions', 'Mentoring & student support', 'Profile change requests', 'Student clubs', 'Faculty & HR', 'NBA SAR Center'], [4, 5, 6, 8, 9], [
    section('Faculty portfolio', 'Captures faculty identity, qualifications, professional development and research evidence with PDFs.', 'faculty-evidence', [5, 6, 8, 9]),
    section('Basic & academic identity', 'Shows identity, enrolment identifiers, photo, completion and missing required fields.', 'identity'),
    section('Parent & guardian', 'Records guardian details, addresses and emergency contacts.', 'family', [9]),
    section('Health & medical', 'Stores medical information shared within permitted profile access.', 'health', [9]),
    section('Achievements & certifications', 'Records achievements and supporting certificates.', 'achievement', [4]),
    section('Resume & career', 'Tracks career pathway and resume versions.', 'career', [4, 9]),
    section('Events participated', 'Shows verified participation and available certificates.', 'events', [2, 4]),
    section('Change requests', 'Lets students request field corrections and view decisions and correction history.', 'requests', [9]),
  ]),
  group('Parent-Teacher', 'Groups activity approvals, profile requests, student clubs, and mentoring in one workspace.', parentTeacherPages, [2, 3, 4, 9],
    parentTeacherPages.map(name => ({ ...section(name, 'Opens the ' + name.toLowerCase() + ' workspace.', null), page: name }))),
  group(parentTeacherAssignmentPage, 'Lets Super Admin assign selected students from multiple classes to a Parent-Teacher.', ['Parent-Teacher', 'Profile change requests', 'Mentoring & student support'], [9]),
  group('Profile change requests', 'Gives assigned Parent-Teachers a dashboard for student profile completion and correction requests.', ['Parent-Teacher', 'My Profile', 'Mentoring & student support', 'Users & audit'], [9], [
    section('Assigned student profiles', 'Graphs complete and incomplete profiles, with division and completion filters.', '#assigned-student-profiles'),
    section('Request queue', 'Filters requests by waiting time and supports reviews, replies and recorded decisions.', '#profile-request-queue'),
  ]),
  group('Activities audit log', 'Tracks activity changes, approvals, attendance and event allocations for review and export.', ['Activities & approvals', 'Student clubs', 'Users & audit'], [8, 9]),
  group('Students & Admissions', 'Lists students by department and gives staff access to student records.', ['Admissions decisions', 'My Profile', 'Academics', 'Mentoring & student support'], [4, 9], [
    section('Student directory', 'Searches student records by name, PRN, roll number or account ID and filters by department, year, division, programme, batch and status.', null),
  ]),
  group('Admissions decisions', 'Tracks applications, review decisions, onboarding and enrolment.', ['Students & Admissions', 'My Profile', 'Finance'], [4, 9], [
    section('Application queue', 'Filters applications and records admission decisions and their history.', '#applicant-queue'),
    section('Enrolment and onboarding', 'Select an admitted application to create an enrolled student record.', '#applicant-queue'),
  ]),
  group('Faculty & HR', 'Provides the Faculty Information System directory and links faculty records with workload, qualifications and contributions.', ['Academic modules', 'Academics', 'Timetable', 'Reports & analytics'], [5, 6], [
    section('Faculty directory', 'Searches faculty records and filters by department, academic rank or designation, and status.', null),
    section('Qualifications & experience', 'Opens the faculty qualifications register.', 'qualifications-experience', [5], ['Academic modules']),
    section('Workload & visiting faculty', 'Opens the workload and visiting faculty register.', 'workload-visiting-faculty', [5], ['Academic modules']),
    section('Research & publications', 'Opens the faculty contributions register.', 'research-publications', [6], ['Academic modules']),
  ]),
  group('Academics', 'Connects subject enrolment and teaching assignments with course materials and attendance.', ['My Profile', 'Faculty & HR', 'Timetable', 'Examinations'], [1, 2, 3], [
    section('Subjects and study materials', 'Lists enrolled or assigned subjects and supports course materials, bookmarks and downloads.', 'Subjects', [1, 2]),
    section('Attendance register', 'Records attendance, imports semester spreadsheets and shows student subject attendance.', 'Attendance register', [2, 4]),
  ]),
  group('Timetable', 'Plans weekly teaching schedules with faculty, room and division collision checks.', ['Academics', 'Faculty & HR', 'Activities & approvals'], [2, 5, 7], [
    section('Collective timetable', 'Shows all divisions together, with shared sessions and PDF export.', 'collective'),
    section('Division timetable', 'Shows a single division week with days across and teaching hours down.', 'division'),
    section('Timetable editor', 'Supports drag and drop, subject assignment, breaks, practicals and undo or redo in edit mode.', '#timetable-editor'),
  ]),
  group('Finance', 'Tracks the student fee ledger, collections and financial support.', ['Students & Admissions', 'Reports & analytics'], [9], [
    section('Invoices', 'Issues and filters student fee invoices.'),
    section('Payments & reconciliation', 'Records payments and matches them to bank statements.'),
    section('Refunds', 'Records refund requests, processing and references.'),
    section('Scholarships & financial aid', 'Records awards and applies financial assistance to student fees.'),
  ]),
  group('Examinations', 'Maintains assessment scores and published semester results.', ['Academics', 'My Profile', 'Reports & analytics'], [3, 4], [
    section('Assessment marks', 'Records and reports marks by course section.'),
    section('Semester results', 'Manages grading, attempts, backlogs and publication.'),
  ]),
  group('Mentoring & student support', 'Tracks assigned mentors, student follow-ups, emergency contacts and support evidence.', ['My Profile', 'Profile change requests', 'Activities & approvals'], [4, 9], [
    section('Student roster', 'Lists assigned students and opens their support and emergency contact details.', '#mentor-roster'),
    section('Verified participation', 'Shows verified activities and available certificates.', '#mentor-participation'),
    section('Support history', 'Records check-ins, follow-ups, evidence and Parent-Teacher meetings.', '#mentor-support'),
    section('Mentor assignments', 'Shows student and mentor assignments, with assignment and import controls for administrators.', '#mentor-assignments'),
  ]),
  group('Activities & approvals', 'Manages proposals, reviews, scheduling, participation evidence and activity completion.', ['Student clubs', 'Timetable', 'Activities audit log', 'NBA SAR Center'], [2, 3, 9], [
    section('Club calendar', 'Shows scheduled club events and shared calendar information.', 'Club calendar'),
    section('Activity register', 'Creates and tracks proposals, budgets, outcome mappings and completion.', 'Register'),
    section('General activity calendar', 'Views scheduled general activities by date.', 'Calendar'),
    section('Review queue', 'Shows proposals awaiting a decision.', 'Review queue'),
  ]),
  group('Student clubs', 'Manages club discovery, event proposals, approvals, attendance and certificates.', ['Activities & approvals', 'My Profile', 'Activities audit log'], [2, 4, 9], [
    section('Discover', 'Lists visible clubs and activity details.'),
    section('Calendar', 'Shows approved or published events on the calendar.'),
    section('My proposals', 'Lets authorised club members manage their proposals.'),
    section('Approval queue', 'Lets designated reviewers process proposals.'),
  ]),
  group('Academic modules', 'Provides subject registers used across the SIS, Faculty Information System and quality office.', ['My Profile', 'Faculty & HR', 'Reports & analytics', 'NBA SAR Center'], [1, 2, 3, 4, 5, 6, 7, 8, 9], registerSections),
  group('NBA SAR Center', 'Tracks accreditation evidence and completion using the ERP\'s Tier-I SAR catalog.', ['Academic modules', 'Reports & analytics', 'Activities & approvals'], [1, 2, 3, 4, 5, 6, 7, 8, 9], [
    section('Accreditation progress', 'Shows evidence coverage and completion by criterion, year and department.', 'Overview'),
    section('Criteria & evidence', 'Lists required evidence, uploaded records and gaps per criterion.'),
    section('All evidence', 'Opens the combined evidence register.'),
    section('Formula calculator', 'Calculates supported draft NBA metrics.'),
    section('SAR evidence package', 'Builds a report across all criteria, including missing evidence.'),
    ...sarSections,
  ]),
  group('Users & audit', 'Manages user accounts, permission assignments and the ERP audit trail.', ['Students & Admissions', 'Faculty & HR', 'Activities audit log'], [8, 9], [
    section('Accounts', 'Manages roles, departments, status and imports, with the admin degree selector, account search, and student class and faculty rank filters.'),
    section('Audit trail', 'Filters changes recorded by the ERP.'),
  ]),
  group('Reports & analytics', 'Summarizes campus and accreditation records by academic year and department.', ['Academic modules', 'NBA SAR Center', 'Academics', 'Finance'], [2, 3, 4, 5, 6, 8, 9], [
    section('Student cohort profile', 'Reports enrolment and career intentions by department.', 'cohort'),
    ...reportSpecs.map(([name, description, nba]) => section(name, description, name, nba)),
  ]),
  group('Settings', 'Manages appearance and helps users understand the ERP, its database structure and delivery progress.', ['Database Schema', 'Module completions'], [], [
    section('Module overview', 'Lists modules and submodules, their connections and NBA evidence references.', 'module-overview'),
    section('Themes', 'Switches between Classic, Wadia Blue & Yellow, and Wadia Dark in the current browser.', 'themes'),
    section('Animations', 'Turns navigation transitions on or off in the current browser.', 'navigation-animations'),
    section('Collapsible navigation', 'Keeps the sidebar open by default or uses an icon rail that expands on hover, keyboard focus, or tap.', 'navigation-layout'),
    section('ERP Architecture', 'Explains how React, Django and PostgreSQL connect.', 'erp-architecture'),
    section('Database Schema', 'Shows tables, relationships, indexes and schema diagnostics.', 'Database Schema'),
    section('Module completions', 'Tracks planned work and ideas by module, with acceptance checklists and verification results.', 'Module completions'),
  ]),
]

export const criteriaTitles = new Map(catalog.filter(item => item.section === item.code && /^\d+$/.test(item.code))
  .map(item => [Number(item.code), item.title]))

export function overviewSection() {
  return new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search).get('section') || ''
}

export function overviewChoice(choices, fallback) {
  const requested = overviewSection()
  return choices.includes(requested) ? requested : fallback
}
