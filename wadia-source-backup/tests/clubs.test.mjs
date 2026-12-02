import test from 'node:test'
import assert from 'node:assert/strict'
import { openService } from '../server/service.mjs'

const account = (id, role, department, addons = [], prn) => ({
  id,
  name: id,
  role,
  department,
  addons,
  prn,
  active: true,
})
const records = [
  account('admin', 'Super Admin', '', ['IQAC', 'Principal']),
  account('maker', 'Student', 'Engineering', ['Club Authority'], 'ENG001'),
  account('student', 'Student', 'Engineering', [], 'ENG002'),
  account('other', 'Student', 'Business', ['Club Authority'], 'BUS001'),
  account('teacher', 'Faculty', 'Engineering'),
  account('reviewer', 'Faculty', 'Business'),
  account('hod', 'Faculty', 'Engineering', ['HOD']),
  account('outside', 'Faculty', 'Business', ['HOD']),
]
const clubs = [
  { id: 'club-a', name: 'Robotics', department: 'Engineering', ownerId: 'maker' },
  { id: 'club-b', name: 'Design', department: 'Business', ownerId: 'other' },
]
function setup(t) {
  const { request, db } = openService(':memory:')
  t.after(() => db.close())
  const call = (id, path, body) => request(body === undefined ? 'GET' : 'POST', path, body ?? {}, id)
  call('', 'bootstrap', { accounts: records, mentors: [], courses: [], clubs, events: [] })
  const assign = (id, clubIds) =>
    call('admin', 'clubs/accounts/' + id, {
      account: { ...records.find((p) => p.id === id), addons: ['Faculty Coordinator'] },
      clubIds,
    })
  assign('teacher', ['club-a'])
  assign('reviewer', ['club-b'])
  return { call, db, assign }
}
const proposal = (title, day = '2099-02-03') => ({
  title,
  event_date: day,
  start_time: '10:00',
  end_time: '11:30',
  venue_name: 'Main wing',
  room_number: 'R-101',
  short_description: 'An event summary',
  full_description: 'An event description',
  expected_participants: 20,
  submit: true,
})
const path = (id, action) => 'clubs/events/' + id + '/' + action

test('only admins and departmental HODs can create clubs', (t) => {
  const { call } = setup(t)
  const club = { name: 'Embedded Systems Club', short_code: 'ESC' }
  for (const actor of ['student', 'maker', 'teacher']) {
    assert.equal(call(actor, 'clubs/overview').can_create_club, false)
    assert.throws(() => call(actor, 'clubs/catalog', club), { status: 403 })
  }
  assert.equal(call('hod', 'clubs/overview').can_create_club, true)
  assert.throws(() => call('hod', 'clubs/catalog', { ...club, department: 'Business' }), { status: 403 })
  assert.equal(call('hod', 'clubs/catalog', club).department, 'Engineering')
  assert.equal(call('admin', 'clubs/overview').can_create_club, true)
  assert.equal(call('admin', 'clubs/catalog', { ...club, name: 'Campus Makers', short_code: 'CM' }).department, null)
})

