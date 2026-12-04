import { useEffect, useState } from 'react'
import { Panel } from './AcademicWorkspace'
import { Action, Field, OperationForm } from './OperationsUI'
import { exportReport } from './academicExports'
import { service } from './educationServices'
import { Feedback, useRecords } from './StudentServices'
import { WadiaSectionLoader } from './WadiaLoaders'

const kinds = [
  'EVENT',
  'PARTICIPATION_PROOF',
  'ROLE_ALLOCATION',
  'BUDGET_ALLOCATION',
  'VENUE_ALLOCATION',
  'OD_EXEMPTION',
]
const actions = ['CREATED', 'APPROVED', 'SENT_TO_RECHECK', 'REJECTED', 'ALLOCATED', 'UPDATED', 'DELETED']
const label = (v) => String(v ?? '').replaceAll('_', ' ').toLowerCase()
const fmtDate = (v) => new Date(v).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
export function ActivityAudit({ account }) {
  const { data: response, error, pending } = useRecords(account, 'audit', true)
  const data = Array.isArray(response) ? response : []
  const [filter, set] = useState({
      range: 'All dates',
      actor: '',
      kind: '',
      dept: '',
      club: '',
      search: '',
      actions: [],
      from: '',
      to: '',
    }),
    [open, expand] = useState(''),
    [message, setMessage] = useState('')
  const change = (key, value) => set({ ...filter, [key]: value })
  const today = fmtDate(Date.now()),
    week = fmtDate(Date.now() - 6 * 86400000)
  const semesterStart = today.slice(0, 4) + (Number(today.slice(5, 7)) <= 6 ? '-01-01' : '-07-01')
  const rows = data.filter((r) => {
    const d = fmtDate(r.timestamp)
    return (
      (!filter.actor || r.actor_id === filter.actor) &&
      (!filter.kind || r.entity_type === filter.kind) &&
      (!filter.dept || r.department === filter.dept) &&
      (!filter.club || r.club === filter.club) &&
      (!filter.actions.length || filter.actions.includes(r.action_type)) &&
      [r.entity_title, r.target_user_or_club, r.audit_id]
        .join(' ')
        .toLowerCase()
        .includes(filter.search.toLowerCase()) &&
      (filter.range !== 'Today' || d === today) &&
      (filter.range !== 'Last 7 days' || (d >= week && d <= today)) &&
      (filter.range !== 'Semester' || (d >= semesterStart && d <= today)) &&
      (filter.range !== 'Custom' ||
        ((!filter.from || Date.parse(r.timestamp) >= Date.parse(filter.from + ':00+05:30')) &&
          (!filter.to || Date.parse(r.timestamp) < Date.parse(filter.to + ':00+05:30') + 60000)))
    )
  })
  async function download(format) {
    try {
      const fields = [
        'audit_id',
        'timestamp',
        'action_type',
        'entity_type',
        'entity_id',
        'entity_title',
        'actor_id',
        'actor_name',
        'actor_role',
        'target_user_or_club',
        'department',
        'club',
        'status_transition',
        'remarks_or_reason',
        'diff_snapshot',
      ]
      const values = rows.map((r) => fields.map((k) => (k === 'diff_snapshot' ? JSON.stringify(r[k]) : r[k])))
      await exportReport(
        format,
        'Activities audit ' + new Date().toISOString(),
        format === 'CSV' ? fields : ['Audit entry', 'Details'],
        format === 'CSV' ? values : values.flatMap((r, i) => r.map((v, j) => [i + 1 + ' · ' + fields[j], v])),
        ['Filtered entries ' + rows.length, 'Asia/Kolkata · ' + filter.range],
      )
    } catch (e) {
      setMessage(e.message)
    }
  }
  return (
    <Panel
      title="Activities audit log"
      subtitle="Chronological record of event reviews, participation and allocations"
    >
      <div className="sis-fields">
        <Field
          name="search"
          label="Event, roll number or audit ID"
          value={filter.search}
          onChange={(e) => change('search', e.target.value)}
          required={false}
        />
        <Field
          name="range"
          label="Date range (IST)"
          choices={['All dates', 'Today', 'Last 7 days', 'Semester', 'Custom']}
          value={filter.range}
          onChange={(e) => change('range', e.target.value)}
        />
        {filter.range === 'Semester' && (
          <small>
            Reporting semester · {semesterStart} through {today}
          </small>
        )}
        {filter.range === 'Custom' &&
          ['from', 'to'].map((k) => (
            <Field
              key={k}
              name={k}
              label={k}
              type="datetime-local"
              value={filter[k]}
              onChange={(e) => change(k, e.target.value)}
              required={false}
            />
          ))}
        {[
          ['actor', 'Actor', [...new Map(data.map((r) => [r.actor_id, r.actor_name])).entries()]],
          ['kind', 'Entity', [...kinds, 'CLUB', 'CLUB_EVENT', 'CLUB_MEMBERSHIP', 'EVENT_ATTENDANCE', 'EVENT_CERTIFICATE']],
          ['dept', 'Department', [...new Set(data.map((r) => r.department).filter(Boolean))]],
          ['club', 'Club', [...new Set(data.map((r) => r.club).filter(Boolean))]],
        ].map(([k, title, items]) => (
          <Field
            key={k}
            label={title}
            name={k}
            value={filter[k]}
            choices={[['', 'All'], ...items]}
            required={false}
            onChange={(e) => change(k, e.target.value)}
          />
        ))}
      </div>
      <fieldset className="sis-actions">
        <legend>Action types</legend>
        {actions.map((a) => (
          <label key={a}>
            <input
              type="checkbox"
              checked={filter.actions.includes(a)}
              onChange={(e) =>
                change('actions', e.target.checked ? [...filter.actions, a] : filter.actions.filter((v) => v !== a))
              }
            />
            {label(a)}
          </label>
        ))}
      </fieldset>
      <div className="sis-controls">
        {!pending && <b>{rows.length} entries</b>}
        {!pending &&
          ['CSV', 'PDF'].map((f) => (
            <Action key={f} onClick={() => download(f)}>
              Export {f}
            </Action>
          ))}
      </div>
      <Feedback message={message || error} />
      <div className="sis-scroll wadia-section-space">
        {pending ? (
          <WadiaSectionLoader message="Loading activities audit" />
        ) : (
          <table>
            <thead>
              <tr>
                {['Time (UTC)', 'Action', 'Event / entity', 'Actor', 'Target', 'Transition'].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <AuditRow
                  key={r.audit_id}
                  r={r}
                  open={open === r.audit_id}
                  toggle={() => expand(open === r.audit_id ? '' : r.audit_id)}
                />
              ))}
            </tbody>
          </table>
        )}
      </div>
    </Panel>
  )
}
function AuditRow({ r, open, toggle }) {
  return (
    <>
      <tr>
        <td>{r.timestamp}</td>
        <td>{label(r.action_type)}</td>
        <td>
          <button className="button button-outline" aria-expanded={open} onClick={toggle}>
            {r.entity_title}
          </button>
          <small>{label(r.entity_type)}</small>
        </td>
        <td>{r.actor_name}</td>
        <td>{r.target_user_or_club}</td>
        <td>{r.status_transition}</td>
      </tr>
      {open && (
        <tr>
          <td colSpan="6">
            <b>{r.audit_id}</b>
            <p>
              {r.actor_role} · {r.remarks_or_reason || 'No remarks recorded'}
            </p>
            <pre>{JSON.stringify(r.diff_snapshot, null, 2)}</pre>
          </td>
        </tr>
      )}
    </>
  )
}
export function EventAllocations({ account, event, campus, onDelete }) {
  const [items, setItems] = useState(null),
    [edit, setEdit] = useState(null),
    [kind, setKind] = useState(kinds[1]),
    [message, setMessage] = useState(''),
    [deleteEvent, confirm] = useState(false)
  const path = 'events/' + event.id + '/allocations'
  useEffect(() => {
    let active = true
    service(account, path, { list: true })
      .then((v) => active && setItems(v))
      .catch((e) => active && setMessage(e.message))
    return () => {
      active = false
    }
  }, [path, account.id])
  const students = campus.accounts.filter((p) => p.role === 'Student' && p.active)
  const studentTarget = ['PARTICIPATION_PROOF', 'OD_EXEMPTION', 'ROLE_ALLOCATION'].includes(kind)
  return (
    <section>
      <h3>Participation, OD and allocations</h3>
      <Feedback message={message} />
      {!items && !message && <WadiaSectionLoader height="6rem" message="Loading event allocations" />}
      {items?.map((a) => (
        <p key={a.id}>
          <Action
            onClick={() => {
              setEdit(a)
              setKind(a.kind)
            }}
          >
            {label(a.kind)} · {campus.accounts.find((p) => p.id === a.target)?.name || a.target}
          </Action>{' '}
          {a.value} · {a.status}
        </p>
      ))}
      {!edit ? (
        <Action
          onClick={() => {
            setEdit({})
            setKind(kinds[1])
          }}
        >
          Add allocation or participation
        </Action>
      ) : (
        <OperationForm
          key={edit.id || 'new'}
          close={() => setEdit(null)}
          onSave={async (fields) => {
            if (
              kind === 'BUDGET_ALLOCATION' &&
              (!fields.value.trim() || Number(fields.value) < 0 || !Number.isFinite(Number(fields.value)))
            )
              throw new Error('Enter a valid non-negative amount.')
            await service(account, path, {
              ...fields,
              kind,
              id: edit.id,
              expected: edit.id ? JSON.parse(edit.data) : undefined,
              target: edit.target || fields.target,
            })
            setItems(await service(account, path, { list: true }))
            setEdit(null)
          }}
        >
          <Field
            label="Entity"
            name="kind"
            choices={kinds.slice(1)}
            value={kind}
            disabled={!!edit.id}
            onChange={(e) => setKind(e.target.value)}
          />
          <Field
            name="target"
            label={studentTarget ? 'Student' : 'Affected club / coordinator'}
            defaultValue={edit.target}
            disabled={!!edit.id}
            choices={studentTarget ? students.map((p) => [p.id, p.name + ' · ' + (p.rollNumber || p.id)]) : undefined}
          />
          <Field
            name="value"
            label={kind === 'BUDGET_ALLOCATION' ? 'Budget (INR)' : 'Role, venue or allocation details'}
            defaultValue={edit.value}
          />
          <Field
            name="action"
            label="Decision"
            choices={
              edit.id
                ? [
                    'UPDATED',
                    'APPROVED',
                    'REJECTED',
                    'SENT_TO_RECHECK',
                    'DELETED',
                    ...(kind === 'OD_EXEMPTION' ? ['ALLOCATED'] : []),
                  ]
                : ['CREATED', ...(kind === 'PARTICIPATION_PROOF' ? ['APPROVED'] : ['ALLOCATED'])]
            }
          />
          <Field name="reason" label="Reviewer remarks / revocation reason" required={false} />
        </OperationForm>
      )}
      {(account.role === 'Super Admin' ||
        (account.addons.includes('HOD') && event.department === account.department)) &&
        (deleteEvent ? (
          <OperationForm
            close={() => confirm(false)}
            submit="Confirm event deletion"
            onSave={(f) => onDelete(f.reason)}
          >
            <Field name="reason" label="Reason for deleting this event" />
          </OperationForm>
        ) : (
          <Action onClick={() => confirm(true)}>Delete event…</Action>
        ))}
    </section>
  )
}
