import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { catalog, loadAcademicData } from '../src/academicData.js'
import { upgradeEducation } from '../src/educationMigration.js'
import { seedCampusScale } from '../src/educationSeed.js'
import { activityRegister, approvalOptions, has, roster } from '../src/campusData.js'
import { buildCriterionReport, buildSarPackage, buildSarProgress, sarHeaders } from '../src/sarPackage.js'
import { createReportPdf } from '../src/academicExports.js'
import { createCriterionPdf } from '../src/criterionPdf.js'
import { sarTableRecords, sarTables } from '../src/sarTemplates.js'

const data = seedCampusScale(upgradeEducation(loadAcademicData()))
const year = '2025–26'
const department = 'Computer Science'

test('SAR progress counts each requirement once across evidence states and scope', () => {
  const entries = [
    { section: '1', code: '1.1' }, { section: '1', code: '1.2' },
    { section: '2', code: '2.1' }, { section: '2', code: '2.2' },
    { section: '2', code: '2.3' }, { section: '2', code: '2.4' },
  ]
  const evidence = [
    { criterion: '1:1.1', status: 'Verified' }, { criterion: '1:1.1', status: 'Submitted' },
    { criterion: '1:1.2', status: 'Draft' },
    { criterion: '2:2.1', status: 'Draft', link: 'https://example.test/evidence' },
    { criterion: '2:2.2', status: 'Rejected' },
    { criterion: '2:2.3', status: 'Verified', department: 'Other department' },
    { criterion: '2:2.4', status: 'Submitted', year: 'Other year' },
    { criterion: '3:3.1', status: 'Verified' },
  ].map(record => ({ year, department, ...record }))
  const { sections, summary } = buildSarProgress(entries, evidence, { year, department })
  assert.deepEqual(summary, { required: 6, recorded: 4, uploaded: 3, complete: 1, records: 5,
    uploads: 4, draftOnly: 1, missing: 2, awaitingEvidence: 3, remaining: 5 })
  assert.deepEqual(sections.map(section => [section.summary.uploaded, section.summary.complete]), [[1, 1], [2, 0]])
  assert.deepEqual(sections.flatMap(section => section.requirements.map(item => item.state)), [
    'Complete', 'Draft only', 'Draft with evidence', 'Needs revision', 'Missing evidence', 'Missing evidence',
  ])
  const full = buildSarProgress(catalog, data.evidence, { year, department })
  assert.equal(full.summary.required, buildSarPackage(catalog, data.evidence, { year, department }).summary.requirements)
  assert.equal(full.summary.complete, full.sections.reduce((total, section) => total + section.summary.complete, 0))
})

function assertWadiaLetterhead(pdf) {
  const raw = pdf.output()
  const pages = pdf.getNumberOfPages()
  assert.equal(raw.match(/\(Wadia College of Engineering, Pune\.\) Tj/g)?.length, pages)
  assert.equal(raw.match(/\(Modern Education Society.s\) Tj/g)?.length, pages)
  assert.equal(raw.match(/\(Accredited by NBA and NAAC with [^\n]+Affiliated to SPPU, Pune[^\n]+Approved by AICTE\) Tj/g)?.length, pages)
  assert.equal(raw.match(/\/I0 Do/g)?.length, pages)
}

test('fictional records cover the campus and retain valid links', () => {
  const { campus, operations } = data
  const clubs = new Map(campus.clubs.map(item => [item.id, item]))
  const accounts = new Set(campus.accounts.map(item => item.id))
  const activities = data.registers[activityRegister]
  const bills = new Set(operations.bills.map(item => item.id))
  assert.equal(campus.accounts.filter(item => item.role === 'Student').length, 125)
  assert.equal(campus.clubs.length, 15)
  assert.ok(campus.accounts.filter(item => has(item, 'HOD')).length >= 5)
  assert.ok(campus.attendance.length >= 960 && campus.assessments.length >= 240 && campus.semesterResults.length >= 480)
  assert.ok(data.evidence.length >= 900 && activities.length >= 300)
  assert.ok(operations.bills.length >= 120 && operations.applicants.length >= 120 && operations.refunds.length >= 20)
  assert.ok(campus.clubs.every(club => accounts.has(club.ownerId)))
  assert.ok(activities.filter(item => item.clubId).every(item => clubs.get(item.clubId)?.ownerId === item.ownerId))
  assert.ok(operations.payments.every(item => bills.has(item.invoiceId)))
  assert.strictEqual(seedCampusScale(data), data)
  const hod = campus.accounts.find(item => has(item, 'HOD') && item.department === department)
  const student = campus.accounts.find(item => item.id === campus.clubs[0].ownerId)
  const submission = activities.find(item => item.clubId === campus.clubs[0].id && item.status === 'Submitted')
  assert.equal(approvalOptions(submission, hod), 'HOD')
  assert.equal(approvalOptions(submission, student), '')
  assert.deepEqual(roster(campus, student).map(item => item.id), [student.id])
})

