import { seedCampus } from './campusData.js'
import { upgradeEducation } from './educationMigration.js'
import { seedCampusScale } from './educationSeed.js'
import { createSampleAcademicData } from './academicData.js'
import { frontendPreview } from './previewConfig.js'
import { baseIdentity } from './sisFields.js'
import { noticeExpiryTime, validNoticeExpiry } from './noticeExpiry.js'
import { normalizeAuditRecords, standaloneProfile, standaloneSubjects } from './workspaceFallbacks.js'

const api = '/api/workspace/'
const storageKey = 'wadia-standalone-erp-v1'
const accountKey = 'wadia-standalone-account-v1'
let csrf = ''
let standalone = frontendPreview
let standaloneData = null
let standaloneRevision = 1
const previewFiles = new Map()

function loadStandaloneData() {
  if (standaloneData) return standaloneData
  try {
    const saved = window.localStorage.getItem(storageKey)
    if (saved) {
      const parsed = JSON.parse(saved)
      if (parsed?.campus && parsed?.operations && parsed?.registers && Array.isArray(parsed?.evidence)) {
        standaloneData = seedCampusScale(upgradeEducation(parsed))
        addPreviewRecords(standaloneData)
        return standaloneData
      }
    }
  } catch { /* ignore storage errors */ }
  const base = { ...createSampleAcademicData(), campus: seedCampus() }
  standaloneData = seedCampusScale(upgradeEducation(base))
  addPreviewRecords(standaloneData)
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(standaloneData))
  } catch { /* ignore storage errors */ }
  return standaloneData
}

function saveStandaloneData(next) {
  addPreviewRecords(next)
  standaloneData = next
  standaloneRevision += 1
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(next))
  } catch { /* ignore storage errors */ }
}

function addPreviewRecords(data) {
  data.campus.profiles ||= { ...(data.profiles || {}) }
  data.campus.notices ||= [
    { id: 'preview-notice-1', title: 'Semester examination schedule', body: 'The draft examination timetable is ready for review.', category: 'Exam', priority: 'Pinned', by: 'Registrar Office', role: 'Super Admin', created: '2026-11-24T09:00:00Z', read: false, pdf: null },
    { id: 'preview-notice-2', title: 'Library hours during study week', body: 'The central library will remain open until 9:00 PM this week.', category: 'General', priority: 'Normal', by: 'Student Services', role: 'Faculty', created: '2026-11-20T11:30:00Z', read: true, pdf: null },
    { id: 'preview-notice-3', title: 'NBA evidence review meeting', body: 'Department coordinators can review the evidence register before the meeting.', category: 'NBA/Survey', priority: 'Urgent', by: 'IQAC Office', role: 'Super Admin', created: '2026-11-18T08:30:00Z', read: false, pdf: null },
  ]
  data.campus.notifications ||= data.campus.accounts.filter(item => item.role === 'Student').slice(0, 6).map((student, index) => ({
    id: 'preview-notification-' + student.id, student_id: student.id, section: index % 2 ? 'health' : 'family',
    created: '2026-11-' + String(18 + index).padStart(2, '0') + 'T10:00:00Z', contact: student.guardian || 'Demo emergency contact',
  }))
  data.campus.profiles ||= {}
  data.campus.materials ||= []
  data.campus.clubAttendance ||= {}
  data.campus.clubAllocations ||= {}
  data.campus.audit ||= []
}

function previewToday(offset = 0) {
  const date = new Date()
  date.setDate(date.getDate() + offset)
  return date.toISOString().slice(0, 10)
}

