import test from 'node:test'
import assert from 'node:assert/strict'
import { openService } from '../server/service.mjs'
const accounts = [
  ['a', 'Super Admin'],
  ['s', 'Student'],
  ['other', 'Student'],
  ['f', 'Faculty'],
].map(([id, role]) => ({
  id,
  name: id,
  role,
  active: true,
  department: id === 'other' ? 'Law' : 'Engineering',
  year: 'Year 1',
  cohort: 'Year 1 · A',
  addons: id === 'f' ? ['Class Teacher'] : [],
}))
function setup(t) {
  const srv = openService(':memory:')
  t.after(() => srv.db.close())
  const call = (account, path, body) => srv.request(body === undefined ? 'GET' : 'POST', path, body || {}, account)
  call('', 'bootstrap', { accounts, mentors: [{ studentId: 's', facultyId: 'f', active: true }], events: [] })
  return { call, db: srv.db }
}
test('targeted notices, receipts and private PDF access', (t) => {
  const { call } = setup(t)
  call('f', 'notices', {
    title: 'Lab assignment',
    category: 'Academic',
    priority: 'Urgent',
    targets: { 'Current year': 'FE', Division: 'A' },
    file: { name: 'brief.pdf', base64: Buffer.from('%PDF-example').toString('base64') },
  })
  const [n] = call('s', 'notices')
  assert.equal(n.by, 'f')
  assert.equal(n.read, false)
  assert.equal(call('other', 'notices').length, 0)
  assert.throws(() => call('other', 'file/' + n.pdf))
  assert.equal(call('s', 'file/' + n.pdf).mime, 'application/pdf')
  call('s', 'receipt', { id: n.id, read: true })
  assert.equal(call('s', 'notices')[0].read, true)
  assert.throws(() => call('other', 'receipt', { id: n.id, read: true }))
})
test('SIS ownership, mentor contacts and notifications, two resume limit and active default', (t) => {
  const { call } = setup(t)
  assert.throws(() => call('other', 'profile/s'))
  call('s', 'profile/s/identity', { values: { PRN: 'forged', 'Mobile number': '12345' } })
  assert.equal(call('s', 'profile/s').identity.PRN, undefined)
  call('a', 'profile/s/identity', { values: { PRN: 'P0001' } })
  call('s', 'profile/s/family', {
    values: { 'Emergency contact priority': 'Mother', 'Mother name': 'Example', 'Mother mobile': '123' },
  })
  assert.equal(call('f', 'emergency/s').name, 'Example')
  call('s', 'profile/s/health', { values: { 'Blood group': 'A+' } })
  assert.equal(call('f', 'notifications').length, 2)
  assert.throws(() => call('f', 'profile/s'))
  const file = { name: 'resume.pdf', base64: Buffer.from('%PDF-example').toString('base64') }
  call('s', 'profile/s/resume', { file })
  call('s', 'profile/s/resume', { file })
  assert.throws(() => call('s', 'profile/s/resume', { file }))
  const resumes = call('s', 'profile/s').resumes
  const second = resumes.find((r) => !r.active)
  call('s', 'profile/s/resume', { id: second.id })
  assert.equal(call('s', 'profile/s').resumes.find((r) => r.active).id, second.id)
  call('s', 'profile/s/resume', { id: second.id, remove: true })
  assert.equal(call('s', 'profile/s').resumes[0].active, 1)
})
test('atomic lifecycle, participation sync, revocation, stale edits and immutable audit', (t) => {
  const { call, db } = setup(t)
  const event = {
    id: 'e',
    title: 'Workshop',
    status: 'Draft',
    ownerId: 'f',
    department: 'Engineering',
    budget: 500,
    venue: 'Lab',
  }
  call('f', 'events/e', { after: event })
  assert.throws(() => call('s', 'audit'))
  const path = 'events/e/allocations'
  call('f', path, { kind: 'PARTICIPATION_PROOF', target: 's', action: 'APPROVED', value: 'Attendance confirmed' })
  assert.equal(call('s', 'profile/s').events.length, 1)
  const [proof] = call('f', path, { list: true }),
    n = call('a', 'audit').length
  assert.throws(() => call('f', path, { id: proof.id, action: 'DELETED' }))
  assert.equal(call('a', 'audit').length, n)
  call('f', path, { id: proof.id, action: 'DELETED', reason: 'Wrong student' })
  assert.equal(call('s', 'profile/s').events.length, 0)
  assert.throws(() => call('a', 'events/e', { before: {}, after: event }))
  call('a', 'events/e', { before: event, after: null, reason: 'Duplicate' })
  assert.equal(call('a', 'audit').filter((r) => r.entity_type === 'EVENT')[0].diff_snapshot.before.title, 'Workshop')
  assert.throws(() => db.exec("update activity_audit set entity_title='x'"), /append-only/)
  assert.throws(() => db.exec('delete from activity_audit'), /append-only/)
  assert.throws(
    () => db.exec('insert or replace into activity_audit select * from activity_audit limit 1'),
    /append-only/,
  )
})