test('student maker and faculty checker are club scoped, pending holds prevent room races, and public registration follows publication', (t) => {
  const { call, db, assign } = setup(t)
  const a = call('maker', 'clubs/proposals/club-a', proposal('Robotics workshop'))
  assert.equal(a.status, 'PENDING_APPROVAL')
  const general = {
    id: 'general-room',
    title: 'General activity',
    status: 'Draft',
    ownerId: 'admin',
    date: a.event_date,
    start: a.start_time,
    end: a.end_time,
    venue: a.room_number,
  }
  call('admin', 'events/general-room', { after: general })
  assert.throws(
    () => call('admin', 'events/general-room', { before: general, after: { ...general, status: 'Submitted' } }),
    { status: 409 },
  )
  assert.throws(() => call('other', 'clubs/proposals/club-b', proposal('Design workshop')), { status: 409 })
  assert.throws(() => call('student', 'clubs/proposals/club-a', proposal('Invalid proposal')), { status: 403 })
  assert.throws(() => call('maker', path(a.id, 'review'), { decision: 'approve' }), { status: 403 })
  assert.throws(() => call('reviewer', path(a.id, 'review'), { decision: 'approve' }), { status: 403 })
  assert.throws(() => call('outside', path(a.id, 'review'), { decision: 'approve' }), { status: 403 })
  assert.deepEqual(call('student', 'clubs/overview').events, [])
  assert.equal(call('teacher', 'clubs/overview').alerts.length, 1)
  assert.equal(call('teacher', 'clubs/calendar/2099-02-01/2099-02-07').length, 1)
  assert.deepEqual(call('student', 'clubs/calendar/2099-02-01/2099-02-07'), [])
  assert.throws(() => call('teacher', path(a.id, 'review'), { decision: 'recheck' }), { status: 400 })
  call('teacher', path(a.id, 'review'), { decision: 'recheck', remarks: 'Change the timing.' })
  assert.match(call('maker', 'clubs/overview').alerts[0].message, /Change the timing/)
  call('maker', path(a.id, 'edit'), { ...proposal(a.title), start_time: '12:30', end_time: '14:30' })
  call('hod', path(a.id, 'review'), { decision: 'approve' })
  assert.equal(call('student', 'clubs/overview').events[0].status, 'APPROVED_PUBLISHED')
  call('student', path(a.id, 'register'), { register: true })
  assert.equal(call('student', 'clubs/overview').events[0].registered, true)
  assert.throws(() => call('teacher', 'events/' + a.id, { after: { status: 'Draft' } }), { status: 403 })
  assign('teacher', ['club-a', 'club-b'])
  assert.equal(call('teacher', 'clubs/overview').clubs.length, 2)
  const journal = call('admin', 'audit')
  assert.ok(journal.some((row) => row.entity_type === 'CLUB_MEMBERSHIP' && row.action_type === 'ALLOCATED'))
  assert.ok(
    journal.some(
      (row) =>
        row.entity_type === 'CLUB_EVENT' &&
        row.action_type === 'SENT_TO_RECHECK' &&
        row.remarks_or_reason === 'Change the timing.',
    ),
  )
  assert.throws(() => db.exec('delete from activity_audit'), /append-only/)
})

test('PRN preview verifies the SIS match, saves atomically and projects present rows and certificates into the profile', (t) => {
  const { call, db } = setup(t)
  const a = call('maker', 'clubs/proposals/club-a', proposal('Past event', '2020-01-04'))
  call('teacher', path(a.id, 'review'), { decision: 'approve' })
  const valid = { prn: ' eng002 ', role: 'VOLUNTEER', status: 'PRESENT' }
  const invalid = { prn: 'NO-SUCH-PRN', role: 'ATTENDEE', status: 'PRESENT' }
  assert.throws(() => call('reviewer', path(a.id, 'attendance'), { rows: [valid] }), { status: 403 })
  assert.equal(
    call('maker', path(a.id, 'attendance-preview'), { rows: [valid, invalid] })[1].issue,
    'PRN does not match a unique active SIS student.',
  )
  assert.throws(() => call('maker', path(a.id, 'attendance'), { rows: [valid, invalid] }), { status: 400 })
  assert.equal(db.prepare('select count(*) n from event_attendances').get().n, 0)
  call('maker', path(a.id, 'attendance'), { rows: [valid, { prn: 'ENG001', role: 'ORGANIZER', status: 'ABSENT' }] })
  assert.deepEqual(call('maker', 'profile/maker').events, [])
  assert.equal(call('student', 'profile/student').events[0].role, 'VOLUNTEER')
  call('maker', path(a.id, 'certificates'), {
    items: [
      { prn: 'ENG002', file: { name: 'ENG002.pdf', base64: Buffer.from('%PDF-1.4\n%%EOF\n').toString('base64') } },
    ],
  })
  assert.equal(call('student', 'profile/student').events[0].certificate, true)
  assert.equal(call('student', path(a.id, 'certificate-file/student')).file.mime, 'application/pdf')
  assert.throws(() => call('other', path(a.id, 'certificate-file/student')), { status: 403 })
  const row = call('maker', path(a.id, 'attendance')).find((r) => r.student_id === 'student')
  assert.throws(() => call('teacher', path(a.id, 'attendance-delete'), { id: row.id }), { status: 400 })
  call('teacher', path(a.id, 'attendance-delete'), { id: row.id, reason: 'Duplicate import' })
  assert.deepEqual(call('student', 'profile/student').events, [])
  assert.ok(
    call('admin', 'audit').some(
      (r) =>
        r.entity_type === 'EVENT_ATTENDANCE' && r.action_type === 'DELETED' && r.target_user_or_club === 'ENG002',
    ),
  )
})
