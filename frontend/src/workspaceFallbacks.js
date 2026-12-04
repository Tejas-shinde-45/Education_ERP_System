import { baseIdentity } from './sisFields.js'

export function standaloneProfile(data, studentId) {
  const student = data?.campus?.accounts?.find(
    (item) => item.id === studentId && item.role === 'Student',
  )
  const saved = data?.campus?.profiles?.[studentId] || data?.profiles?.[studentId] || {}
  const identity = {
    ...(student ? baseIdentity(student) : {}),
    ...(saved.identity || {}),
  }
  return {
    identity,
    family: saved.family || {},
    health: saved.health || {},
    career: saved.career || {},
    achievements: Array.isArray(saved.achievements) ? saved.achievements : [],
    resumes: Array.isArray(saved.resumes) ? saved.resumes : [],
    mentors: Array.isArray(saved.mentors) ? saved.mentors : [],
    events: Array.isArray(saved.events) ? saved.events : [],
  }
}

export function standaloneSubjects(data) {
  const accounts = data?.campus?.accounts || []
  const subjects = (data?.campus?.courses || []).map((course) => {
    const divider = course.title?.split(' · ') || []
    const instructor = accounts.find((account) => account.id === course.facultyId)?.name
    return {
      id: course.id,
      code: course.id,
      name: divider.slice(1).join(' · ') || course.title || course.id,
      title: course.title || course.id,
      department: course.department || '',
      course_type: course.courseType || null,
      semester: course.semester ?? null,
      faculty: instructor ? [instructor] : [],
      divisions: Array.isArray(course.divisions) ? course.divisions : [],
      lecture_hours: course.lectureHours ?? null,
      tutorial_hours: course.tutorialHours ?? null,
      practical_hours: course.practicalHours ?? null,
      credits: course.credits ?? null,
      materialCount: 0,
    }
  })
  return { subjects, academicYear: '', semesterLabel: '' }
}

export function normalizeAuditRecords(records, accounts = []) {
  if (!Array.isArray(records)) return []
  return records.filter((record) => record && typeof record === 'object').map((record, index) => {
    const actorId = record.actor_id || record.actorId || ''
    const actor = accounts.find((account) => account.id === actorId)
    const before = record.before ?? null
    const after = record.after ?? null
    const from = before?.status
    const to = after?.status
    return {
      audit_id: record.audit_id || record.id || `audit-${index}`,
      timestamp: record.timestamp || record.occurred_at || record.date || '',
      action_type: record.action_type || String(record.action || 'UPDATED').toUpperCase().replaceAll(' ', '_'),
      entity_type: record.entity_type || record.area || 'Workspace',
      entity_id: record.entity_id || record.target || '',
      entity_title: record.entity_title || record.target || record.entity_id || 'Workspace update',
      actor_id: actorId,
      actor_name: record.actor_name || record.actor || actor?.name || 'Unknown account',
      actor_role: record.actor_role || actor?.role || '',
      target_user_or_club: record.target_user_or_club || record.target || '',
      department: record.department || actor?.department || '',
      club: record.club || '',
      status_transition: record.status_transition || (from || to ? `${from || '—'} → ${to || '—'}` : ''),
      remarks_or_reason: record.remarks_or_reason || record.reason || '',
      diff_snapshot: record.diff_snapshot || { before, after },
    }
  })
}