function previewClubEvent(data, record, index) {
  const club = data.campus.clubs.find(item => item.id === record.clubId) || {}
  const statuses = { Draft: 'DRAFT', Submitted: 'PENDING_APPROVAL', 'HOD approved': 'PENDING_APPROVAL', 'IQAC approved': 'PENDING_APPROVAL', Approved: 'APPROVED_PUBLISHED', 'Admin approved': 'APPROVED_PUBLISHED', Completed: 'COMPLETED', Rejected: 'REJECTED' }
  const eventDate = record.status === 'Completed' ? record.date : previewToday(index % 24 + 1)
  return {
    id: record.id, club_id: record.clubId, club_name: club.name || record.clubName || 'Campus Activities Club',
    short_code: club.id || 'CAMPUS', title: record.title, status: statuses[record.status] || 'DRAFT',
    event_date: eventDate, start_time: record.start || '14:00', end_time: record.end || '16:00',
    venue_name: record.venue || 'Main Campus', room_number: record.venue || 'Activities Room',
    expected_participants: record.expected || 24, short_description: record.notes || 'Fictional event record for the frontend preview.',
    full_description: record.objectives || 'Sample activity supporting student learning and campus engagement.',
    contact: [], reviewer_remarks: '', thumbnail_url: '', updated_at: record.date || previewToday(),
    can_make: true, can_check: true, can_review: !['APPROVED_PUBLISHED', 'COMPLETED', 'REJECTED'].includes(statuses[record.status]),
    can_register: true, can_edit: true, can_attendance: true, can_complete: true, can_delete: true,
    registered: false, registrations: 0, capacity: record.expected || 24,
  }
}

function previewProfile(data, studentId) {
  const student = data.campus.accounts.find(item => item.id === studentId) || {}
  const saved = data.campus.profiles[studentId] || data.profiles?.[studentId] || {}
  const fallback = standaloneProfile(data, studentId)
  const mentors = data.campus.mentors.filter(item => item.studentId === studentId).map(item =>
    data.campus.accounts.find(person => person.id === item.facultyId)?.name).filter(Boolean)
  const identity = { ...fallback.identity, ...baseIdentity(student), ...saved.identity }
  const family = { ...fallback.family, ...saved.family }
  const contact = family['Emergency contact priority']
  const requirements = [
    ...['Full name', 'Roll number', 'PRN', 'Program / branch', 'Department', 'Current year', 'Division', 'Personal email', 'Mobile number']
      .map(label => ({ section: 'identity', label, value: identity[label] })),
    { section: 'family', label: 'Permanent address', value: family['Permanent address'] },
    { section: 'family', label: 'Emergency contact priority', value: contact },
    { section: 'family', label: 'Emergency contact name', value: family[contact + ' name'] },
    { section: 'family', label: 'Emergency contact mobile', value: family[contact + ' mobile'] },
  ]
  const missing = requirements.filter(item => !item.value)
  return {
    identity, family,
    completion: { total: requirements.length, completed: requirements.length - missing.length, missing },
    lockedSections: [], changeRequests: [], drafts: {}, corrections: [], parentTeachers: [],
    health: { ...fallback.health, 'Blood group': 'O+', 'Medical notes': 'Fictional sample record.', ...(saved.health || {}) },
    achievement: saved.achievement || saved.achievements || [], career: { ...fallback.career, 'Career pathway': 'Higher studies', ...(saved.career || {}) },
    events: data.registers['activities-approvals'].filter(item => item.completion?.participants?.includes(studentId)).map(item => ({ id: item.id, title: item.title, date: item.date, club: item.clubId, venue: item.venue, role: 'Attendee', source: 'activities' })),
    achievements: saved.achievements || fallback.achievements, resumes: saved.resumes || fallback.resumes, mentors,
  }
}

function updatePreviewData(update) {
  const next = update(loadStandaloneData())
  saveStandaloneData(next)
  return next
}

function standaloneAccounts(data) {
  return (data.campus?.accounts || []).filter(item => item.active !== false)
}

function standaloneAccount(data, requestedId) {
  const accounts = standaloneAccounts(data)
  let id = requestedId
  if (!id) {
    try { id = window.localStorage.getItem(accountKey) } catch { /* ignore */ }
  }
  const selected = accounts.find(item => item.id === id) || accounts.find(item => item.id === 'admin') || accounts[0] || null
  if (selected && requestedId) {
    try { window.localStorage.setItem(accountKey, selected.id) } catch { /* ignore */ }
  }
  return selected
}

function applyStandaloneChanges(data, changes) {
  const next = {
    ...data,
    campus: { ...data.campus },
    operations: { ...data.operations },
    registers: { ...data.registers },
  }
  for (const [key, value] of Object.entries(changes || {})) {
    if (key === 'evidence') next.evidence = value
    else if (key.startsWith('campus/')) next.campus[key.slice(7)] = value
    else if (key.startsWith('operations/')) next.operations[key.slice(11)] = value
    else if (key.startsWith('register/')) next.registers[key.slice(9)] = value
  }
  saveStandaloneData(next)
  return { revision: standaloneRevision }
}

