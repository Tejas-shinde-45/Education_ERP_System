import { departments, terms, timetableConflicts, weekdays } from './studentOperations.js'

export const timetableThemes = {
  classic: {
    navy: '#10243f', ink: '#192b43', accent: '#176fc1', selection: '#dbeafb',
    border: '#b0c9de', wash: '#edf5fc', alternate: '#f5f8fc',
  },
  'wadia-blue': {
    navy: '#0c4777', ink: '#0a2b48', accent: '#4eb2fd', selection: '#fecc00',
    border: '#9bc9ee', wash: '#e5f4ff', alternate: '#fff8de',
  },
  'wadia-dark': {
    navy: '#27282c', ink: '#25262a', accent: '#a77e00', selection: '#fecc00',
    border: '#a8a8ad', wash: '#f0f0f2', alternate: '#fff7d7',
  },
}
export const dayNames = [...weekdays, 'Sunday']
const minutes = time => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
const clock = value => [Math.floor(value / 60), value % 60].map(part => String(part).padStart(2, '0')).join(':')

export const durationOf = ({ start, end }) => minutes(end) - minutes(start)
export function endAfter(start, duration) {
  if (!start || !Number.isInteger(duration) || duration < 1) return ''
  const end = minutes(start) + duration
  return end < 24 * 60 ? clock(end) : ''
}

export function displayPeriods(periods, schedule) {
  const boundaries = [...new Set(schedule.flatMap(item => [item.start, item.end]))].sort()
  return periods.flatMap(period => {
    if (period.label) return [period]
    const times = [period.start, ...boundaries.filter(time => time > period.start && time < period.end), period.end]
    return times.slice(0, -1).map((start, index) => ({ start, end: times[index + 1] }))
  })
}

export function makePeriods(start, end, duration, breaks) {
  if (!start || !end || end <= start || !Number.isInteger(duration) || duration < 15 || duration > 240) {
    throw new Error('Set a valid teaching day and a lecture duration between 15 and 240 minutes.')
  }
  let cursor = minutes(start)
  const periods = []
  for (const pause of [...breaks].sort((a, b) => a.start.localeCompare(b.start)).concat({ start: end })) {
    if (pause.start < clock(cursor) || pause.start > end || (pause.end && (pause.end <= pause.start || pause.end > end))) {
      throw new Error('Breaks must be inside the teaching day and cannot overlap.')
    }
    while (cursor < minutes(pause.start)) {
      const next = Math.min(cursor + duration, minutes(pause.start))
      periods.push({ start: clock(cursor), end: clock(next) })
      cursor = next
    }
    if (pause.end) {
      periods.push(pause)
      cursor = minutes(pause.end)
    }
  }
  if (!periods.some(period => !period.label)) throw new Error('Leave time for at least one lecture.')
  return periods
}

