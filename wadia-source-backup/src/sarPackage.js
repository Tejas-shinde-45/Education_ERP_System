const labels = { PART_A: 'Part A', PART_B: 'Part B', PART_C: 'Part C',
  ANNEXURE_I: 'Annexure I', ANNEXURE_II: 'Annexure II', ANNEXURE_III: 'Annexure III' }
export const sectionLabel = section => labels[section] || 'Criterion ' + section
export const sarHeaders = ['Section', 'Code', 'Requirement', 'Year', 'Department', 'Evidence', 'Status', 'Link', 'Notes']

export function buildSarPackage(catalog, evidence, { year = '', department = '' } = {}) {
  const grouped = new Map()
  for (const record of evidence) {
    if ((year && record.year !== year) || (department && record.department !== department)) continue
    if (!grouped.has(record.criterion)) grouped.set(record.criterion, [])
    grouped.get(record.criterion).push(record)
  }
  const summary = { requirements: catalog.length, covered: 0, verified: 0, missing: 0 }
  const sections = new Map()
  for (const entry of catalog) {
    if (!sections.has(entry.section)) sections.set(entry.section, [])
    sections.get(entry.section).push(entry)
  }
  const rows = [...sections.values()].flat().flatMap(entry => {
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