function previewFacultyPortfolio(account, body) {
  if (account.role !== 'Faculty') throw new Error('This account cannot perform that action.')
  const key = 'wadia-faculty-portfolio-' + account.id
  const saved = JSON.parse(window.localStorage.getItem(key) || '{"identity":{},"entries":[],"files":{}}')
  if (!body) return saved
  const previous = saved.entries.find(row => row.id === body.id)
  if (body.id && !previous) throw new Error('Evidence unavailable.')
  const file = body.file && 'preview-faculty-' + crypto.randomUUID()
  if (file) {
    const extension = body.file.name.split('.').pop().toLowerCase()
    const allowed = body.action === 'identity' ? ['jpg', 'jpeg', 'png'] : ['pdf']
    if (!allowed.includes(extension)) throw new Error('Unsupported file extension.')
    saved.files[file] = { ...body.file, mime: extension === 'pdf' ? 'application/pdf' : extension === 'png' ? 'image/png' : 'image/jpeg' }
  }
  if (body.action === 'identity') {
    saved.identity = body.values
    if (file) {
      delete saved.files[saved.photo]
      saved.photo = file
    }
  } else if (body.action === 'delete') {
    saved.entries = saved.entries.filter(row => row.id !== body.id)
    delete saved.files[previous.file]
  } else if (body.action === 'evidence') {
    const { category, title, date, details } = body
    const entry = { id: body.id || crypto.randomUUID(), category, title, date, details,
      file: file || previous?.file, fileName: body.file?.name || previous?.fileName }
    if (file && previous?.file) delete saved.files[previous.file]
    saved.entries = saved.entries.filter(row => row.id !== entry.id).concat(entry).sort((a, b) => b.date.localeCompare(a.date))
  }
  try { window.localStorage.setItem(key, JSON.stringify(saved)) }
  catch { throw new Error('Browser storage is full. Free some space or use the connected ERP.') }
  return { ok: true }
}

