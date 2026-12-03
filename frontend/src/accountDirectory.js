const yearAliases = {
  fe: 'Year 1', 'first year': 'Year 1',
  se: 'Year 2', 'second year': 'Year 2',
  te: 'Year 3', 'third year': 'Year 3',
  be: 'Year 4', 'fourth year': 'Year 4',
}

export const cleanAccountValue = value => String(value ?? '').trim().replace(/\s+/g, ' ')
const normalized = value => cleanAccountValue(value).toLowerCase()

export const defaultDegree = 'Electronics and Telecommunication Engineering'

export const degreeOptions = [
  'Computer Science Engineering',
  defaultDegree,
  'Robotics and Automation',
  'Mechanical Engineering',
]

const degreePatterns = [
  /\b(?:computer science(?: and)? engineering|computer science|cse)\b/,
  /\b(?:electronics(?: and)? telecommunications?(?: engineering)?|entc|extc)\b/,
  /\b(?:robotics(?: and)? automation(?: engineering)?)\b/,
  /\bmechanical(?: engineering)?\b/,
]

function degreeFrom(value) {
  const words = normalized(value).replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ')
  return degreeOptions[degreePatterns.findIndex(pattern => pattern.test(words))]
}

export function accountDegree(person) {
  return (person.role === 'Student' ? degreeFrom(person.program) : undefined) || degreeFrom(person.department)
}

export function studentClass(person) {
  const [cohortYear, cohortClass] = cleanAccountValue(person.cohort).split(/\s*·\s*/)
  const semester = Number(person.semester)
  const hasCohortYear = Boolean(cohortClass || /^year\s+\d+/i.test(cohortYear) || yearAliases[normalized(cohortYear)])
  const year = cleanAccountValue(person.year) || (hasCohortYear ? cohortYear : '') ||
    (Number.isInteger(semester) && semester > 0 ? 'Year ' + Math.ceil(semester / 2) : '')
  return {
    year: yearAliases[normalized(year)] || year,
    division: cleanAccountValue(person.division) || cohortClass || (hasCohortYear ? '' : cohortYear),
  }
}

const recognisedRanks = [
  [/^(?:assistant|asst\.?)\s*prof(?:essor)?\b/i, 'Assistant Professor'],
  [/^(?:associate|assoc\.?)\s*prof(?:essor)?\b/i, 'Associate Professor'],
  [/^prof(?:essor)?\b/i, 'Professor'],
  [/^(?:senior\s+)?lecturer\b|^head of department\b/i, null],
]

function rankFor(value) {
  const match = recognisedRanks.find(([pattern]) => pattern.test(value))
  return match?.[1] || (match ? value : '')
}

export function facultyRank(person) {
  const cadre = cleanAccountValue(person.cadre)
  const designation = cleanAccountValue(person.designation)
  return rankFor(cadre) || rankFor(designation) || designation || cadre
}

export const emptyAccountFilters = { query: '', department: '', year: '', division: '', program: '', batch: '', rank: '', status: '' }

export const studentFilters = [
  ['year', 'Academic year', person => studentClass(person).year],
  ['division', 'Class / division', person => studentClass(person).division],
  ['program', 'Programme', person => person.program],
  ['batch', 'Batch', person => person.batch],
]

export const facultyFilters = [
  ['rank', 'Faculty rank / designation', facultyRank],
]

export const accountStatus = person => person.active === false ? 'Inactive' : 'Active'

export function rosterFilterFields(role) {
  return [
    ['department', 'Department', person => person.department],
    ...(role === 'Student' ? studentFilters : role === 'Faculty' ? facultyFilters : []),
    ['status', 'Status', accountStatus],
  ]
}

export function filterRoster(accounts, filters, role = '') {
  const search = normalized(filters.query).split(' ').filter(Boolean)
  const fields = rosterFilterFields(role)
  return accounts.filter(person => {
    if ((role && person.role !== role) ||
      !fields.every(([key, , value]) => !filters[key] || normalized(value(person)) === normalized(filters[key]))) return false
    const { year, division } = person.role === 'Student' ? studentClass(person) : {}
    const searchable = [person.name, person.id, person.prn, person.rollNumber, person.department, person.program,
      person.cohort, person.batch, year, division, person.cadre, person.designation, facultyRank(person)]
      .map(normalized).join(' ')
    return search.every(term => searchable.includes(term))
  })
}

export function filterChoices(accounts, value) {
  const choices = new Map()
  for (const person of accounts) {
    const label = cleanAccountValue(value(person))
    if (label && !choices.has(normalized(label))) choices.set(normalized(label), label)
  }
  return [...choices.values()].sort((first, second) => first.localeCompare(second, undefined, { numeric: true }))
}
