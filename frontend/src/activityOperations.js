import { timetableConflicts } from './studentOperations.js'

export const activityTypes = ['Seminar', 'Workshop', 'Guest lecture', 'Conference', 'Industrial visit', 'Faculty development', 'Club event', 'Other']
export const approvalState = item => ({ 'Admin approved': 'Approved', Completed: 'Approved', Cancelled: 'Approved', Postponed: 'Approved' }[item.status] || item.status)
export const activitySchedule = item => item.scheduleState || (['Cancelled', 'Postponed'].includes(item.status) ? item.status : 'Scheduled')
export function deliveryState(item, now = new Date()) {
  if (activitySchedule(item) !== 'Scheduled') return activitySchedule(item)
  if (approvalState(item) !== 'Approved') return 'Pre-approval'
  if (item.status === 'Completed' || item.completion?.status === 'Verified') return 'Delivered'
  if (item.completion || item.date && item.end && new Date(item.date + 'T' + item.end + ':00+05:30') <= now) return 'Awaiting completion report'
  return item.date && item.start && new Date(item.date + 'T' + item.start + ':00+05:30') <= now ? 'In progress' : 'Scheduled'
}

const weekday = day => new Date(day + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' })
export function activityConflicts(candidate, activities, timetable) {
  if (!candidate.date || !candidate.start || !candidate.end || candidate.end <= candidate.start) return []
  const day = weekday(candidate.date)
  const entries = [
    ...timetable.map(item => ({ ...item, source: 'Timetable' })),
    ...activities.filter(item => item.id !== candidate.id && item.date === candidate.date &&
      activitySchedule(item) === 'Scheduled' && ['Submitted', 'HOD approved', 'IQAC approved', 'Approved'].includes(approvalState(item)))
      .map(item => ({ ...item, day, term: candidate.term, course: item.title, instructor: item.coordinator, room: item.venue, source: 'Activity' })),
  ]
  const conflicts = new Map()
  for (const cohort of candidate.cohorts?.length ? candidate.cohorts : ['']) {
    const expanded = entries.flatMap(item => (item.cohorts?.length ? item.cohorts : [item.cohort || '']).map(group => ({ ...item, cohort: group })))
    const slot = { id: candidate.id, term: candidate.term, day, start: candidate.start, end: candidate.end, instructor: candidate.coordinator, room: candidate.venue, department: candidate.department, cohort }
    for (const conflict of timetableConflicts(slot, expanded)) {
      const prior = conflicts.get(conflict.item.id)
      conflicts.set(conflict.item.id, { item: conflict.item, reasons: [...new Set([...(prior?.reasons || []), ...conflict.reasons])] })
    }
  }
  return [...conflicts.values()]
}

export function timetableActivityConflicts(slot, activities) {
  const candidates = activities.filter(item => item.date && item.term === slot.term && weekday(item.date) === slot.day &&
    activitySchedule(item) === 'Scheduled' && ['Submitted', 'HOD approved', 'IQAC approved', 'Approved'].includes(approvalState(item)) &&
    deliveryState(item) !== 'Delivered')
  return candidates.flatMap(item => activityConflicts(item, [], [slot]).map(conflict => ({
    ...conflict, item: { ...item, course: item.title },
  })))
}

export function proposalFields(fields, cohorts, mappings, account, existing) {
  const title = fields.title.trim(), notes = fields.notes.trim(), venue = fields.venue.trim()
  const expected = Number(fields.expected), budget = Number(fields.budget)
  const termYear = Number(fields.term?.split(' ').at(-1))
  if (!title || !notes || !venue || !fields.coordinator || !fields.date || !fields.start || !fields.end ||
    fields.end <= fields.start || !Number.isInteger(termYear) || !cohorts.length || !Number.isInteger(expected) || expected < 1 || !Number.isFinite(budget) || budget < 0) {
    throw new Error('Enter the proposal details, at least one target cohort, positive headcount, and a valid time range.')
  }
  const startYear = fields.term.startsWith('Spring') ? termYear - 1 : termYear
  const year = String(startYear) + '–' + String(startYear + 1).slice(-2)
  const edited = { ...existing, ...fields, year, title, notes, venue, expected, budget, cohorts, mappings, scheduleState: 'Scheduled' }
  const reset = existing && (existing.scheduleState === 'Postponed' || ['date', 'start', 'end', 'venue', 'term', 'budget', 'department', 'coordinatorId'].some(key => edited[key] !== existing[key]) ||
    JSON.stringify(edited.cohorts) !== JSON.stringify(existing.cohorts))
  return { ...edited, id: existing?.id || crypto.randomUUID(), owner: existing?.owner || account.name, ownerId: existing?.ownerId || account.id,
    status: reset ? 'Draft' : existing?.status || 'Draft', reviews: existing?.reviews || [] }
}