function standaloneResponse(path, body) {
  const data = loadStandaloneData()
  const route = path.replace(/^\/+|\/+$/g, '')
  const parts = route.split('/')
  const now = new Date().toISOString()
  if (route === 'session') {
    if (body?.logout) {
      try { window.localStorage.removeItem(accountKey) } catch { /* ignore */ }
    }
    const demoAccounts = standaloneAccounts(data)
    const account = body?.logout ? null : standaloneAccount(data, body?.demoAccount || body?.username)
    return { account, csrf: 'standalone', demoMode: true, demoAccounts }
  }
  if (route === 'state') {
    if (body && body.changes) return applyStandaloneChanges(data, body.changes)
    return { data, revision: standaloneRevision }
  }
  if (route === 'profile-avatar') {
    const account = standaloneAccount(data)
    return { photo: account.role === 'Student' ? previewProfile(data, account.id).identity.photo
      : account.role === 'Faculty' ? previewFacultyPortfolio(account).photo : null }
  }
  if (route === 'faculty-portfolio') {
    const account = standaloneAccount(data)
    if (body) return previewFacultyPortfolio(account, body)
    const { identity, photo, entries } = previewFacultyPortfolio(account)
    return { identity: { 'Full name': account.name, Department: account.department, 'Employee number': account.id,
      Designation: account.designation || account.cadre, 'Institutional email': account.email, ...identity }, photo, entries }
  }
  if (route === 'bootstrap') {
    return { events: data.registers?.['activities-approvals'] || [] }
  }
  if (route === 'academics/subjects') {
    const normalized = standaloneSubjects(data)
    return {
      academicYear: '2025–26', semesterLabel: 'Semester 1',
      subjects: normalized.subjects.map(subject => ({
        ...subject,
        course_type: subject.course_type || 'THEORY',
        semester: subject.semester ?? '1',
        faculty: subject.faculty.length ? subject.faculty : ['Faculty'],
        lecture_hours: subject.lecture_hours ?? 3,
        tutorial_hours: subject.tutorial_hours ?? 1,
        practical_hours: subject.practical_hours ?? 0,
        credits: subject.credits ?? 4,
        divisions: subject.divisions.length ? subject.divisions : ['A'],
      })),
    }
  }
  if (parts[0] === 'academics' && parts[1] === 'subjects' && parts[3] === 'materials') {
    const subjectId = decodeURIComponent(parts[2])
    if (body) {
      const material = { id: 'preview-material-' + crypto.randomUUID(), subjectId, title: body.title || body.name || body.file?.name || 'Course material',
        description: body.description || '', category: body.category || 'Lecture notes', is_bookmarked: false, uploaded_at: now,
        fileName: body.file?.name || '', mime: body.file?.mime || 'application/pdf' }
      if (body.file?.base64) previewFiles.set(material.id, { base64: body.file.base64, mime: material.mime })
      updatePreviewData(current => ({ ...current, campus: { ...current.campus, materials: [...(current.campus.materials || []), material] } }))
      return material
    }
    return data.campus.materials.filter(item => item.subjectId === subjectId)
  }
  if (parts[0] === 'academics' && parts[1] === 'materials') {
    const id = decodeURIComponent(parts[2] || '')
    const action = parts[3]
    if (['preview', 'download'].includes(action)) {
      const material = data.campus.materials.find(item => item.id === id)
      const file = previewFiles.get(id)
      if (file?.base64) {
        const bytes = Uint8Array.from(atob(file.base64), value => value.charCodeAt(0))
        return new Blob([bytes], { type: file.mime })
      }
      return new Blob([`Fictional preview file: ${material?.title || 'Course material'}`], { type: 'application/pdf' })
    }
    const updated = data.campus.materials.map(item => item.id !== id ? item : action === 'bookmark'
      ? { ...item, is_bookmarked: Boolean(body?.bookmark) }
      : action === 'edit' ? { ...item, ...body } : item)
    updatePreviewData(current => ({ ...current, campus: { ...current.campus,
      materials: action === 'delete' ? current.campus.materials.filter(item => item.id !== id) : updated } }))
    return { ok: true }
  }
  if (route === 'audit') return normalizeAuditRecords(data.campus.audit, data.campus.accounts)
  if (route === 'notices' || route === 'receipt') {
    const account = standaloneAccount(data)
    const student = account.role === 'Student'
    const values = student ? previewProfile(data, account.id).identity : {}
    const visible = notice => Date.now() < noticeExpiryTime(notice.expiresOn) && (student
      ? Object.entries(notice.targets || {}).every(([field, target]) => !target || values[field] === target)
      : account.role === 'Super Admin' || notice.authorId === account.id ||
        !notice.targets?.Department || notice.targets.Department === account.department)

    if (route === 'receipt') {
      const notice = data.campus.notices.find(item => item.id === body?.id)
      if (!student || !notice || !visible(notice)) throw new Error('This account cannot acknowledge that notice.')
      const readers = new Set(notice.readBy || [])
      if (body.read) readers.add(account.id)
      else readers.delete(account.id)
      updatePreviewData(current => ({ ...current, campus: { ...current.campus,
        notices: current.campus.notices.map(item => item.id === notice.id ? { ...item, readBy: [...readers] } : item) } }))
      return { ok: true }
    }
    if (body) {
      if (!['Super Admin', 'Faculty'].includes(account.role)) throw new Error('This account cannot post notices.')
      if (!validNoticeExpiry(body.expiresOn)) throw new Error('Choose an expiry date of today or later.')
      const targets = { ...body.targets }
      if (account.role === 'Faculty') targets.Department = account.department
      const notice = { id: 'preview-notice-' + crypto.randomUUID(), title: body.title || 'New announcement', body: body.body || '',
        category: body.category || 'General', priority: body.priority || 'Normal', by: account.name, role: account.role,
        authorId: account.id, targets, expiresOn: body.expiresOn || '', created: now, readBy: [], pdf: null }
      updatePreviewData(current => ({ ...current, campus: { ...current.campus, notices: [notice, ...current.campus.notices] } }))
      return notice
    }
    return data.campus.notices.filter(visible).map(notice => ({ ...notice, read: Boolean(notice.readBy?.includes(account.id)) }))
  }
  if (route === 'notifications') return data.campus.notifications
  if (route === 'profile-request-notifications') return []
  if (route === 'profile-change-requests') {
    const account = standaloneAccount(data)
    const assigned = new Set(data.campus.mentors.filter(row => row.active && row.facultyId === account.id).map(row => row.studentId))
    return { requests: [], students: data.campus.accounts.filter(student => student.active && assigned.has(student.id)).map(student => ({
      student: student.id, name: student.name, division: student.cohort || 'Unassigned',
      completion: previewProfile(data, student.id).completion, openRequests: 0,
    })) }
  }
  if (route === 'cohort-summary') {
    const cohorts = new Map()
    for (const student of data.campus.accounts.filter(item => item.role === 'Student')) {
      const row = cohorts.get(student.department) || [student.department || 'General', student.year || 'Year 1', 'Open merit', 'Not reported', 'Engineering practice', 0]
      row[5] += 1
      cohorts.set(student.department, row)
    }
    return [...cohorts.values()]
  }
  if (parts[0] === 'emergency') {
    const student = data.campus.accounts.find(item => item.id === parts[1]) || {}
    return { phone: student.phone || '+91 90000 00000', priority: 'Primary', name: 'Demo Guardian', mobile: '+91 90000 00001' }
  }
  if (parts[0] === 'profile') {
    const studentId = decodeURIComponent(parts[1] || '')
    if (parts.length === 2 || !body) return previewProfile(data, studentId)
    const section = parts[2]
    if (section === 'resume') {
      updatePreviewData(current => {
        const profile = previewProfile(current, studentId)
        const resumes = [...profile.resumes]
        if (body.remove) return { ...current, campus: { ...current.campus, profiles: { ...current.campus.profiles, [studentId]: { ...profile, resumes: resumes.filter(item => item.id !== body.id) } } } }
        if (body.id) return { ...current, campus: { ...current.campus, profiles: { ...current.campus.profiles, [studentId]: { ...profile, resumes: resumes.map(item => ({ ...item, active: item.id === body.id })) } } } }
        if (body.file) resumes.unshift({ id: 'preview-file-' + crypto.randomUUID(), name: body.file.name, uploaded: now, active: true })
        return { ...current, campus: { ...current.campus, profiles: { ...current.campus.profiles, [studentId]: { ...profile, resumes: resumes.slice(0, 2) } } } }
      })
      return { ok: true }
    }
    updatePreviewData(current => {
      const profile = previewProfile(current, studentId)
      const values = { ...(profile[section] || {}), ...(body.values || {}) }
      if (body.file) {
        const id = 'preview-file-' + crypto.randomUUID()
        previewFiles.set(id, { base64: body.file.base64, mime: body.file.mime })
        if (section === 'identity') values.photo = id
      }
      const achievements = section === 'achievement' ? body.id
        ? profile.achievements.map(item => item.id === body.id ? { ...item, ...body.values } : item)
        : [{ id: 'preview-achievement-' + crypto.randomUUID(), ...body.values }, ...profile.achievements]
        : profile.achievements
      return { ...current, campus: { ...current.campus, profiles: { ...current.campus.profiles, [studentId]: {
        ...profile, [section]: values, achievements,
      } } } }
    })
    return { ok: true }
  }
  if (parts[0] === 'file' || parts[0] === 'activity-photos') {
    if (parts.length === 1 && body?.file) {
      const id = 'preview-file-' + crypto.randomUUID()
      previewFiles.set(id, { base64: body.file.base64, mime: body.file.mime })
      return { id }
    }
    const id = parts.at(-1)
    if (parts[0] === 'file' && id.startsWith('preview-faculty-')) {
      const file = previewFacultyPortfolio(standaloneAccount(data)).files[id]
      if (!file) throw new Error('File unavailable.')
      return file
    }
    const file = previewFiles.get(id)
    if (file && parts[0] === 'file') return file
    if (file?.base64) {
      const bytes = Uint8Array.from(atob(file.base64), value => value.charCodeAt(0))
      return new Blob([bytes], { type: file.mime })
    }
    return new Blob(['Fictional preview file'], { type: 'application/pdf' })
  }
  if (route === 'clubs/overview') {
    const clubs = data.campus.clubs.map(club => ({ id: club.id, name: club.name, short_code: club.id, can_make: true, can_check: true }))
    const events = data.registers['activities-approvals'].filter(item => item.clubId).map((item, index) => previewClubEvent(data, item, index))
    return { clubs, events, alerts: [], can_create_club: true }
  }
  if (parts[0] === 'clubs' && parts[1] === 'calendar') {
    const [, , start, end] = parts
    return data.registers['activities-approvals'].filter(item => item.clubId).map((item, index) => previewClubEvent(data, item, index))
      .filter(event => event.event_date >= start && event.event_date <= end)
  }
  if (parts[0] === 'clubs' && parts[1] === 'accounts') {
    const person = data.campus.accounts.find(item => item.id === decodeURIComponent(parts[2] || ''))
    return body ? { ok: true } : { account: person || null, roles: ['Student Club Head', 'Faculty Coordinator'] }
  }
  if (parts[0] === 'clubs' || parts[0] === 'events') {
    const eventIndex = parts.findIndex(part => part === 'events')
    const eventId = eventIndex >= 0 ? decodeURIComponent(parts[eventIndex + 1] || '') : ''
    const action = eventIndex >= 0 ? parts[eventIndex + 2] : parts[1]
    if (eventId && ['poster', 'certificate-file'].includes(action)) {
      return new Blob(['Fictional preview attachment.'], { type: 'application/pdf' })
    }
    if (eventId && action === 'allocations') {
      const values = data.campus.clubAllocations[eventId] || []
      if (body && !body.list) updatePreviewData(current => ({ ...current, campus: { ...current.campus, clubAllocations: {
        ...current.campus.clubAllocations, [eventId]: [...values, { id: 'preview-allocation-' + crypto.randomUUID(), ...body, status: 'Recorded' }],
      } } }))
      return values
    }
    if (eventId && action?.startsWith('attendance')) {
      const rows = data.campus.clubAttendance[eventId] || []
      if (action === 'attendance-preview') return (body?.rows || []).map(row => ({ ...row, attendance_status: row.status || 'PRESENT', validation: 'Valid' }))
      if (action === 'attendance') {
        updatePreviewData(current => ({ ...current, campus: { ...current.campus, clubAttendance: { ...current.campus.clubAttendance, [eventId]: body?.rows || [] } } }))
        return { count: body?.rows?.length || 0 }
      }
      if (action === 'attendance-delete') {
        updatePreviewData(current => ({ ...current, campus: { ...current.campus, clubAttendance: { ...current.campus.clubAttendance,
          [eventId]: rows.filter(row => row.id !== body?.id) } } }))
        return { ok: true }
      }
      return rows
    }
    if (eventId && action === 'certificates') return { count: body?.items?.length || 0 }
    if (eventId && body && ['review', 'edit', 'complete', 'delete'].includes(action)) {
      const rows = data.registers['activities-approvals']
      const nextRows = rows.map(item => {
        if (item.id !== eventId) return item
        if (action === 'review') return { ...item, status: body.decision === 'approve' ? 'Approved' : body.decision === 'reject' ? 'Rejected' : 'Draft', reviewerRemarks: body.remarks || '' }
        if (action === 'delete') return { ...item, status: 'Rejected' }
        if (action === 'complete') return { ...item, status: 'Completed' }
        return { ...item, ...body }
      })
      updatePreviewData(current => ({ ...current, registers: { ...current.registers, 'activities-approvals': nextRows } }))
      return { ok: true }
    }
    if (action === 'conflict') return { conflict: false, available: true }
    if (action === 'catalog' && body) {
      const club = { id: 'preview-club-' + crypto.randomUUID(), name: body.name || body.club_name || 'New preview club', department: body.department || '', focus: body.description || '' }
      updatePreviewData(current => ({ ...current, campus: { ...current.campus, clubs: [...current.campus.clubs, club] } }))
      return club
    }
    if (parts[1] === 'proposals' && body && !eventId) {
      const record = { id: 'preview-event-' + crypto.randomUUID(), clubId: parts[2], title: body.title || 'New preview activity', date: body.event_date || previewToday(7),
        start: body.start_time || '14:00', end: body.end_time || '16:00', venue: body.venue_name || 'Main Campus', status: 'Submitted', notes: body.short_description || '' }
      updatePreviewData(current => ({ ...current, registers: { ...current.registers, 'activities-approvals': [record, ...current.registers['activities-approvals']] } }))
      return { id: record.id }
    }
    return eventId ? previewClubEvent(data, data.registers['activities-approvals'].find(item => item.id === eventId) || { id: eventId, title: 'Preview event' }, 0) : {}
  }
  if (route.startsWith('events/')) return { ok: true }
  if (route === 'audit' || route.startsWith('audit/')) return data.campus.audit
  return {}
}

