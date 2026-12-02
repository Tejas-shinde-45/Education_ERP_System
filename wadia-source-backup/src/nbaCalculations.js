const apiFields = {
  meanGpa: 'Mean GPA (0–10)',
  meanPercentage: 'Mean percentage (0–100, if GPA is unavailable)',
  successful: 'Successful students',
  appeared: 'Students who appeared',
}
const fundingFields = { amount: 'Three-year amount (₹ lakh)' }
const fundingMarks = amount => [[20, 15], [16, 12], [12, 9], [8, 6], [4, 3], [1, 1]]
  .find(([threshold]) => amount > threshold)?.[1] ?? 0
const divide = (top, bottom) => bottom > 0 ? top / bottom : null
const scores = [
  ['4.1', 'Enrolment ratio', {
    admitted: 'Admitted', migratedOut: 'Migrated out', migratedIn: 'Migrated in',
    supernumerary: 'Supernumerary', intake: 'Sanctioned intake',
  }, row => divide(Math.max(0, row.admitted - row.migratedOut + row.migratedIn) + row.supernumerary, row.intake) * 100,
  [[90, 20], [80, 17], [70, 14], [60, 11], [50, 8], [40, 5]], '%', 'Adjusted enrolment divided by sanctioned intake.'],
  ...['4.3', '4.4', '4.5'].map(code => [code, 'Academic Performance Index', apiFields,
    row => (row.meanGpa || row.meanPercentage / 10) * row.successful / row.appeared, null, '', 'Mean GPA (or mean percentage divided by 10) × successful students ÷ appeared students.']),
  ['5.1', 'Student–faculty ratio', {
    students: 'Students', faculty: 'Regular and contract faculty', practice: 'Full-time professors of practice',
    firstYear: 'First-year-exclusive faculty',
  }, row => divide(row.students, row.faculty + row.practice - row.firstYear),
  null, ':1', 'Students divided by eligible faculty, including full-time professors of practice and excluding first-year-only faculty.'],
  ['5.2', 'Faculty Qualification Index', { students: 'Students', phd: 'PhD faculty', masters: 'ME/MTech faculty' },
    row => divide(2.5 * (10 * row.phd + 4 * row.masters), row.students / 20), null, '', '2.5 × (10 × PhD faculty + 4 × master’s faculty) ÷ required faculty.'],
  ['5.3', 'Faculty cadre ratio', { students: 'Students', professors: 'Professors', associates: 'Associate professors', assistants: 'Assistant professors' },
    row => {
      const required = row.students / 20
      if (!row.professors && !row.associates) return 0
      return Math.min(25, 12.5 * (row.professors / (required / 9) + .6 * row.associates / (required * 2 / 9) + .4 * row.assistants / (required * 6 / 9)))
    }, null, '', 'Weighted attainment of the required 1:2:6 cadre mix, capped at 25.'],
  ['5.5', 'Faculty retention', {
    required: 'Required faculty', tenure1: 'Under 1 year', tenure2: '1–2 years',
    tenure3: '2–3 years', tenure4: '3–4 years', tenure5: '4+ years',
  }, row => Math.min(10, 2.5 * (row.tenure2 + 2 * row.tenure3 + 3 * row.tenure4 + 4 * row.tenure5) / row.required),
  null, '', 'Weighted faculty tenure divided by required faculty, multiplied by 2.5 and capped at 10.'],
  ['6.1.2.2', 'FDP participation', { students: 'Department students', points: 'FDP participation points' },
    row => Math.min(5, row.points / (.5 * (row.students / 20))), null, '', 'FDP points divided by half the required faculty count, capped at 5 each year.'],
  ['6.2.4', 'Sponsored research funding', fundingFields, row => fundingMarks(row.amount), null, '', 'Marks from the three-year funding slab.'],
  ['6.2.5', 'Consultancy funding', fundingFields, row => fundingMarks(row.amount), null, '', 'Marks from the three-year funding slab.'],
  ['6.2.6', 'Seed grant funding', { received: 'Amount received (₹ lakh)', utilized: 'Amount utilized (₹ lakh)' },
    row => row.received > 6 ? 3 : row.received > 4 ? 2 : row.received > 2 ? 1 : 0, null, '', 'Received-amount marks only. Utilization is recorded for review because the source does not define its numeric slab.'],
  ['8.4', 'Academic performance comparison', { first: 'First-year API', second: 'Second-year API', third: 'Third-year API' },
    row => [row.first, row.second, row.third], null, '', 'Compare the three programme years across assessment periods. No score is assigned.'],
]

export const calculations = scores.map(([id, name, fields, score, slabs, unit, description]) => ({
  id, name, fields, score, slabs, unit, description,
  single: ['6.2.4', '6.2.5', '6.2.6'].includes(id),
  historical: ['4.3', '4.4', '4.5', '6.1.2.2', '8.4'].includes(id),
}))

export function calculate(config, figures) {
  const invalid = figures.some(row => (
    (config.id === '4.1' && !row.intake) ||
    (config.id === '5.1' && row.faculty + row.practice <= row.firstYear) ||
    (['5.2', '5.3', '6.1.2.2'].includes(config.id) && !row.students) ||
    (config.id === '5.5' && !row.required) ||
    (config.historical && config.id.startsWith('4.') && (!row.appeared || row.successful > row.appeared))
  ))
  if (invalid) throw new Error('Enter valid source counts and a denominator greater than zero for every year.')
  const values = figures.map(config.score)
  if (config.id === '8.4') return { values }
  const average = values.reduce((sum, value) => sum + value, 0) / values.length
  const marks = config.id === '5.1'
    ? average < 15 ? 30 : average < 17 ? 27 : average < 19 ? 24 : average < 21 ? 21 : average < 23 ? 18 : average <= 25 ? 15 : 0
    : config.slabs ? config.slabs.find(([floor]) => average >= floor)?.[1] ?? 0 : undefined
  return { values, average, marks }
}
