// Table numbers, assessment labels and maximum marks follow the supplied Tier-I GAPC v4.0 SAR.
const currentYears = ['CAY', 'CAYm1', 'CAYm2']
const assessmentYears = ['CAYm1', 'CAYm2', 'CAYm3']
const graduationYears = ['LYG', 'LYGm1', 'LYGm2']
const financialYears = ['CFYm1', 'CFYm2', 'CFYm3']
const outcomes = [...Array.from({ length: 11 }, (_, i) => 'PO' + (i + 1)), 'PSO1', 'PSO2', 'PSO3']
const columns = value => value.split('|')
const series = (items, years = assessmentYears) => ({
  headers: ['Item', ...years], rows: items.map(item => [item, ...years.map(() => '')]), firstColumn: 0.44,
})
const yearRows = years => ({ rows: years.map(year => [year]) })
const yearly = { periods: assessmentYears }
const financial = { periods: financialYears }
const wide = { landscape: true }
const matrix = { ...wide, firstColumn: 0.14 }
const api = series(['X: Mean GPA of successful students (out of 10)', 'Y: Students who passed', 'Z: Students who appeared', 'Academic Performance Index (X × Y ÷ Z)'])
const budgetHeaders = ['Item', ...['CFY', ...financialYears].flatMap(year => [year + ' budget', year + ' actual'])]
const funding = { ...yearly, subtotal: 'Amount received (INR lakh)', total: 'Total received across assessment years (INR lakh)' }
const admissionsYears = [...currentYears, 'CAYm3', 'CAYm4 (LYG)', 'CAYm5 (LYGm1)', 'CAYm6 (LYGm2)']

export const sarMarks = Object.fromEntries((
  '1:120 1.1:35 1.1.1:5 1.1.2:5 1.1.3:10 1.1.4:5 1.1.5:10 1.2:30 1.2.1:10 1.2.2:10 1.2.3:5 1.2.4:5 1.3:20 1.3.1:5 1.3.2:15 1.4:30 1.4.1:15 1.4.2:15 1.5:5 ' +
  '2:120 2.1:20 2.2:25 2.3:10 2.4:10 2.5:10 2.6:10 2.7:20 2.8:15 ' +
  '3:120 3.1:10 3.2:10 3.3:10 3.4:10 3.5:20 3.6:10 3.7:25 3.7.1:5 3.7.2:20 3.8:25 ' +
  '4:120 4.1:20 4.2:15 4.3:10 4.4:10 4.5:10 4.6:30 4.7:25 4.7.1:5 4.7.2:10 4.7.3:5 4.7.4:5 ' +
  '5:100 5.1:30 5.2:25 5.3:25 5.4:10 5.5:10 ' +
  '6:120 6.1:60 6.1.1:5 6.1.2:10 6.1.2.1:5 6.1.2.2:5 6.1.3:7 6.1.4:8 6.1.5:10 6.1.6:10 6.1.7:10 6.2:60 6.2.1:10 6.2.2:5 6.2.3:10 6.2.4:15 6.2.5:15 6.2.6:5 ' +
  '7:100 7.1:40 7.2:20 7.3:10 7.4:10 7.5:20 ' +
  '8:80 8.1:40 8.1.1:20 8.1.2:20 8.2:15 8.3:15 8.4:10 ' +
  '9:120 9.1:5 9.2:5 9.3:10 9.3.1:5 9.3.2:5 9.4:10 9.5:5 9.6:25 9.6.1:10 9.6.2:10 9.6.3:5 9.7:12 9.8:8 9.9:5 9.10:5 9.11:10 9.12:5 9.13:10 9.14:5'
).split(' ').map(entry => entry.split(':')))

