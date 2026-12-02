import test from 'node:test'
import assert from 'node:assert/strict'
import XLSX from 'xlsx'
import { openService } from '../server/service.mjs'

const { CFB } = XLSX

const account = (id, role, department = 'Engineering', addons = []) => ({ id, name: id, role, department, addons, active: true })
const accounts = [
  account('a1', 'Student'), account('a2', 'Student'), account('b', 'Student'),
  account('dropped', 'Student'), account('lab', 'Faculty'), account('other', 'Faculty'),
  account('hod', 'Faculty', 'Engineering', ['HOD']), account('outsider', 'Faculty', 'Business', ['HOD']),
]
const subject = {
  id: 'CS301', title: 'CS301 · Design laboratory', department: 'Engineering', semester: 3, course_type: 'LAB',
  credits: 2, practical_hours: 4,
  enrollments: [
    { student_id: 'a1', division: 'A', lab_batch: 'A1' },
    { student_id: 'a2', division: 'A', lab_batch: 'A2' },
    { student_id: 'b', division: 'B' },
    { student_id: 'dropped', division: 'A', lab_batch: 'A1', status: 'DROPPED' },
  ],
  allocations: [
    { faculty_id: 'lab', division: 'A', lab_batch: 'A1', role: 'LAB_ASSISTANT' },
    { faculty_id: 'other', division: 'B' },
  ],
}
const path = 'academics/subjects/CS301/materials'
const payload = (name, bytes, mime) => ({ name, mime, base64: Buffer.from(bytes).toString('base64') })
const pdf = payload('Lab handout.pdf', '%PDF-1.4\n%%EOF\n', 'application/pdf')
const input = file => ({ title: 'Lab handout', unit_number: 2, category: 'LAB_MANUAL', target_divisions: ['A'], file })
function setup(t) {
  const { db, request } = openService(':memory:')
  t.after(() => db.close())
  const call = (actor, url, body) => request(body === undefined ? 'GET' : 'POST', url, body ?? {}, actor)
  call('', 'bootstrap', { accounts, mentors: [], courses: [subject], events: [] })
  return { call, db }
}
const material = (id, action) => 'academics/materials/' + id + '/' + action
const forbidden = { status: 403 }

test('study materials enforce active term, department, division and practical batch on every operation', t => {
  const { call, db } = setup(t)
  const all = who => call(who, 'academics/subjects').subjects
  assert.deepEqual(all('lab')[0].uploadDivisions, ['A'])
  assert.deepEqual(all('a1')[0].faculty, ['lab'])
  assert.deepEqual(all('a2')[0].faculty, [])
  assert.deepEqual(all('dropped'), [])
  assert.throws(() => call('dropped', path), forbidden)
  assert.throws(() => call('outsider', path), forbidden)
  assert.throws(() => call('other', path, input(pdf)), forbidden)
  assert.throws(() => call('a1', path, input(pdf)), forbidden)
  const { id } = call('lab', path, { ...input(pdf), is_published: false })
  assert.equal(all('a1')[0].materialCount, 0)
  assert.throws(() => call('a1', material(id, 'download')), forbidden)
  assert.equal(call('other', path).length, 0)
  assert.throws(() => call('other', material(id, 'edit'), input(pdf)), forbidden)

  call('hod', material(id, 'edit'), { ...input(pdf), is_published: true })
  assert.equal(all('a1')[0].materialCount, 1)
  assert.equal(all('a2')[0].materialCount, 0)
  assert.equal(call('b', path).length, 0)
  assert.throws(() => call('a2', material(id, 'preview')), forbidden)
  assert.throws(() => call('a2', material(id, 'bookmark'), { bookmark: true }), forbidden)
  const stored = db.prepare('select document_id from study_materials where id=?').get(id)
  assert.throws(() => call('lab', 'file/' + stored.document_id), { status: 404 })
  call('a1', material(id, 'bookmark'), { bookmark: true })
  assert.equal(call('a1', path)[0].is_bookmarked, 1)
  assert.equal(call('a1', material(id, 'preview')).file.mime, 'application/pdf')
  call('a1', material(id, 'preview'))
  call('a1', material(id, 'download'))
  assert.equal(call('lab', path)[0].view_count, 1)
  assert.equal(call('lab', path)[0].download_count, 1)
  assert.equal(call('a1', path)[0].is_viewed, 1)
  call('hod', material(id, 'delete'), {})
  assert.equal(call('a1', path).length, 0)
  assert.ok(db.prepare('select deleted_at from study_materials where id=?').get(id).deleted_at)

  call('', 'bootstrap', { accounts, mentors: [], courses: [{ ...subject, allocations: [] }], events: [] })
  assert.deepEqual(all('lab'), [])
  assert.throws(() => call('lab', path, input(pdf)), forbidden)
})

test('upload validates extensions, media type and document contents, and previews PowerPoint locally', t => {
  const { call } = setup(t)
  assert.throws(() => call('lab', path, input({ ...pdf, name: 'bad.exe' })), { status: 400 })
  assert.throws(() => call('lab', path, input({ ...pdf, name: 'bad.pptx' })), { status: 400 })
  assert.throws(() => call('lab', path, input(payload('fake.pptx', 'not a presentation', ''))), { status: 400 })
  assert.throws(() => call('lab', path, input({ ...pdf, base64: 'A'.repeat(35 * 1024 * 1024) })), { status: 413 })

  const modern = CFB.utils.cfb_new()
  CFB.utils.cfb_add(modern, '[Content_Types].xml', Buffer.from('<Types>application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml</Types>'))
  CFB.utils.cfb_add(modern, 'ppt/presentation.xml', Buffer.from('<presentation/>'))
  CFB.utils.cfb_add(modern, 'ppt/slides/slide1.xml', Buffer.from('<slide><p><t>Design load</t></p></slide>'))
  const pptx = payload('Design.pptx', CFB.write(modern, { fileType: 'zip', type: 'buffer' }), '')
  const first = call('lab', path, input(pptx)).id
  assert.match(call('a1', material(first, 'preview')).slides[0], /Design load/)

  const text = Buffer.from('Load test', 'utf16le')
  const records = Buffer.alloc(16 + text.length)
  records[0] = 15
  records.writeUInt16LE(1006, 2)
  records.writeUInt32LE(8 + text.length, 4)
  records.writeUInt16LE(4000, 10)
  records.writeUInt32LE(text.length, 12)
  text.copy(records, 16)
  const legacy = CFB.utils.cfb_new()
  CFB.utils.cfb_add(legacy, 'PowerPoint Document', records)
  const ppt = payload('Design.ppt', CFB.write(legacy, { type: 'buffer' }), 'application/vnd.ms-powerpoint')
  const second = call('lab', path, input(ppt)).id
  assert.deepEqual(call('a1', material(second, 'preview')).slides, [['Load test']])
})