export function getTimetableData(data, faculty) {
  if (data.timetables) return { boards: data.timetables, schedule: data.schedule }
  const imported = new Map()
  const schedule = data.schedule.map(row => {
    const boardId = 'existing:' + row.department + ':' + row.term
    if (!imported.has(boardId)) imported.set(boardId, [])
    imported.get(boardId).push(row)
    return { ...row, boardId }
  })
  const boards = [...imported].map(([id, rows]) => {
    const { department, term } = rows[0]
    const times = [...new Set(rows.flatMap(row => [row.start, row.end]))].sort()
    return {
      id, name: department + ' · Existing classes', department, term,
      divisions: [...new Set(rows.map(row => row.cohort))],
      days: dayNames.filter(day => rows.some(row => row.day === day)),
      periods: times.slice(0, -1).map((start, i) => ({ start, end: times[i + 1] })),
      subjects: [],
    }
  })
  const names = [...new Set([...faculty, ...data.schedule.map(row => row.instructor)])].filter(Boolean)
  for (const [index, year] of ['TE', 'BE'].entries()) {
    const board = {
      id: 'sample-' + year, name: year + ' · Sample timetable', department: departments[0], term: terms.at(-1),
      divisions: ['I', 'II', 'III', 'IV'].map(div => year + '-' + div), days: weekdays.slice(0, 5),
      periods: makePeriods('08:00', '16:15', 60, [
        { start: '10:00', end: '10:15', label: 'Short break' },
        { start: '12:15', end: '13:15', label: 'Lunch break' },
      ]),
      subjects: (index ? ['Cloud Computing', 'Data Warehousing', 'Project Lab', 'Software Engineering'] :
        ['Artificial Intelligence', 'Computer Networks', 'Theory of Computation', 'Cyber Security'])
        .slice(0, names.length).map((course, i) => ({ id: year + '-subject-' + i, course, instructor: names[i], room: String(301 + i) })),
    }
    boards.push(board)
    board.days.forEach((day, dayIndex) => {
      board.divisions.forEach((cohort, divisionIndex) => {
        if (!board.subjects.length) return
        const subject = board.subjects[(divisionIndex + dayIndex) % board.subjects.length]
        const period = board.periods.filter(slot => !slot.label)[(divisionIndex + index * 4) % 7]
        if (!period) return
        const lesson = { ...subject, id: board.id + '-' + dayIndex + '-' + divisionIndex, boardId: board.id,
          day, cohort, start: period.start, end: period.end, department: board.department, term: board.term }
        if (!timetableConflicts(lesson, schedule).length) schedule.push(lesson)
      })
    })
  }
  return { boards, schedule }
}

export function divisionPeriods(periods, schedule, day, cohort) {
  const entries = schedule.filter(row => row.day === day && (row.cohorts || [row.cohort]).includes(cohort))
  return periods.flatMap((period, index) => {
    if (period.label) return [{ period, span: 1 }]
    const item = entries.find(row => row.start <= period.start && row.end > period.start)
    if (item && item.start < period.start && index > 0) return []
    const span = item ? periods.slice(index).filter(slot => slot.start < item.end).length : 1
    return [{ item, period, span }]
  })
}

export function lessonsForDivision(schedule, cohort) {
  return schedule.filter(row => (row.cohorts || [row.cohort]).includes(cohort))
}

export function divisionWeek(board, schedule, cohort) {
  const lessons = lessonsForDivision(schedule, cohort)
  const periods = displayPeriods(board.periods, lessons)
  const slotsByDay = new Map(board.days.map(day => [
    day, new Map(divisionPeriods(periods, lessons, day, cohort).map(slot => [slot.period.start, slot])),
  ]))
  return periods.map(period => ({
    period,
    slots: board.days.map(day => slotsByDay.get(day).get(period.start)),
  }))
}

const classYears = ['FE', 'SE', 'TE', 'BE']
const divisionNumbers = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII']
const classLabel = value => String(value || '').trim().toUpperCase()

function cohortKey(value) {
  const label = classLabel(value)
  const match = label.match(/^(FE|SE|TE|BE|YEAR\s*[1-4])[\s.\-·–—]*([A-H]|[1-8]|I{1,3}|IV|V|VI{1,3})$/)
  if (!match) return ''
  const [, year, division] = match
  const classYear = year.startsWith('YEAR') ? classYears[Number(year.at(-1)) - 1] : year
  const letter = /^[A-H]$/.test(division) ? division.charCodeAt(0) - 64 : 0
  return classYear + ':' + (Number(division) || letter || divisionNumbers.indexOf(division) + 1)
}

export function studentTimetableDivision(board, account = {}) {
  if (!board || board.department !== account.department) return ''
  const cohort = classLabel(account.cohort)
  const exact = cohort && board.divisions.find(division => classLabel(division) === cohort)
  if (exact) return exact
  const match = cohortKey(cohort) || cohortKey(classLabel(account.year) + ' ' + classLabel(account.division))
  if (!match) return ''
  const aliases = board.divisions.filter(division => cohortKey(division) === match)
  return aliases.length === 1 ? aliases[0] : ''
}
