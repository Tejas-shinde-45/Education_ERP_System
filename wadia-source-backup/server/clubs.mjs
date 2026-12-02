import { randomUUID as uuid } from 'node:crypto'
import { normalizePrn } from '../src/studentEnrollment.js'

const published = ['APPROVED_PUBLISHED', 'COMPLETED']
const editable = ['DRAFT', 'CHANGES_REQUESTED']
const roles = ['ATTENDEE', 'ORGANIZER', 'VOLUNTEER', 'WINNER']
const time = () => new Date().toISOString()
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
const text = (v) => (typeof v === 'string' ? v.trim() : '')
const slug = (value) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 65)
const dateOK = (value) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 10) === value
const clockOK = (value) => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)
const venueKey = (value) =>
  String(value || '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ')
const legacy = {
  Draft: 'DRAFT',
  Submitted: 'PENDING_APPROVAL',
  'HOD approved': 'PENDING_APPROVAL',
  'IQAC approved': 'PENDING_APPROVAL',
  Approved: 'APPROVED_PUBLISHED',
  'Admin approved': 'APPROVED_PUBLISHED',
  Completed: 'COMPLETED',
  Rejected: 'REJECTED',
}

export function createClubs({ all, one, run, person, identity, audit, putFile, requireValue, permitted }) {
  const getClub = (id) =>
    one(
      'select c.*,d.name department from clubs c left join academic_departments d on d.id=c.department_id where c.id=?',
      id,
    )
  const getEvent = (id) => one('select * from club_events where id=? and deleted_at is null', id)
  const members = (id) => all('select * from club_memberships where user_id=? and is_active=1', id)
  const admin = (p) => p.role === 'Super Admin'
  const departmentHead = (p) => p.role === 'Faculty' && p.addons?.includes('HOD') && Boolean(p.department)
  const head = (p, c) =>
    p.role === 'Faculty' && p.addons?.includes('HOD') && !!c.department && c.department === p.department
  const member = (p, c) => c.is_active && members(p.id).find((m) => m.club_id === c.id)
  const maker = (p, c) => p.role === 'Student' && member(p, c)
  const checker = (p, c) => admin(p) || head(p, c) || (p.role === 'Faculty' && member(p, c))
  const privateRead = (p, c) => maker(p, c) || checker(p, c)
  const visible = (p, c, e) =>
    privateRead(p, c) || (p.role === 'Student' && c.is_active && published.includes(e.status))
  const attendees = (id) => all('select * from event_attendances where event_id=? order by student_prn', id)
  const attended = (e) =>
    published.includes(e.status) && Date.parse(e.event_date + 'T' + e.start_time + ':00+05:30') <= Date.now()
  const departments = (name) => {
    if (!name) return null
    run('insert or ignore into academic_departments(name) values(?)', name)
    return one('select id from academic_departments where name=?', name).id
  }
  const meta = (e, c) => ({
    title: e.title,
    department: c.department,
    clubId: c.id,
    coordinator: e.created_by_student_id,
  })
  function trail(p, action, entity, key, e, c, before, after, reason, target) {
    audit(p, action, entity, key, meta(e, c), target, before, after, reason)
  }
  function alert(userId, event, message) {
    if (userId) run('insert into club_alerts values(?,?,?,?,?)', uuid(), userId, event.id, message, time())
  }
  function assign(club, user, role, assigner) {
    run(
      'insert into club_memberships values(?,?,?,?,?,1,?,?) on conflict(club_id,user_id) do update set role_title=excluded.role_title,is_active=1,assigned_by_admin_id=excluded.assigned_by_admin_id',
      uuid(),
      club,
      user.id,
      user.role.toUpperCase(),
      role,
      assigner,
      time(),
    )
  }
  function seed(clubs, events) {
    if (one("select key from service_meta where key='club_import'")) return
    for (const c of clubs) {
      run(
        'insert or ignore into clubs values(?,?,?,null,?,?,1,0,?,?)',
        c.id,
        c.name,
        c.id,
        c.focus || '',
        departments(c.department),
        time(),
        time(),
      )
      const owner = c.ownerId && person(c.ownerId)
      if (owner?.role === 'Student' && !members(owner.id).length) assign(c.id, owner, 'Student Club Head', null)
      const teachers = new Set(events.filter((e) => e.clubId === c.id && e.coordinatorId).map((e) => e.coordinatorId))
      for (const teacher of teachers) {
        const staff = person(teacher)
        if (staff?.role === 'Faculty') assign(c.id, staff, 'Faculty Coordinator', null)
      }
    }
    for (const e of events) {
      if (!e.clubId || !getClub(e.clubId) || !dateOK(e.date) || !clockOK(e.start) || !clockOK(e.end)) continue
      const status = ['Cancelled', 'Postponed'].includes(e.scheduleState)
        ? 'REJECTED'
        : e.completion?.status === 'Verified'
          ? 'COMPLETED'
          : legacy[e.status] || 'DRAFT'
      run(
        'insert or ignore into club_events(id,club_id,created_by_student_id,title,slug,short_description,full_description,event_date,start_time,end_time,venue_name,room_number,expected_participants,status,created_at,updated_at) values(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        e.id,
        e.clubId,
        e.ownerId && person(e.ownerId)?.role === 'Student' ? e.ownerId : null,
        e.title,
        slug(e.title) + '-' + e.id,
        e.notes || '',
        e.objectives || e.notes || '',
        e.date,
        e.start,
        e.end,
        e.venue || 'Campus',
        e.roomNumber || e.venue || 'Campus',
        Math.max(1, e.expected || 1),
        status,
        time(),
        time(),
      )
      for (const studentId of e.completion?.status === 'Verified' ? e.completion.participants || [] : []) {
        const p = person(studentId),
          prn = p && identity(p).PRN
        if (prn)
          run(
            'insert or ignore into event_attendances(id,event_id,student_prn,student_id,participation_role,attendance_status,verified_at,created_at) values(?,?,?,?,?,?,?,?)',
            uuid(),
            e.id,
            normalizePrn(prn),
            p.id,
            e.ownerId === p.id ? 'ORGANIZER' : 'ATTENDEE',
            'PRESENT',
            time(),
            time(),
          )
      }
    }
    run("insert into service_meta values('club_import')")
  }
  function setAccount(p, key, b) {
    permitted(admin(p))
    const next = b.account,
      prior = person(key)
    requireValue(
      next?.id === key &&
        ['Student', 'Faculty', 'Super Admin'].includes(next.role) &&
        (!prior || prior.role === next.role) &&
        typeof next.active === 'boolean' &&
        text(next.name) &&
        Array.isArray(next.addons),
      'Invalid account details.',
    )
    const choices =
      next.role === 'Faculty'
        ? ['HOD', 'Class Teacher', 'Parent-Teacher', 'Faculty Coordinator']
        : next.role === 'Student'
          ? ['Club Authority']
          : ['IQAC', 'Principal']
    requireValue(
      next.addons.every((role) => choices.includes(role)) &&
        (key !== p.id || (next.active && choices.every((role) => next.addons.includes(role)))),
      'Invalid role selection.',
    )
    const ids = [...new Set(Array.isArray(b.clubIds) ? b.clubIds : [])]
    const enabled = next.addons.includes(next.role === 'Faculty' ? 'Faculty Coordinator' : 'Club Authority')
    const designation = text(b.designation)
    requireValue(
      enabled
        ? ids.length > 0 &&
            ids.every((id) => typeof id === 'string' && getClub(id)?.is_active) &&
            (next.role === 'Faculty' || (ids.length === 1 && designation && designation.length <= 90))
        : ids.length === 0,
      'Select active clubs and a valid designation.',
    )
    run('insert into person values(?,?) on conflict(id) do update set data=excluded.data', key, JSON.stringify(next))
    run('insert or ignore into service_meta values(?)', 'club-account:' + key)
    const before = members(key)
    run('update club_memberships set is_active=0 where user_id=?', key)
    for (const id of ids) assign(id, next, next.role === 'Faculty' ? 'Faculty Coordinator' : designation, p.id)
    const after = members(key)
    const summarize = (rows) => rows.map((r) => [r.club_id, r.role_title]).sort((a, b) => a[0].localeCompare(b[0]))
    if (JSON.stringify([prior?.addons, summarize(before)]) !== JSON.stringify([next.addons, summarize(after)]))
      for (const id of new Set(
        [...before.map((x) => x.club_id), ...ids].length ? [...before.map((x) => x.club_id), ...ids] : [''],
      )) {
        const was = before.find((x) => x.club_id === id),
          is = after.find((x) => x.club_id === id)
        if (was?.role_title === is?.role_title && JSON.stringify(prior?.addons) === JSON.stringify(next.addons))
          continue
        const club = id ? getClub(id) : { id: '', department: next.department }
        trail(
          p,
          is && !was ? 'ALLOCATED' : 'UPDATED',
          'CLUB_MEMBERSHIP',
          is?.id || was?.id || key,
          { title: next.name },
          club,
          { status: was ? 'Assigned' : 'Unassigned', addons: prior?.addons || [], membership: was || null },
          { status: is ? 'Assigned' : 'Unassigned', addons: next.addons, membership: is || null },
          'Account role assignment',
          key,
        )
      }
    return {}
  }
  function validateSchedule(event) {
    requireValue(
      dateOK(event.event_date) &&
        clockOK(event.start_time) &&
        clockOK(event.end_time) &&
        event.end_time > event.start_time &&
        text(event.venue_name) &&
        text(event.room_number),
      'Choose a valid date, time, venue and exact room.',
    )
  }
  function sameLocation(e, name, number) {
    const room = venueKey(e.room_number),
      venue = venueKey(e.venue_name),
      otherVenue = venueKey(name),
      otherRoom = venueKey(number)
    if (!otherRoom || otherRoom === otherVenue || room === venue) return (otherRoom || otherVenue) === room
    return otherRoom === room && otherVenue === venue
  }
  function heldRoom(e) {
    return all(
      "select venue_name,room_number from club_events where id<>? and event_date=? and start_time<? and end_time>? and deleted_at is null and status in ('PENDING_APPROVAL','APPROVED_PUBLISHED','COMPLETED')",
      e.id || '',
      e.event_date,
      e.end_time,
      e.start_time,
    ).some((x) => sameLocation(e, x.venue_name, x.room_number))
  }
  function blocksGeneral(e) {
    if (
      !e?.date ||
      !e.start ||
      !e.end ||
      !e.venue ||
      ['Cancelled', 'Postponed'].includes(e.scheduleState) ||
      !['Submitted', 'HOD approved', 'IQAC approved', 'Approved', 'Admin approved'].includes(e.status)
    )
      return false
    return heldRoom({
      id: e.id,
      event_date: e.date,
      start_time: e.start,
      end_time: e.end,
      venue_name: e.venue,
      room_number: e.roomNumber || e.venue,
    })
  }
  function conflict(e) {
    validateSchedule(e)
    return (
      heldRoom(e) ||
      all(
        "select data from event where deleted=0 and json_extract(data,'$.clubId') is null and json_extract(data,'$.date')=?",
        e.event_date,
      )
        .map((r) => JSON.parse(r.data))
        .some(
          (x) =>
            ['Submitted', 'HOD approved', 'IQAC approved', 'Approved', 'Admin approved', 'Completed'].includes(
              x.status,
            ) &&
            !['Cancelled', 'Postponed'].includes(x.scheduleState) &&
            x.start < e.end_time &&
            e.start_time < x.end &&
            sameLocation(e, x.venue, x.roomNumber),
        )
    )
  }
  function mirror(e, c) {
    const found = one('select data from event where id=?', e.id)
    const old = found ? JSON.parse(found.data) : {}
    const contact = coordinators(c.id).find((x) => x.role === 'Faculty')
    const snapshot = {
      ...old,
      id: e.id,
      title: e.title,
      clubId: e.club_id,
      department: c.department || '',
      type: 'Club event',
      ownerId: e.created_by_student_id,
      coordinatorId: contact?.id,
      coordinator: contact?.name,
      notes: e.short_description,
      objectives: e.full_description,
      year: old.year || e.event_date.slice(0, 4) + '–' + String(Number(e.event_date.slice(0, 4)) + 1).slice(-2),
      term: old.term || 'Fall ' + e.event_date.slice(0, 4),
      date: e.event_date,
      start: e.start_time,
      end: e.end_time,
      venue: e.room_number,
      expected: e.expected_participants,
      status:
        {
          APPROVED_PUBLISHED: 'Approved',
          COMPLETED: 'Completed',
          PENDING_APPROVAL: 'Submitted',
          REJECTED: 'Rejected',
        }[e.status] || 'Draft',
      scheduleState: 'Scheduled',
    }
    run(
      'insert into event(id,data,deleted) values(?,?,?) on conflict(id) do update set data=excluded.data,deleted=excluded.deleted',
      e.id,
      JSON.stringify(snapshot),
      Number(Boolean(e.deleted_at)),
    )
  }
  function coordinators(club) {
    return all('select user_id,role_title from club_memberships where club_id=? and is_active=1', club).flatMap(
      (m) => {
        const p = person(m.user_id)
        if (!p?.active) return []
        return [
          {
            id: p.id,
            name: p.name,
            role: p.role,
            designation: m.role_title,
            email: identity(p)['Institutional email'] || p.institutionalEmail || '',
          },
        ]
      },
    )
  }
  function present(p, e, c) {
    const manages = privateRead(p, c)
    return {
      ...e,
      club_name: c.name,
      short_code: c.short_code,
      department: c.department,
      can_edit: Boolean(maker(p, c) && editable.includes(e.status)),
      can_review: Boolean(checker(p, c) && e.status === 'PENDING_APPROVAL' && p.id !== e.created_by_student_id),
      can_attendance: Boolean(manages && attended(e)),
      can_delete: Boolean(checker(p, c) || (maker(p, c) && editable.includes(e.status))),
      can_complete: Boolean(
        checker(p, c) &&
        e.status === 'APPROVED_PUBLISHED' &&
        Date.parse(e.event_date + 'T' + e.end_time + ':00+05:30') <= Date.now(),
      ),
      can_register:
        p.role === 'Student' &&
        e.status === 'APPROVED_PUBLISHED' &&
        Date.parse(e.event_date + 'T' + e.start_time + ':00+05:30') > Date.now(),
      reviewer_remarks: manages ? e.reviewer_remarks : null,
      contact: coordinators(c.id),
      registered: Boolean(one('select 1 from club_event_registration where event_id=? and student_id=?', e.id, p.id)),
    }
  }
  function eventSave(p, c, b, old) {
    permitted(maker(p, c) && (!old || editable.includes(old.status)))
    const next = {
      id: old?.id || uuid(),
      club_id: c.id,
      created_by_student_id: old?.created_by_student_id || p.id,
      title: text(b.title),
      short_description: text(b.short_description),
      full_description: text(b.full_description),
      event_date: text(b.event_date),
      start_time: text(b.start_time),
      end_time: text(b.end_time),
      venue_name: text(b.venue_name),
      room_number: text(b.room_number),
      expected_participants: Number(b.expected_participants),
      status: b.submit === true ? 'PENDING_APPROVAL' : 'DRAFT',
    }
    validateSchedule(next)
    requireValue(
      next.title &&
        next.title.length <= 120 &&
        next.short_description &&
        next.short_description.length <= 260 &&
        next.full_description &&
        next.full_description.length <= 6000 &&
        next.venue_name.length <= 120 &&
        next.room_number.length <= 100 &&
        Number.isSafeInteger(next.expected_participants) &&
        next.expected_participants > 0 &&
        next.expected_participants <= 10000,
      'Complete the event details.',
    )
    const recipients = new Set()
    if (next.status === 'PENDING_APPROVAL') {
      requireValue(!conflict(next), 'That room is already booked or pending during this time.', 409)
      for (const staff of coordinators(c.id).filter((x) => x.role === 'Faculty')) recipients.add(staff.id)
      if (c.notify_hod && c.department)
        for (const r of all('select data from person')) {
          const x = JSON.parse(r.data)
          if (x.active && head(x, c)) recipients.add(x.id)
        }
      requireValue(recipients.size > 0, 'Ask an administrator to assign a faculty coordinator before submitting.')
    }
    const poster = b.poster ? putFile(p, b.poster, 'club-poster') : old?.thumbnail_url || null
    const now = time()
    run(
      'insert into club_events(id,club_id,created_by_student_id,title,slug,short_description,full_description,thumbnail_url,event_date,start_time,end_time,venue_name,room_number,expected_participants,status,created_at,updated_at) values(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) on conflict(id) do update set title=excluded.title,short_description=excluded.short_description,full_description=excluded.full_description,thumbnail_url=excluded.thumbnail_url,event_date=excluded.event_date,start_time=excluded.start_time,end_time=excluded.end_time,venue_name=excluded.venue_name,room_number=excluded.room_number,expected_participants=excluded.expected_participants,status=excluded.status,updated_at=excluded.updated_at',
      next.id,
      c.id,
      next.created_by_student_id,
      next.title,
      old?.slug || slug(next.title) + '-' + next.id,
      next.short_description,
      next.full_description,
      poster,
      next.event_date,
      next.start_time,
      next.end_time,
      next.venue_name,
      next.room_number,
      next.expected_participants,
      next.status,
      old?.created_at || now,
      now,
    )
    const saved = getEvent(next.id)
    trail(
      p,
      old ? 'UPDATED' : 'CREATED',
      'CLUB_EVENT',
      next.id,
      saved,
      c,
      old,
      saved,
      next.status === 'PENDING_APPROVAL' ? 'Submitted for approval' : 'Saved draft',
    )
    for (const userId of recipients) alert(userId, saved, 'Proposal awaiting review: ' + saved.title)
    mirror(saved, c)
    return present(p, saved, c)
  }
  function previewRows(rows) {
    requireValue(
      Array.isArray(rows) && rows.length > 0 && rows.length <= 1000,
      'Enter between 1 and 1,000 attendance rows.',
    )
    const roster = new Map()
    for (const r of all(
      "select data from person where json_extract(data,'$.role')='Student' and json_extract(data,'$.active')=1",
    )) {
      const p = JSON.parse(r.data),
        details = identity(p),
        prn = normalizePrn(details.PRN)
      if (prn)
        roster.set(
          prn,
          roster.has(prn)
            ? null
            : { id: p.id, name: details['Full name'] || p.name, division: details.Division || '' },
        )
    }
    const seen = new Set()
    return rows.map((row, index) => {
      const prn = normalizePrn(row.prn),
        student = roster.get(prn),
        role = text(row.role).toUpperCase(),
        status = text(row.status).toUpperCase()
      const issue = !prn
        ? 'PRN is required.'
        : seen.has(prn)
          ? 'Duplicate PRN in this upload.'
          : !student
            ? 'PRN does not match a unique active SIS student.'
            : !roles.includes(role)
              ? 'Invalid participation role.'
              : !['PRESENT', 'ABSENT'].includes(status)
                ? 'Choose PRESENT or ABSENT.'
                : text(row.division) &&
                    student.division &&
                    text(row.division).toUpperCase() !== student.division.toUpperCase()
                  ? 'Division differs from SIS.'
                  : ''
      seen.add(prn)
      return {
        line: index + 2,
        prn,
        name: student?.name || text(row.name),
        student_id: student?.id,
        division: student?.division || text(row.division),
        role,
        status,
        issue,
      }
    })
  }
  function attendanceWrite(p, e, c, b) {
    permitted(privateRead(p, c) && attended(e))
    const rows = previewRows(b.rows)
    requireValue(
      rows.every((r) => !r.issue),
      'Resolve all preview errors before saving.',
    )
    for (const row of rows) {
      const prior = one('select * from event_attendances where event_id=? and student_prn=?', e.id, row.prn)
      if (
        prior &&
        prior.student_id === row.student_id &&
        prior.participation_role === row.role &&
        prior.attendance_status === row.status
      )
        continue
      const id = prior?.id || uuid(),
        stamp = time()
      run(
        'insert into event_attendances(id,event_id,student_prn,student_id,participation_role,attendance_status,marked_by_student_id,verified_at,created_at) values(?,?,?,?,?,?,?,?,?) on conflict(event_id,student_prn) do update set student_id=excluded.student_id,participation_role=excluded.participation_role,attendance_status=excluded.attendance_status,marked_by_student_id=excluded.marked_by_student_id,verified_at=excluded.verified_at',
        id,
        e.id,
        row.prn,
        row.student_id,
        row.role,
        row.status,
        p.role === 'Student' ? p.id : null,
        stamp,
        prior?.created_at || stamp,
      )
      const after = one('select * from event_attendances where id=?', id)
      trail(
        p,
        prior ? 'UPDATED' : 'APPROVED',
        'EVENT_ATTENDANCE',
        id,
        e,
        c,
        prior ? { ...prior, status: prior.attendance_status } : null,
        { ...after, status: after.attendance_status },
        'PRN attendance verified',
        row.prn,
      )
    }
    return { count: rows.length }
  }
  function certificate(p, e, c, b) {
    permitted(privateRead(p, c) && attended(e))
    requireValue(
      Array.isArray(b.items) && b.items.length > 0 && b.items.length <= 1000,
      'Choose certificates to attach.',
    )
    const seen = new Set()
    for (const item of b.items) {
      const prn = normalizePrn(item.prn)
      const row = one('select * from event_attendances where event_id=? and student_prn=?', e.id, prn)
      requireValue(
        row?.attendance_status === 'PRESENT' && !seen.has(prn),
        'Each certificate needs a unique verified present PRN.',
      )
      seen.add(prn)
      const link = text(item.url)
      let approved = false
      try {
        const url = new URL(link)
        approved = url.protocol === 'https:' && !url.username && !url.password && link.length <= 2000
      } catch {}
      requireValue(
        Boolean(item.file) !== Boolean(link) && (item.file || approved),
        'Attach one PDF or use an HTTPS certificate link.',
      )
      requireValue(!item.file || /\.pdf$/i.test(item.file.name || ''), 'Choose a PDF certificate.')
      const doc = item.file ? putFile(p, item.file, 'club-certificate') : null
      run(
        'update event_attendances set certificate_url=?,certificate_document_id=?,certificate_issued_at=? where id=?',
        link || null,
        doc,
        time(),
        row.id,
      )
      trail(
        p,
        'ALLOCATED',
        'EVENT_CERTIFICATE',
        row.id,
        e,
        c,
        row,
        one('select * from event_attendances where id=?', row.id),
        'Certificate attached',
        prn,
      )
    }
    return { count: b.items.length }
  }
  function binary(id) {
    const doc = one('select bytes,mime from document where id=?', id)
    requireValue(doc, 'File unavailable.', 404)
    return { file: { bytes: Buffer.from(doc.bytes), mime: doc.mime } }
  }
  function profile(studentId) {
    return all(
      "select a.*,e.title,e.event_date date,e.thumbnail_url,e.venue_name,e.room_number,c.name club_name from event_attendances a join club_events e on e.id=a.event_id join clubs c on c.id=e.club_id where a.student_id=? and a.attendance_status='PRESENT' and e.deleted_at is null and e.status in ('APPROVED_PUBLISHED','COMPLETED') order by e.event_date desc",
      studentId,
    ).map((r) => ({
      id: r.event_id,
      title: r.title,
      date: r.date,
      role: r.participation_role,
      thumbnail: !!r.thumbnail_url,
      venue: r.venue_name,
      room: r.room_number,
      club: r.club_name,
      certificate: !!r.certificate_document_id,
      certificateLink: r.certificate_url,
      source: 'clubs',
    }))
  }
  function route(method, path, b, p) {
    const [, resource, key, action, record] = path.split('/').map(decodeURIComponent)
    if (resource === 'accounts') {
      if (method === 'GET') {
        permitted(admin(p))
        return { clubs: all('select id,name from clubs where is_active=1 order by name'), memberships: members(key) }
      }
      if (method === 'POST') return setAccount(p, key, b)
    }
    if (resource === 'overview' && method === 'GET') {
      const clubs = all('select id from clubs where is_active=1 order by name').map((x) => getClub(x.id))
      const readable = clubs.filter((c) => p.role === 'Student' || privateRead(p, c))
      return {
        can_create_club: admin(p) || departmentHead(p),
        clubs: readable.map((c) => ({ ...c, can_make: Boolean(maker(p, c)), can_check: Boolean(checker(p, c)) })),
        events: readable.flatMap((c) =>
          all('select * from club_events where club_id=? and deleted_at is null order by event_date,start_time', c.id)
            .filter((e) => visible(p, c, e))
            .map((e) => present(p, e, c)),
        ),
        alerts: all('select * from club_alerts where user_id=? order by created_at desc limit 50', p.id)
          .filter((alert) => {
            const event = getEvent(alert.event_id)
            return event && privateRead(p, getClub(event.club_id))
          })
          .slice(0, 30),
      }
    }
    if (resource === 'calendar' && method === 'GET') {
      requireValue(
        dateOK(key) && dateOK(action) && key <= action && Date.parse(action) - Date.parse(key) <= 42 * 86400000,
        'Choose a valid calendar range.',
      )
      return all(
        "select * from club_events where event_date between ? and ? and deleted_at is null and status in ('APPROVED_PUBLISHED','COMPLETED','PENDING_APPROVAL') order by event_date,start_time",
        key,
        action,
      ).flatMap((e) => {
        const c = getClub(e.club_id)
        return visible(p, c, e) ? [present(p, e, c)] : []
      })
    }
    if (resource === 'catalog' && method === 'POST') {
      permitted(admin(p) || departmentHead(p))
      const department = text(b.department)
      permitted(admin(p) || !department || department === p.department)
      const name = text(b.name),
        short = text(b.short_code),
        description = text(b.description)
      requireValue(
        name &&
          name.length <= 110 &&
          /^[A-Z0-9-]{2,24}$/.test(short) &&
          description.length <= 600 &&
          !one('select 1 from clubs where short_code=?', short),
        'Enter a name and a unique uppercase club code.',
      )
      const id = uuid()
      run(
        'insert into clubs values(?,?,?,null,?,?,1,?,?,?)',
        id,
        name,
        short,
        description,
        departments(admin(p) ? department : p.department),
        Number(b.notify_hod === true),
        time(),
        time(),
      )
      const club = getClub(id)
      trail(p, 'CREATED', 'CLUB', id, { title: name }, club, null, club, 'Club added')
      return club
    }
    if (resource === 'proposals' && method === 'POST') {
      const c = getClub(key)
      requireValue(c?.is_active, 'Club unavailable.', 404)
      if (action === 'conflict') {
        permitted(maker(p, c) || checker(p, c))
        return { conflict: conflict(b) }
      }
      return eventSave(p, c, b, null)
    }
    if (resource === 'events' && key) {
      const e = getEvent(key)
      requireValue(e, 'Event unavailable.', 404)
      const c = getClub(e.club_id)
      if (action === 'certificate-file' && method === 'GET') {
        const row = one(
          "select * from event_attendances where event_id=? and student_id=? and attendance_status='PRESENT'",
          e.id,
          record || p.id,
        )
        permitted(
          published.includes(e.status) &&
            row &&
            (row.student_id === p.id || admin(p) || checker(p, c) || maker(p, c)),
        )
        return binary(row.certificate_document_id)
      }
      permitted(visible(p, c, e))
      if (action === 'poster' && method === 'GET') return binary(e.thumbnail_url)
      if (action === 'attendance' && method === 'GET') {
        permitted(privateRead(p, c) && attended(e))
        return attendees(e.id)
      }
      if (method === 'POST') {
        if (action === 'edit') return eventSave(p, c, b, e)
        if (action === 'register') {
          permitted(p.role === 'Student' && present(p, e, c).can_register)
          if (b.register === false)
            run('delete from club_event_registration where event_id=? and student_id=?', e.id, p.id)
          else {
            const registered = one(
              'select 1 from club_event_registration where event_id=? and student_id=?',
              e.id,
              p.id,
            )
            requireValue(
              registered ||
                one('select count(*) total from club_event_registration where event_id=?', e.id).total <
                  e.expected_participants,
              'Registration is full.',
              409,
            )
            run('insert or ignore into club_event_registration values(?,?,?)', e.id, p.id, time())
          }
          return {}
        }
        if (action === 'attendance-preview') {
          permitted(privateRead(p, c) && attended(e))
          return previewRows(b.rows)
        }
        if (action === 'attendance') return attendanceWrite(p, e, c, b)
        if (action === 'certificates') return certificate(p, e, c, b)
        if (action === 'attendance-delete') {
          permitted(privateRead(p, c) && attended(e))
          const row = one('select * from event_attendances where event_id=? and id=?', e.id, b.id)
          requireValue(row && text(b.reason), 'Enter a deletion reason.')
          run('delete from event_attendances where id=?', row.id)
          trail(p, 'DELETED', 'EVENT_ATTENDANCE', row.id, e, c, row, null, text(b.reason), row.student_prn)
          return {}
        }
        if (action === 'delete') {
          permitted(present(p, e, c).can_delete)
          requireValue(text(b.reason), 'Enter a deletion reason.')
          const stamp = time()
          run('update club_events set deleted_at=?,updated_at=? where id=?', stamp, stamp, e.id)
          trail(p, 'DELETED', 'CLUB_EVENT', e.id, e, c, e, null, text(b.reason))
          mirror({ ...e, deleted_at: stamp }, c)
          return {}
        }
        if (action === 'complete') {
          permitted(present(p, e, c).can_complete)
          run("update club_events set status='COMPLETED',updated_at=? where id=?", time(), e.id)
          const next = getEvent(e.id)
          trail(p, 'UPDATED', 'CLUB_EVENT', e.id, e, c, e, next, 'Event completed')
          mirror(next, c)
          return {}
        }
        if (action === 'review') {
          permitted(present(p, e, c).can_review)
          const status = { approve: 'APPROVED_PUBLISHED', recheck: 'CHANGES_REQUESTED', reject: 'REJECTED' }[
            b.decision
          ]
          const remarks = text(b.remarks)
          requireValue(
            status && remarks.length <= 1000 && (b.decision === 'approve' || remarks),
            'Enter reviewer remarks for changes or rejection.',
          )
          if (b.decision === 'approve')
            requireValue(!conflict(e), 'That room is already booked or pending during this time.', 409)
          const stamp = time()
          run(
            'update club_events set status=?,reviewer_faculty_id=?,reviewer_remarks=?,reviewed_at=?,updated_at=? where id=?',
            status,
            p.id,
            remarks,
            stamp,
            stamp,
            e.id,
          )
          const next = getEvent(e.id)
          trail(
            p,
            { approve: 'APPROVED', recheck: 'SENT_TO_RECHECK', reject: 'REJECTED' }[b.decision],
            'CLUB_EVENT',
            e.id,
            e,
            c,
            e,
            next,
            remarks,
          )
          alert(
            e.created_by_student_id,
            e,
            { approve: 'Published', recheck: 'Changes requested', reject: 'Rejected' }[b.decision] +
              ': ' +
              e.title +
              (remarks ? ' · ' + remarks : ''),
          )
          mirror(next, c)
          return {}
        }
      }
    }
    requireValue(false, 'Unknown clubs endpoint.', 404)
  }
  return { seed, route, profile, blocksGeneral }
}
