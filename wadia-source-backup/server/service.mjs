import { DatabaseSync } from 'node:sqlite'
import { readFileSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { randomUUID as id } from 'node:crypto'
import { createAcademics } from './academics.mjs'
import { createClubs } from './clubs.mjs'
import {
  baseIdentity,
  identityFields,
  contactFields,
  familyFields,
  healthFields,
  careerFields,
  achievementFields,
  choices,
} from '../src/sisFields.js'

const json = JSON.stringify
const parse = JSON.parse
const now = () => new Date().toISOString()
function requireValue(ok, message, status = 400) {
  if (!ok) throw Object.assign(new Error(message), { status })
}
const permitted = (ok) => requireValue(ok, 'This account cannot perform that action.', 403)
const only = (values, keys) =>
  Object.fromEntries(
    Object.entries(values || {})
      .filter(([key]) => keys.includes(key))
      .map(([k, v]) => {
        requireValue(
          typeof v === 'string' && v.length <= 4000 && (!v || !choices[k] || choices[k].includes(v)),
          'Invalid ' + k,
        )
        return [k, v.trim()]
      }),
  )

export function openService(filename) {
  if (!filename) {
    const dir = join(process.env.LOCALAPPDATA || homedir(), 'AskShree', 'EducationERP')
    mkdirSync(dir, { recursive: true })
    filename = join(dir, 'student-services.sqlite')
  }
  const db = new DatabaseSync(filename)
  db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'))
  db.exec(readFileSync(new URL('./academics.sql', import.meta.url), 'utf8'))
  db.exec(readFileSync(new URL('./clubs.sql', import.meta.url), 'utf8'))
  const all = (sql, ...args) => db.prepare(sql).all(...args)
  const one = (sql, ...args) => db.prepare(sql).get(...args)
  const run = (sql, ...args) => db.prepare(sql).run(...args)
  const person = (key) => parse(one('select data from person where id=?', key)?.data || 'null')
  const identity = (p) => ({
    ...baseIdentity(p),
    ...parse(one('select identity from profile where student_id=?', p.id)?.identity || '{}'),
  })
  const academics = createAcademics({ all, one, run, person, identity, requireValue, permitted })
  function audience(n, p) {
    const i = identity(p)
    return Object.entries(n.targets).every(([k, v]) => !v || i[k] === v)
  }
  function sync(event) {
    run('delete from event_participation where event_id=?', event.id)
    const put = (student, role, source = 'activities_module') => {
      if (person(student)?.role === 'Student')
        run('insert or ignore into event_participation values(?,?,?,?)', event.id, student, role, source)
    }
    if (event.completion?.status === 'Verified')
      for (const student of event.completion.participants || []) put(student, 'Attended')
    for (const a of all('select * from allocation where event_id=?', event.id)) {
      const d = parse(a.data)
      if (a.kind === 'PARTICIPATION_PROOF' && d.status === 'Approved') put(a.target, 'Attended', 'manual')
      if (a.kind === 'ROLE_ALLOCATION' && ['Allocated', 'Approved'].includes(d.status))
        put(a.target, d.value || 'Organizer')
    }
  }
  function audit(actor, action, kind, key, event, target, before, after, remarks, transition) {
    if (['REJECTED', 'SENT_TO_RECHECK', 'DELETED'].includes(action))
      requireValue(remarks?.trim(), 'Enter a reviewer comment or deletion reason.')
    const priorStatus = before?.status || (before == null ? 'New' : 'Recorded')
    const newStatus = after?.status || (after == null ? 'Deleted' : action === 'APPROVED' ? 'Approved' : 'Recorded')
    run(
      'insert into activity_audit values(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      id(),
      now(),
      action,
      kind,
      key,
      event.title,
      actor.id,
      actor.name,
      actor.addons?.length ? [actor.role, ...actor.addons].join(' · ') : actor.role,
      target || event.clubId || event.coordinator || '',
      event.department || '',
      event.clubId || '',
      transition || [priorStatus, newStatus].join(' → '),
      remarks || '',
      json({ before: before ?? null, after: after ?? null }),
    )
  }
  function putFile(p, f, kind) {
    requireValue(f && typeof f.base64 === 'string', 'Choose a file.')
    const bytes = Buffer.from(f.base64, 'base64')
    const pdf = bytes.subarray(0, 5).toString() === '%PDF-',
      png = bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
      jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
    requireValue(
      bytes.length <= 3 * 1024 * 1024 &&
        (['photo','club-poster'].includes(kind) ? png || jpeg : kind === 'proof' ? pdf || png || jpeg : pdf),
      'Choose a supported file up to 3 MB.',
    )
    const key = id()
    run(
      'insert into document values(?,?,?,?,?,?)',
      key,
      p.id,
      kind,
      String(f.name).slice(0, 180),
      pdf ? 'application/pdf' : png ? 'image/png' : 'image/jpeg',
      bytes,
    )
    return key
  }
  const clubs = createClubs({ all, one, run, person, identity, audit, putFile, requireValue, permitted })
  function route(method, path, b, actorId) {
    if (method === 'POST' && path === 'bootstrap') {
      // Local test workspace account picker supplies the existing roster.
      for (const p of b.accounts) {
        const prior = one('select key from service_meta where key=?', 'club-account:' + p.id) && person(p.id)
        const account = prior ? {...p, role:prior.role, addons:prior.addons, active:prior.active, department:prior.department} : p
        run('insert into person values(?,?) on conflict(id) do update set data=excluded.data', p.id, json(account))
      }
      db.exec('delete from mentor')
      for (const m of b.mentors.filter((m) => m.active))
        run('insert or ignore into mentor values(?,?)', m.studentId, m.facultyId)
      db.exec('delete from class_teacher')
      for (const course of b.courses || [])
        if (course.facultyId && person(course.facultyId)?.addons?.includes('Class Teacher'))
          for (const s of course.studentIds || [])
            if (person(s)) run('insert or ignore into class_teacher values(?,?)', s, course.facultyId)
      if (Array.isArray(b.courses)) academics.sync(b.courses)
      if (!one("select key from service_meta where key='event_import'")) {
        for (const e of b.events) {
          if (!one('select id from event where id=?', e.id)) {
            run('insert into event(id,data) values(?,?)', e.id, json(e))
            sync(e)
          }
        }
        run("insert into service_meta values('event_import')")
      }
      const events = all('select data from event where deleted=0').map((r) => parse(r.data))
      if (Array.isArray(b.clubs)) clubs.seed(b.clubs, events)
      return { events }
    }
    const p = person(actorId)
    permitted(p?.active)
    if (path.startsWith('clubs/')) return clubs.route(method, path, b, p)
    if (path.startsWith('academics/')) return academics.route(method, path, b, p)
    const admin = p.role === 'Super Admin',
      staff = p.role === 'Faculty',
      student = p.role === 'Student'
    if (path === 'cohort-summary' && method === 'GET') {
      permitted(admin)
      const groups = new Map()
      for (const row of all(
        "select p.data, s.health, s.career from person p left join profile s on s.student_id=p.id where json_extract(p.data,'$.role')='Student' and json_extract(p.data,'$.active')=1",
      )) {
        const i = identity(parse(row.data)),
          health = parse(row.health || '{}'),
          career = parse(row.career || '{}')
        const dimensions = [
          i.Department,
          i['Admission year'],
          i['Admission quota'],
          health['PwD status'],
          career['Career pathway'],
        ].map((v) => v || 'Unrecorded')
        const group = json(dimensions)
        groups.set(group, (groups.get(group) || 0) + 1)
      }
      return [...groups].map(([dimensions, count]) => [...parse(dimensions), count])
    }
    if (path.startsWith('emergency/') && method === 'GET') {
      const key = path.split('/')[1],
        target = person(key)
      permitted(
        target &&
          (admin ||
            key === p.id ||
            one(
              'select 1 from mentor where student_id=? and faculty_id=? union select 1 from class_teacher where student_id=? and faculty_id=?',
              key,
              p.id,
              key,
              p.id,
            )),
      )
      const family = parse(one('select family from profile where student_id=?', key)?.family || '{}'),
        priority = family['Emergency contact priority'] || 'Local guardian'
      return {
        priority,
        name: family[priority + ' name'] || (priority === 'Local guardian' ? target.guardianName : '') || '',
        mobile: family[priority + ' mobile'] || (priority === 'Local guardian' ? target.guardianPhone : '') || '',
        phone: identity(target)['Mobile number'] || '',
      }
    }
    if (path === 'notifications' && method === 'GET')
      return all('select * from notification where recipient=? order by created desc', p.id)
    if (path === 'notices' && method === 'GET')
      return all('select * from notice order by created desc').flatMap((row) => {
        const n = parse(row.data)
        if (
          (student && !audience(n, p)) ||
          (staff && row.author !== p.id && n.targets.Department && n.targets.Department !== p.department)
        )
          return []
        return [
          {
            ...n,
            id: row.id,
            created: row.created,
            pdf: row.pdf,
            read: !!one('select 1 from receipt where notice_id=? and student_id=?', row.id, p.id),
          },
        ]
      })
    if (path === 'notices' && method === 'POST') {
      permitted(admin || staff)
      requireValue(
        b.title?.trim() &&
          ['Academic', 'Exam', 'NBA/Survey', 'General'].includes(b.category) &&
          ['Normal', 'Pinned', 'Urgent'].includes(b.priority),
        'Choose a title, category and priority.',
      )
      const targets = only(b.targets, ['Department', 'Current year', 'Division', 'Lab sub-batch'])
      if (staff) targets.Department = p.department
      const n = {
        title: b.title.trim(),
        body: String(b.body || ''),
        category: b.category,
        priority: b.priority,
        targets,
        by: p.name,
        role: [p.role, ...p.addons].join(' · '),
      }
      run(
        'insert into notice values(?,?,?,?,?)',
        id(),
        p.id,
        json(n),
        now(),
        b.file ? putFile(p, b.file, 'pdf') : null,
      )
      return {}
    }
    if (path === 'receipt' && method === 'POST') {
      const n = one('select data from notice where id=?', b.id)
      permitted(student && n && audience(parse(n.data), p))
      if (b.read) run('insert or replace into receipt values(?,?,?)', b.id, p.id, now())
      else run('delete from receipt where notice_id=? and student_id=?', b.id, p.id)
      return {}
    }
    const [resource, key, section] = path.split('/')
    if (resource === 'file' && method === 'GET') {
      const f = one('select * from document where id=?', key)
      requireValue(f && !['study_material','club-poster','club-certificate'].includes(f.kind), 'File unavailable.', 404)
      const n = one('select data from notice where pdf=?', key)
      permitted(
        admin ||
          f.owner === p.id ||
          (n &&
            (student
              ? audience(parse(n.data), p)
              : !parse(n.data).targets.Department || parse(n.data).targets.Department === p.department)),
      )
      return { name: f.name, mime: f.mime, base64: Buffer.from(f.bytes).toString('base64') }
    }
    if (resource === 'profile') {
      const target = person(key)
      permitted(target?.role === 'Student' && (admin || key === p.id))
      run('insert or ignore into profile(student_id) values(?)', key)
      const row = one('select * from profile where student_id=?', key)
      if (method === 'GET')
        return {
          identity: identity(target),
          family: {
            'Local guardian name': target.guardianName,
            'Local guardian mobile': target.guardianPhone,
            'Permanent address': target.address,
            ...parse(row.family),
          },
          health: parse(row.health),
          career: parse(row.career),
          mentors: all('select faculty_id from mentor where student_id=?', key).map(
            (r) => person(r.faculty_id)?.name,
          ),
          achievements: all('select * from achievement where student_id=?', key).map((r) => ({
            ...parse(r.data),
            id: r.id,
            proof: r.proof,
          })),
          resumes: all(
            'select r.*,d.name from resume r join document d on d.id=r.id where student_id=? order by uploaded desc',
            key,
          ),
          events: [...clubs.profile(key), ...all(
            "select p.*,e.data from event_participation p join event e on e.id=p.event_id where student_id=? and e.deleted=0 and not exists(select 1 from club_events c where c.id=e.id) order by json_extract(e.data,'$.date') desc",
            key,
          ).map((r) => ({
            id: r.event_id,
            title: parse(r.data).title,
            date: parse(r.data).date,
            source: r.source,
            role: r.role,
          }))].sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))),
        }
      if (method === 'POST') {
        const keys = {
          identity: admin ? identityFields : contactFields,
          family: familyFields,
          health: healthFields,
          career: careerFields,
        }[section]
        if (keys) {
          const prior = parse(row[section]),
            values = only(b.values, keys)
          const updated = { ...prior, ...values }
          if (section === 'identity' && b.file) updated.photo = putFile(target, b.file, 'photo')
          if (json(updated) !== json(prior)) {
            run('update profile set ' + section + '=? where student_id=?', json(updated), key)
            if (['family', 'health'].includes(section))
              for (const m of all(
                'select faculty_id from mentor where student_id=? union select faculty_id from class_teacher where student_id=?',
                key,
                key,
              ))
                run('insert into notification values(?,?,?,?,?)', id(), m.faculty_id, key, section, now())
          }
        } else if (section === 'achievement') {
          const values = only(b.values, achievementFields)
          requireValue(
            ['Title', 'Category', 'Level', 'Date', 'Issuing authority'].every((k) => values[k]),
            'Complete the achievement details.',
          )
          if (b.id)
            requireValue(
              one('select id from achievement where id=? and student_id=?', b.id, key),
              'Achievement unavailable.',
            )
          if (b.remove) run('delete from achievement where id=? and student_id=?', b.id, key)
          else {
            const proof = b.file
              ? putFile(target, b.file, 'proof')
              : one('select proof from achievement where id=?', b.id || '')?.proof
            requireValue(proof, 'Attach certificate proof.')
            run('insert or replace into achievement values(?,?,?,?)', b.id || id(), key, json(values), proof)
          }
        } else if (section === 'resume') {
          if (b.id) {
            requireValue(one('select id from resume where id=? and student_id=?', b.id, key), 'Resume unavailable.')
            if (b.remove) {
              run('delete from resume where id=?', b.id)
              run('delete from document where id=?', b.id)
              if (!one('select id from resume where student_id=? and active=1', key))
                run('update resume set active=1 where student_id=?', key)
            } else {
              run('update resume set active=0 where student_id=?', key)
              run('update resume set active=1 where id=?', b.id)
            }
          } else {
            const count = one('select count(*) n from resume where student_id=?', key).n
            requireValue(count < 2, 'Remove one version before uploading another.')
            run('insert into resume values(?,?,?,?)', putFile(target, b.file, 'resume'), key, now(), count ? 0 : 1)
          }
        } else requireValue(false, 'Unknown section.', 404)
        return {}
      }
    }
    if (path === 'audit' && method === 'GET') {
      permitted(admin)
      return all('select * from activity_audit order by timestamp desc,rowid desc').map((r) => ({
        ...r,
        diff_snapshot: parse(r.diff_snapshot),
      }))
    }
    if (resource === 'events' && method === 'POST') {
      const oldRow = one('select * from event where id=?', key),
        old = oldRow ? parse(oldRow.data) : null
      requireValue(!oldRow?.deleted, 'Event has been deleted.', 409)
      const e = old || b.after
      permitted(!e?.clubId && !b.after?.clubId)
      requireValue(e?.title && e.id === key, 'Invalid event.')
      const hod = staff && p.addons.includes('HOD') && e.department === p.department
      const owner = [e.ownerId, e.coordinatorId].includes(p.id) || (!e.ownerId && e.owner === p.name)
      permitted(admin || hod || owner)
      if (!old && !section) {
        requireValue(b.after?.status === 'Draft' && !b.after.completion, 'Start a new event as a draft.')
        permitted(admin || (b.after.ownerId === p.id && b.after.department === p.department))
      }
      if (section === 'allocations') {
        permitted(admin || hod || (staff && owner))
        if (b.list)
          return all('select * from allocation where event_id=?', key).map((r) => ({ ...r, ...parse(r.data) }))
        const prior = b.id ? one('select * from allocation where event_id=? and id=?', key, b.id) : null
        requireValue(!b.id || prior, 'Allocation unavailable.', 409)
        const kind = prior?.kind || b.kind,
          target = prior?.target || b.target
        requireValue(
          [
            'ROLE_ALLOCATION',
            'PARTICIPATION_PROOF',
            'OD_EXEMPTION',
            'BUDGET_ALLOCATION',
            'VENUE_ALLOCATION',
          ].includes(kind) && target,
          'Choose an allocation and target.',
        )
        if (['ROLE_ALLOCATION', 'PARTICIPATION_PROOF', 'OD_EXEMPTION'].includes(kind))
          requireValue(person(target)?.role === 'Student', 'Choose a student.')
        const entity = prior?.id || id(),
          before = prior ? parse(prior.data) : null
        const action = b.action
        requireValue(
          ['CREATED', 'APPROVED', 'ALLOCATED', 'UPDATED', 'DELETED', 'REJECTED', 'SENT_TO_RECHECK'].includes(action),
          'Invalid action.',
        )
        if (b.id && b.expected)
          requireValue(json(b.expected) === prior.data, 'This allocation changed. Reopen it before editing.', 409)
        requireValue(
          prior || ['CREATED', 'APPROVED', 'ALLOCATED'].includes(action),
          'Create the allocation before recording this decision.',
        )
        if (kind === 'BUDGET_ALLOCATION' && action !== 'DELETED')
          requireValue(
            String(b.value ?? '').trim() && Number.isFinite(Number(b.value)) && Number(b.value) >= 0,
            'Enter a non-negative budget amount.',
          )
        const status = {
          CREATED: 'Pending',
          APPROVED: 'Approved',
          ALLOCATED: 'Allocated',
          REJECTED: 'Rejected',
          SENT_TO_RECHECK: 'Sent to recheck',
          UPDATED: before?.status || 'Pending',
        }[action]
        const after = action === 'DELETED' ? null : { value: String(b.value || ''), status, target }
        audit(p, action, kind, entity, e, person(target)?.rollNumber || target, before, after, b.reason)
        if (after) run('insert or replace into allocation values(?,?,?,?,?)', entity, key, kind, target, json(after))
        else run('delete from allocation where id=?', entity)
        sync(e)
        return {}
      }
      requireValue(json(b.before ?? null) === json(old), 'The event changed. Reload before editing.', 409)
      const next = b.after,
        decision = next?.reviews?.at(-1),
        review = next?.completion?.reviews?.at(-1)
      if(next && ['date','start','end','venue','roomNumber','status','scheduleState'].some(key=>next[key]!==old?.[key]))
        requireValue(!clubs.blocksGeneral(next),'That room is already booked or pending for a club event.',409)
      let action = !next
        ? 'DELETED'
        : !old
          ? 'CREATED'
          : old.status !== next.status
            ? {
                Rejected: 'REJECTED',
                Draft: decision?.decision === 'Return' ? 'SENT_TO_RECHECK' : 'UPDATED',
                Approved: 'APPROVED',
                'HOD approved': 'APPROVED',
                'IQAC approved': 'APPROVED',
              }[next.status] || 'UPDATED'
            : 'UPDATED'
      let transition
      if (next && old?.completion?.status !== next.completion?.status) {
        transition = [old?.completion?.status || 'New report', next.completion?.status || 'Removed'].join(' → ')
        action = { Verified: 'APPROVED', Returned: 'SENT_TO_RECHECK' }[next.completion?.status] || action
      }
      if (
        next &&
        old &&
        next.status !== old.status &&
        ['Approved', 'HOD approved', 'IQAC approved'].includes(next.status)
      ) {
        const stage = {
          'HOD approved': ['Submitted', 'HOD'],
          'IQAC approved': ['HOD approved', 'IQAC'],
          Approved: ['IQAC approved', 'Principal'],
        }[next.status]
        permitted(
          old.status === stage[0] && (stage[1] === 'HOD' ? admin || hod : admin && p.addons.includes(stage[1])),
        )
      }
      if (
        ['APPROVED', 'REJECTED', 'SENT_TO_RECHECK'].includes(action) ||
        (review && review.date !== old?.completion?.reviews?.at(-1)?.date)
      )
        permitted(admin || hod)
      const reason =
        b.reason ||
        (next && review?.date !== old?.completion?.reviews?.at(-1)?.date
          ? review?.comment
          : next && decision?.date !== old?.reviews?.at(-1)?.date
            ? decision?.reason
            : '') ||
        ''
      audit(p, action, 'EVENT', key, e, '', old, next, reason, transition)
      if (next) {
        requireValue(next.id === key && next.title, 'Invalid event.')
        run(
          'insert into event(id,data) values(?,?) on conflict(id) do update set data=excluded.data',
          key,
          json(next),
        )
        for (const [field, kind] of [
          ['budget', 'BUDGET_ALLOCATION'],
          ['venue', 'VENUE_ALLOCATION'],
          ['coordinatorId', 'ROLE_ALLOCATION'],
        ])
          if (next[field] !== old?.[field] || (action === 'APPROVED' && next[field] != null))
            audit(
              p,
              action === 'APPROVED' ? 'APPROVED' : old ? 'UPDATED' : 'ALLOCATED',
              kind,
              key + '/' + field,
              next,
              next.coordinator,
              old?.[field],
              next[field],
              reason,
            )
        const prev = old?.completion,
          curr = next.completion
        for (const s of new Set([...(prev?.participants || []), ...(curr?.participants || [])])) {
          const a = prev?.participants?.includes(s) ? prev.status : null,
            z = curr?.participants?.includes(s) ? curr.status : null
          if (a !== z)
            audit(
              p,
              !z ? 'DELETED' : z === 'Verified' ? 'APPROVED' : z === 'Returned' ? 'SENT_TO_RECHECK' : 'CREATED',
              'PARTICIPATION_PROOF',
              key + '/' + s,
              next,
              person(s)?.rollNumber || s,
              a,
              z,
              reason || curr?.participantChangeReason,
              [a || 'New', z || 'Deleted'].join(' → '),
            )
        }
        sync(next)
      } else {
        permitted(admin || hod)
        for (const a of all('select * from allocation where event_id=?', key))
          audit(p, 'DELETED', a.kind, a.id, e, person(a.target)?.rollNumber || a.target, parse(a.data), null, reason)
        for (const s of e.completion?.participants || [])
          audit(
            p,
            'DELETED',
            'PARTICIPATION_PROOF',
            key + '/' + s,
            e,
            person(s)?.rollNumber || s,
            e.completion.status,
            null,
            reason,
          )
        for (const [field, kind] of [
          ['budget', 'BUDGET_ALLOCATION'],
          ['venue', 'VENUE_ALLOCATION'],
          ['coordinatorId', 'ROLE_ALLOCATION'],
        ])
          if (e[field] != null) audit(p, 'DELETED', kind, key + '/' + field, e, e.coordinator, e[field], null, reason)
        run('delete from allocation where event_id=?', key)
        run('update event set deleted=1 where id=?', key)
        run('delete from event_participation where event_id=?', key)
      }
      return {}
    }
    requireValue(false, 'Unknown endpoint.', 404)
  }
  return {
    db,
    request(method, path, body, actor) {
      db.exec('BEGIN IMMEDIATE')
      try {
        const result = route(method, path, body, actor)
        db.exec('COMMIT')
        return result
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    },
  }
}