export const sarTables = [
  ['1.1.5', '1.1.5.1', 'Mapping of PEOs with mission', 'PEO statement|M1|M2|M3',
    { rows: [['PEO 1'], ['PEO 2'], ['PEO 3']], firstColumn: 0.55, note: 'Correlation: 1 = low, 2 = medium, 3 = high. Provide a rationale for the mapping.' }],
  ['1.2.2', '1.2.2.1', 'Teaching and learning scheme', 'Course code|Course title|Classroom instruction (hours)|Lab instruction (hours)|Term work and self-learning (hours)|Total semester hours|Credits',
    { group: ['Teaching and learning scheme', 2, 5], note: 'The reference uses 30 total hours per credit.' }],
  ['1.2.3', '1.3.3.1', 'Programme curriculum by component', 'Curriculum component|% of total credits|Contact hours|Credits',
    { rows: ['Basic sciences', 'Basic engineering', 'Humanities and social sciences', 'Programme core', 'Programme electives', 'Open electives', 'Projects', 'Internships / seminars', 'Other', 'Total credits'].map(item => [item]), firstColumn: 0.45 }],
  ['1.3.2', '1.3.1', 'Courses linked to POs and PSOs', 'PO / PSO|Relevant courses', { rows: outcomes.map(item => [item]), firstColumn: 0.24 }],
  ['1.4.1', '1.4.1.1', 'Course outcomes', 'Semester|Course code|Course title|Outcome number|Outcome statement'],
  ['1.4.2', '1.4.2', 'Course articulation matrix', ['Course outcome', ...outcomes],
    { ...matrix, groups: [['Programme outcomes', 1, 11], ['Programme-specific outcomes', 12, 3]], note: 'Enter 1, 2, or 3 for the strength of correlation. Use a dash for no correlation.' }],
  ['1.5', '1.5.1', 'Programme articulation matrix', ['Course code', 'Course name', ...outcomes], matrix],
  ['3.8', '3.8.1', 'Direct PO and PSO attainment', ['Course', ...outcomes], matrix],
  ['3.8', '3.8.2', 'Indirect PO and PSO attainment', ['Survey', ...outcomes], matrix],
  ['3.8', '3.8.3', 'Overall PO and PSO attainment', ['Assessment', ...outcomes],
    { ...matrix, rows: [['Direct attainment'], ['Indirect attainment'], ['Overall attainment']] }],
  ['4', '4A', 'Admission details excluding multiple entry and exit', null,
    { ...series(['N: Sanctioned intake', 'N1: Adjusted first-year admissions', 'N2: Lateral entry', 'N3: Separate division', 'N4: Supernumerary admissions', 'Total: N1 + N2 + N3 + N4'], admissionsYears), ...wide }],
  ['4', '4B', 'Admissions and exits through multiple-entry and exit points', null,
    { ...series(['N52: Entries in year 2', 'N53: Entries in year 3', 'N54: Entries in year 4', 'N5: Total multiple entries', 'N61: Exits after year 1', 'N62: Exits after year 2', 'N63: Exits after year 3', 'N6: Total multiple exits'], admissionsYears), ...wide }],
  ['4', '4C', 'Students graduating within the stipulated programme duration', 'Year of entry|Adjusted cohort (N1 + N2 + N3 + N4 + N5 - N6)|Year I|Year II|Year III|Year IV',
    { ...yearRows(admissionsYears), group: ['Successful students by year of study', 2, 4] }],
  ['4.1', '4.1.1', 'First-year enrolment ratio', null, series(['N: Sanctioned programme intake', 'N1: Adjusted first-year admissions', 'N4: Supernumerary quota admissions', 'Enrolment ratio (%)'], currentYears)],
  ['4.1', '4.1.2', 'Marks distribution for first-year enrolment', 'Three-year average enrolment|Maximum applicable marks',
    { rows: [[90, 20], [80, 17], [70, 14], [60, 11], [50, 8], [40, 5]].map(([p, m]) => ['At least ' + p + '%', m]) }],
  ['4.2', '4.2.1', 'Success rate within the stipulated duration', null, series(['A: Adjusted cohort admissions', 'B: Graduated within the stipulated duration', 'Success rate (B ÷ A)'], graduationYears)],
  ...['First', 'Second', 'Third'].map((year, i) => ['4.' + (3 + i), '4.' + (3 + i) + '.1', year + '-year academic performance', null, api]),
  ['4.6', '4.6.1', 'Placement, higher studies and entrepreneurship', null, series(['FS: Final-year students', 'X: Placed', 'Y: Admitted to higher studies', 'Z: Entrepreneurs', 'Placement index'], graduationYears)],
  ['4.7.1', '4.7.1.1', 'Active professional societies, chapters and clubs', 'S.N.|Society, body, chapter or club', { source: 'clubs' }],
  ['4.7.1', '4.7.1.2', 'Events organised by societies, chapters and clubs', 'S.N.|Society, body, chapter or club|Event|National / international level|Event date', { ...yearly, source: 'clubEvents' }],
  ['4.7.2', '4.7.2.1', 'Student participation in professional events', 'S.N.|Student name|Event|State / national / international level|Date|Award', yearly],
  ['4.7.3', '4.7.3.1', 'Students involved in departmental publications', 'S.N.|Journal, magazine or newsletter|Editor|Student and semester|Number of issues|Hard / soft copy', yearly],
  ['4.7.4', '4.7.4.1', 'Student publications', 'S.N.|Student and semester|Publisher|Journal or conference|Volume and issue|Award', yearly],
  ['5', '5A', 'Faculty details', 'S.N.|Faculty name|PAN|APAAR faculty ID|Highest degree|University|Specialisation|Institution joining date|Department joining date|Years of experience here|Designation at joining|Present designation|Professor / associate professor designation date|Association type|Full / part time|Currently associated?|Leaving date',
    { ...wide, note: 'Include eligible faculty from the department and allied departments for the assessment period.' }],
  ['5.1', '5.1.2', 'Student-faculty ratio', null, series(['UG students by programme and year (II-IV)', 'PG students by programme and year (I-II)', 'DS: Department students', 'AS: Allied department students', 'S: Total eligible students', 'DF: Department faculty', 'AF: Allied department faculty', 'F: Total regular and contract faculty', 'PoP: Professors of practice', 'FF: First-year-only faculty', 'TF: F + PoP - FF', 'SFR: S ÷ TF', 'Three-year average SFR'], currentYears)],
  ['5.2', '5.2.1', 'Faculty qualifications', 'Year|PhD faculty (X)|ME / MTech faculty (Y)|Required faculty (RF)|Qualification index (FQI)', yearRows(currentYears)],
  ['5.3', '5.3.1', 'Faculty cadre proportions', 'Year|Required|Available|Required|Available|Required|Available',
    { ...yearRows(currentYears), groups: [['Professors', 1, 2], ['Associate professors', 3, 2], ['Assistant professors', 5, 2]] }],
  ['5.4', '5.4.1', 'Visiting and adjunct teaching and practical loads', 'S.N.|Name|Designation and organisation|Course|Hours handled', yearly],
  ['5.5', '5.5.1', 'Faculty retention ratio', null, series(['RF: Required faculty', 'AF: Available faculty', 'A: Less than one year', 'B: One to two years', 'C: Two to three years', 'D: Three to four years', 'E: Four years or more', 'Faculty retention ratio'], currentYears)],
  ['6.1.1', '6.1.1.1', 'Faculty memberships', 'S.N.|Faculty member|National / international professional society or body|Grade, level or position'],
  ['6.1.2.1', '6.1.2.1.1', 'Faculty serving as STTP / FDP resource persons', 'S.N.|Faculty member|STTP / FDP|Date|Location|Organiser', yearly],
  ['6.1.2.2', '6.1.2.2.1', 'Faculty participation in STTP / FDP events', ['S.N.', 'Faculty member', ...assessmentYears], { group: ['Participation points (maximum 5 per faculty member)', 2, 3] }],
  ['6.1.3', '6.1.3.1', 'MOOC development by faculty', 'S.N.|Faculty member|Course developed on SWAYAM'],
  ['6.1.4', '6.1.4.1', 'MOOC certifications obtained by faculty', 'S.N.|Faculty member|Course passed|Offering agency|Grade'],
  ['6.1.5', '6.1.5.1', 'FDPs and STTPs organised by the department', 'S.N.|Programme|Date|Duration|Speaker, designation and organisation|Attendance', yearly],
  ['6.1.6', '6.1.6.1', 'Faculty involvement in student innovation projects', 'S.N.|Faculty member|Event|Date|Location|Website'],
  ['6.1.7', '6.1.7.1', 'Faculty internship, training and collaboration', 'S.N.|Faculty member|Internship, training or collaboration|Company|Duration and place|Outcomes'],
  ['6.2.1', '6.2.1.1', 'Faculty publications', null, series(['Peer-reviewed journal papers', 'Peer-reviewed conference papers', 'Books and book chapters'])],
  ['6.2.2', '6.2.2.1', 'PhD enrolment and graduation', null, series(['Enrolled PhD students', 'Graduated PhD students'])],
  ['6.2.4', '6.2.4.1', 'Externally sponsored research projects', 'S.N.|PI|Co-PI|Department|Project title|Funding agency|Duration|Amount (INR lakh)', funding],
  ['6.2.5', '6.2.5.1', 'Externally funded consultancy projects', 'S.N.|PI|Co-PI|Department|Project title|Funding agency|Duration|Amount (INR lakh)',
    { ...funding, note: 'Include consultancy projects only. Exclude infrastructure projects.' }],
  ['6.2.6', '6.2.6.1', 'Institutional seed money and internal research grants', 'S.N.|Faculty member|Project or supported activity|Duration|Amount received (INR lakh)|Amount used (INR lakh)|Project outcomes',
    { ...funding, valueColumn: 4, note: 'Record funding received and used separately. Exclude projects already listed under sponsored research or consultancy.' }],
  ['7.1', '7.1.1', 'Laboratories and technical staff', 'S.N.|Laboratory|Students per setup|Major equipment|Weekly use and courses|Staff member|Designation|Qualification',
    { group: ['Technical staff', 5, 3] }],
  ['7.2', '7.2.1', 'Additional facilities supporting learning', 'S.N.|Facility|Details|Purpose|Utilisation|Relevant POs / PSOs'],
  ['7.4', '7.4.1', 'Laboratory safety measures', 'S.N.|Laboratory|Safety measures'],
  ['7.5', '7.5.1', 'Project and research laboratories or centres of excellence', 'S.N.|Laboratory or centre name'],
  ['8.3', '8.3.1', 'Improvement in qualifications and publications', null, series(['Faculty with PhDs', 'Peer-reviewed journal papers', 'Peer-reviewed conference papers'])],
  ['8.4', '8.4.1', 'Improvement in academic performance', null, series(['First-year API (4.3)', 'Second-year API (4.4)', 'Third-year API (4.5)'])],
  ['9.1', '9.1.1', 'First-year student-faculty ratio', 'Year|Sanctioned UG intake (S4)|Required faculty (RF4)|Basic sciences and humanities faculty (NS1)|Engineering science faculty (NS2)|Weighted faculty %',
    { rows: [...currentYears, 'Average'].map(year => [year]), note: 'Weighted faculty % = (0.8 × NS1 + 0.2 × NS2) ÷ RF4 × 100, where RF4 = S4 ÷ 20.' }],
  ['9.7', '9.7.1', 'Institution-level budget and expenditure summary', 'Fee income|Government grants|Other income|Actual expenditure|Student count|Expenditure per student',
    { ...financial, group: ['Income', 0, 3] }],
  ['9.7', '9.7.2', 'Institution-level budget and actual expenditure', budgetHeaders,
    { ...wide, rows: ['Infrastructure', 'Library', 'Laboratory equipment', 'Teaching and non-teaching salaries', 'Outreach', 'Research and development', 'Training, placement and industry links', 'SDGs', 'Entrepreneurship', 'Other', 'Total'].map(item => [item]) }],
  ['9.8', '9.8.1', 'Programme-level budget and expenditure summary', 'Budget demanded|Budget allocated|Actual expenditure|% spent|Student count|Expenditure per student',
    { ...financial, group: ['Programme budget', 0, 2], note: 'Explain the budgeting process and the rationale for the allocation.' }],
  ['9.8', '9.8.2', 'Programme-level budget and actual expenditure', budgetHeaders,
    { ...wide, rows: ['Laboratory equipment', 'Software', 'SDGs', 'Faculty development support', 'Research and development', 'Industrial training', 'Other', 'Total'].map(item => [item]) }],
].map(([section, number, title, headers, options = {}]) => ({
  section, number, title, headers: typeof headers === 'string' ? columns(headers) : headers, ...options,
}))

export function sarTableRecords({ campus, activities }, { department, year }) {
  const clubs = (campus.clubs || []).filter(club => !department || club.department === department)
  const clubById = new Map(clubs.map(club => [club.id, club]))
  const events = (activities || []).filter(activity => clubById.has(activity.clubId) &&
    (!department || activity.department === department) && (!year || activity.year === year) &&
    activity.completion?.status === 'Verified')
  return {
    clubs: [...new Set(events.map(event => event.clubId))].map((id, i) => [i + 1, clubById.get(id).name]),
    clubEvents: [...new Set(events.map(event => event.year))].sort().reverse().map(year => ({
      period: year,
      rows: events.filter(event => event.year === year).map((event, i) => [i + 1,
        clubById.get(event.clubId).name, event.title, event.level || '', event.date]),
    })),
  }
}