test('NBA scope, all sections and paginated PDF are printable', async () => {
  const scope = buildSarPackage(catalog, data.evidence, { year, department })
  const all = buildSarPackage(catalog, data.evidence, { year })
  assert.equal(scope.summary.requirements, 377)
  assert.equal(scope.summary.covered + scope.summary.missing, scope.summary.requirements)
  assert.ok(scope.summary.verified > 0 && scope.summary.missing > 0)
  assert.ok(all.summary.covered > scope.summary.covered)
  assert.ok(scope.rows.every(row => row[3] === year && row[4] === department))
  for (const name of ['Part A', 'Part B', 'Part C', 'Annexure I', 'Annexure II', 'Annexure III', ...Array.from({ length: 9 }, (_, i) => 'Criterion ' + (i + 1))]) {
    assert.ok(scope.rows.some(row => row[0] === name), name)
  }
  const pdf = await createReportPdf('NBA Tier-I SAR evidence package', sarHeaders, scope.rows, [year, department, scope.summary.covered + ' requirements with evidence'])
  assertWadiaLetterhead(pdf)
  const pages = pdf.getNumberOfPages()
  const raw = pdf.output()
  assert.ok(pages >= 10)
  assert.match(raw, /^%PDF/)
  assert.ok(raw.includes('(Page ' + pages + ' of ' + pages + ')'))
  assert.equal(raw.match(/\(Requirement\) Tj/g)?.length, pages)
  if (process.env.EDUCATION_QA_OUTPUT) {
    mkdirSync(process.env.EDUCATION_QA_OUTPUT, { recursive: true })
    writeFileSync(join(process.env.EDUCATION_QA_OUTPUT, 'nba-tier-i-sar-sample.pdf'), Buffer.from(pdf.output('arraybuffer')))
  }
})

test('criterion template includes every sub-criterion, nested requirement, and missing row', async () => {
  for (let number = 1; number <= 9; number++) {
    const criterion = String(number)
    const full = buildCriterionReport(catalog, [], { criterion, year, department })
    const expected = catalog.filter(item => item.section === criterion).map(item => item.code).sort()
    assert.deepEqual(full.groups.flatMap(group => group.rows.map(row => row[1])).sort(), expected)
    assert.ok(full.groups.every(group => group.summary.covered === 0 && group.summary.missing === group.rows.length))
  }
  const input = { criterion: '6', year, department }
  const report = buildCriterionReport(catalog, data.evidence, input)
  const blank = buildCriterionReport(catalog, [], { ...input, subcriterion: '6.2' })
  assert.deepEqual(report.groups.map(group => group.code), ['6', '6.1', '6.2'])
  assert.ok(blank.groups[0].entries.some(entry => entry.code === '6.2-R10'))
  assert.ok(blank.groups[0].entries.some(entry => entry.code === '6.2.6'))
  assert.equal(blank.groups.length, 1)
  const [wholePdf, singlePdf] = await Promise.all([createCriterionPdf(report), createCriterionPdf(blank)])
  assertWadiaLetterhead(wholePdf)
  assertWadiaLetterhead(singlePdf)
  assert.match(wholePdf.output(), /Self-Assessment Report/)
  assert.match(wholePdf.output(), /Professional Development Activities/)
  assert.match(wholePdf.output(), /Table No\. 6\.1\.2\.2\.1/)
  assert.match(singlePdf.output(), /Evidence coverage by requirement/)
  assert.match(singlePdf.output(), /Blank cells are reserved for source data/)
  assert.match(singlePdf.output(), /Table No\. 6\.2\.6\.1/)
  assert.match(singlePdf.output(), /CAYm3/)
  assert.match(singlePdf.output(), /Evidence missing/)
  assert.match(singlePdf.output(), /6\.2-R10/)
  assert.doesNotMatch(singlePdf.output(), /Professional Development Activities/)
  assert.ok(wholePdf.getNumberOfPages() > singlePdf.getNumberOfPages())
  if (process.env.EDUCATION_QA_OUTPUT) {
    mkdirSync(process.env.EDUCATION_QA_OUTPUT, { recursive: true })
    writeFileSync(join(process.env.EDUCATION_QA_OUTPUT, 'nba-criterion-6-sample.pdf'), Buffer.from(wholePdf.output('arraybuffer')))
    writeFileSync(join(process.env.EDUCATION_QA_OUTPUT, 'nba-sub-criterion-6.2-template.pdf'), Buffer.from(singlePdf.output('arraybuffer')))
  }
})

test('reference schedules remain printable across criteria and show only scoped ERP records', async () => {
  const numbers = new Set()
  for (const schedule of sarTables) {
    assert.ok(catalog.some(item => item.code === schedule.section), schedule.section)
    assert.ok(!numbers.has(schedule.number), schedule.number)
    numbers.add(schedule.number)
  }
  const records = { campus: data.campus, activities: data.registers[activityRegister] }
  const source = sarTableRecords(records, { year, department })
  assert.ok(source.clubs.length > 0)
  assert.deepEqual(source.clubEvents.map(group => group.period), [year])
  assert.deepEqual(sarTableRecords(records, { year: 'Unknown', department }), { clubs: [], clubEvents: [] })
  for (const criterion of ['1', '2', '3', '4', '5', '6', '7', '8', '9']) {
    const report = buildCriterionReport(catalog, [], { criterion, year, department })
    const pdf = await createCriterionPdf(report, source)
    const raw = pdf.output()
    for (const schedule of sarTables.filter(table => table.section.split('.')[0] === criterion)) {
      assert.ok(raw.includes('Table No. ' + schedule.number + ' |'), schedule.number)
    }
    if (criterion === '4') {
      assert.ok(raw.includes(source.clubs[0][1]))
      assert.match(raw, /ERP academic year 2025.26/)
    }
    if (process.env.EDUCATION_QA_OUTPUT && ['1', '4', '5', '9'].includes(criterion)) {
      writeFileSync(join(process.env.EDUCATION_QA_OUTPUT, 'nba-criterion-' + criterion + '-sample.pdf'), Buffer.from(pdf.output('arraybuffer')))
    }
  }
})
