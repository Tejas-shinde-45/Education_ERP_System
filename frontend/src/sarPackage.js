const labels = { PART_A: 'Part A', PART_B: 'Part B', PART_C: 'Part C',
  ANNEXURE_I: 'Annexure I', ANNEXURE_II: 'Annexure II', ANNEXURE_III: 'Annexure III' }
export const sectionLabel = section => labels[section] || 'Criterion ' + section
export const sarHeaders = ['Section', 'Code', 'Requirement', 'Year', 'Department', 'Evidence', 'Status', 'Link', 'Notes']

function evidenceByRequirement(evidence, { year = '', department = '' }) {
  const grouped = new Map()
  for (const record of evidence) {
    if ((year && record.year !== year) || (department && record.department !== department)) continue
    if (!grouped.has(record.criterion)) grouped.set(record.criterion, [])
    grouped.get(record.criterion).push(record)
  }
  return grouped
}

function sectionEntries(catalog) {
  const sections = new Map()
  for (const entry of catalog) {
    if (!sections.has(entry.section)) sections.set(entry.section, [])
    sections.get(entry.section).push(entry)
  }
  return sections
}

export function buildSarPackage(catalog, evidence, scope = {}) {
  const { year = '', department = '' } = scope
  const grouped = evidenceByRequirement(evidence, scope)
  const summary = { requirements: catalog.length, covered: 0, verified: 0, missing: 0 }
  const rows = [...sectionEntries(catalog).values()].flat().flatMap(entry => {
    const records = grouped.get(entry.section + ':' + entry.code) || []
    const reference = [sectionLabel(entry.section), entry.code, entry.title]
    if (!records.length) {
      summary.missing += 1
      return [[...reference, year, department, '', 'Evidence missing', '', '']]
    }
    summary.covered += 1
    if (records.some(item => item.status === 'Verified')) summary.verified += 1
    return records.map(record => [...reference, record.year, record.department, record.title, record.status, record.link || '', record.notes || ''])
  })
  return { rows, summary }
}

const submitted = new Set(['Submitted', 'In review', 'Verified', 'Rejected'])
const hasEvidence = record => submitted.has(record.status) ||
  /^https?:\/\//i.test(record.link || '') || Boolean(record.attachments?.length)

export function summarizeSarProgress(requirements) {
  const summary = { required: requirements.length, recorded: 0, uploaded: 0, complete: 0,
    records: 0, uploads: 0, draftOnly: 0, missing: 0 }
  for (const item of requirements) {
    summary.records += item.records.length
    summary.uploads += item.uploads.length
    if (item.records.length) summary.recorded++
    if (item.uploads.length) summary.uploaded++
    if (item.complete) summary.complete++
    if (!item.records.length) summary.missing++
    else if (!item.uploads.length) summary.draftOnly++
  }
  return { ...summary, awaitingEvidence: summary.required - summary.uploaded, remaining: summary.required - summary.complete }
}

export function buildSarProgress(catalog, evidence, scope = {}) {
  const grouped = evidenceByRequirement(evidence, scope)
  const sections = [...sectionEntries(catalog)].map(([section, entries]) => {
    const requirements = entries.map(entry => {
      const key = entry.section + ':' + entry.code
      const records = grouped.get(key) || []
      const uploads = records.filter(hasEvidence)
      const complete = records.some(record => record.status === 'Verified')
      let state = 'Missing evidence'
      if (complete) state = 'Complete'
      else if (uploads.some(record => record.status === 'In review')) state = 'In review'
      else if (uploads.some(record => record.status === 'Submitted')) state = 'Submitted'
      else if (uploads.some(record => record.status === 'Draft')) state = 'Draft with evidence'
      else if (uploads.length) state = 'Needs revision'
      else if (records.length) state = 'Draft only'
      return { entry, key, records, uploads, complete, state }
    })
    return { section, requirements, summary: summarizeSarProgress(requirements) }
  })
  return { sections, summary: summarizeSarProgress(sections.flatMap(section => section.requirements)) }
}

export const subcriterionCode = code => code.split('-')[0].split('.').slice(0, 2).join('.')

export function criterionSections(catalog, criterion) {
  const sorted = catalog.filter(item => item.section === criterion)
    .sort((left, right) => left.code.localeCompare(right.code, 'en', { numeric: true }))
  const groups = new Map()
  for (const item of sorted) {
    const code = subcriterionCode(item.code)
    if (!groups.has(code)) groups.set(code, [])
    groups.get(code).push(item)
  }
  return [...groups].map(([code, entries]) => {
    const heading = entries.find(item => item.code === code)
    return { code, entries, title: code === criterion ? 'Criterion-wide requirements' : heading?.title || 'Sub-criterion requirements',
      description: heading?.description || '' }
  })
}

export function buildCriterionReport(catalog, evidence, { criterion, subcriterion, year = '', department = '' }) {
  const heading = catalog.find(item => item.section === criterion && item.code === criterion)
  if (!heading) throw new Error('Choose an NBA criterion to export.')
  const scope = { year, department }
  const groups = criterionSections(catalog, criterion)
    .filter(group => !subcriterion || group.code === subcriterion)
    .map(group => ({ ...group, ...buildSarPackage(group.entries, evidence, scope) }))
  if (!groups.length) throw new Error('Choose a sub-criterion within this criterion.')
  return { criterion, title: heading.title, subcriterion, scope, groups }
}