export async function workspaceRequest(path, body, { signal, account } = {}) {
  if (standalone) return standaloneResponse(path, body, account)
  let response
  try {
    response = await fetch(api + path, {
      signal,
      credentials: 'same-origin',
      method: body === undefined ? 'GET' : 'POST',
      headers: { Accept: 'application/json', ...(body === undefined ? {} :
        { 'Content-Type': 'application/json', 'X-CSRFToken': csrf }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch (error) {
    if (path === 'session') {
      standalone = true
      return standaloneResponse(path, body, account)
    }
    throw error
  }
  const json = response.headers.get('content-type')?.includes('application/json')
  if (path === 'session' && !json) {
    standalone = true
    return standaloneResponse(path, body, account)
  }
  if (!response.ok) {
    const payload = json ? await response.json().catch(() => null) : null
    const message = [payload?.error?.message, payload?.error, payload?.detail, payload?.message]
      .find(value => typeof value === 'string' && value.trim())
    throw new Error(message || 'The ERP API returned HTTP ' + response.status + '.')
  }
  if (path === 'session' && !json) throw new Error('The ERP API did not return a session.')
  if (!json) return response.blob()
  const data = await response.json()
  if (data.csrf) csrf = data.csrf
  return data
}

export const workspaceHeaders = () => ({ 'X-CSRFToken': csrf })
export const service = (account, path, body) => workspaceRequest(path, body, { account })
export const bootstrap = () => workspaceRequest('bootstrap')

export async function createFrontendPreviewWorkspace() {
  const session = await workspaceRequest('session')
  if (!session.account) throw new Error('The fictional preview account could not be loaded.')
  return { ...await openWorkspace(session.account), demoAccounts: session.demoAccounts, preview: true }
}

export async function openWorkspace(account, options) {
  const { data, revision } = await workspaceRequest('state', undefined, options)
  if (!data?.campus || !data?.operations || !data?.registers || !Array.isArray(data.evidence)) {
    throw new Error('The ERP API did not return workspace records.')
  }
  let currentRevision = revision
  let scheduled = data
  let queue = Promise.resolve()
  function arrays(snapshot) {
    return new Map([
      ['evidence', snapshot.evidence],
      ...Object.entries(snapshot.campus).map(([key, value]) => ['campus/' + key, value]),
      ...Object.entries(snapshot.operations).map(([key, value]) => ['operations/' + key, value]),
      ...Object.entries(snapshot.registers).map(([key, value]) => ['register/' + key, value]),
    ])
  }
  return {
    initial: data, account, label: standalone ? 'Frontend Preview · saved in this browser' : 'Django · PostgreSQL', preview: standalone,
    save(snapshot) {
      const prior = arrays(scheduled)
      const changes = Object.fromEntries([...arrays(snapshot)].filter(([key, value]) =>
        key !== 'campus/audit' && key !== 'register/activities-approvals' && prior.get(key) !== value))
      if (!Object.keys(changes).length) return queue
      scheduled = snapshot
      queue = queue.then(async () => {
        const result = await workspaceRequest('state', { revision: currentRevision, changes })
        currentRevision = result.revision
      })
      return queue
    },
  }
}

export async function upload(file) {
  if (!file?.size) return undefined
  if (file.size > 3 * 1024 * 1024) throw new Error('Choose a file up to 3 MB.')
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Unable to read file.'))
    reader.onload = () => resolve({ name: file.name, base64: reader.result.split(',')[1] })
    reader.readAsDataURL(file)
  })
}
