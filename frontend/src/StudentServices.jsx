import { useEffect, useState } from 'react'
import { Panel } from './AcademicWorkspace'
import { Field, Action, dateTime } from './OperationsUI'
import { service, upload } from './educationServices'
import { exportReport } from './academicExports'
import {
  achievementFields,
  careerFields,
  choices,
  contactFields,
  familyFields,
  healthFields,
  identityFields,
} from './sisFields'
import './student-services.css'
import { WadiaSectionLoader } from './WadiaLoaders'
import { CertificateDownload, ClubPoster } from './ClubMedia'

export function useRecords(account, path, live = false, revision = 0) {
  const requestKey = JSON.stringify([account.id, path])
  const [state, set] = useState({}),
    [version, refresh] = useState(0)
  useEffect(() => {
    let active = true,
      sequence = 0
    async function load() {
      const n = ++sequence
      try {
        const data = await service(account, path)
        if (active && n === sequence) set({ requestKey, data })
      } catch (e) {
        if (active && n === sequence)
          set((previous) => ({
            ...(previous.requestKey === requestKey ? previous : {}),
            requestKey,
            error: e.message,
          }))
      }
    }
    load()
    const timer = live && setInterval(load, 10000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [requestKey, version, live, revision])
  const pending = state.requestKey !== requestKey
  return { ...(pending ? {} : state), pending, reload: () => refresh((v) => v + 1) }
}
export function Feedback({ message }) {
  return message ? (
    <p className="academic-message" role="status">
      {message}
    </p>
  ) : null
}
function Form({ save, children, label = 'Save changes' }) {
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState('')
  return (
    <form
      className="sis-form"
      onChange={() => setMessage('')}
      onSubmit={async (e) => {
        e.preventDefault()
        if (busy) return
        const form = e.currentTarget
        setBusy(true)
        try {
          await save(new FormData(form))
          setMessage('Saved.')
        } catch (e) {
          setMessage(e.message)
        } finally {
          setBusy(false)
        }
      }}
    >
      <div className="sis-fields">{children}</div>
      <button disabled={busy} className="button button-primary">
        {busy ? 'Saving…' : label}
      </button>
      <Feedback message={message} />
    </form>
  )
}
function Fields({ names, values = {}, locked = [] }) {
  return names.map((k) => (
    <Field
      key={k}
      name={k}
      label={k}
      disabled={locked.includes(k)}
      required={achievementFields.includes(k) && k !== 'Rank / position'}
      choices={choices[k] ? ['', ...choices[k]] : undefined}
      type={
        k === 'Date'
          ? 'date'
          : k.toLowerCase().includes('email')
            ? 'email'
            : careerFields.slice(0, -1).includes(k)
              ? 'url'
              : k.includes('(cm)') || k.includes('(kg)')
                ? 'number'
                : 'text'
      }
      min="0"
      step="any"
      maxLength="4000"
      defaultValue={values[k] || ''}
    />
  ))
}
function useFile(account, id) {
  const [url, setUrl] = useState(''),
    [error, setError] = useState('')
  useEffect(() => {
    let alive = true,
      object
    setUrl('')
    setError('')
    if (id)
      service(account, 'file/' + id)
        .then((f) => {
          if (alive) {
            const bytes = Uint8Array.from(atob(f.base64), (c) => c.charCodeAt(0))
            object = URL.createObjectURL(new Blob([bytes], { type: f.mime }))
            setUrl(object)
          }
        })
        .catch((e) => alive && setError(e.message))
    return () => {
      alive = false
      if (object) URL.revokeObjectURL(object)
    }
  }, [account.id, id])
  return { url, error }
}
function FileView({ account, id, name = 'Document', photo = false }) {
  const [open, toggle] = useState(false)
  const { url, error } = useFile(account, photo || open ? id : null)
  if (!id) return null
  if (photo)
    return url ? (
      <img className="sis-photo" src={url} alt="Student profile" />
    ) : error ? (
      <Feedback message={error} />
    ) : (
      <div className="wadia-photo-loader">
        <WadiaSectionLoader height="90px" message="Loading photo" />
      </div>
    )
  return (
    <div>
      <Action onClick={() => toggle(!open)}>{open ? 'Close preview' : 'Preview / download ' + name}</Action>
      {open &&
        (url ? (
          <>
            <object className="sis-preview" data={url} aria-label={name} />
            <a href={url} download={name}>
              Download {name}
            </a>
          </>
        ) : error ? (
          <Feedback message={error} />
        ) : (
          <WadiaSectionLoader height="clamp(14rem, 45vh, 30rem)" message="Loading document preview" />
        ))}
    </div>
  )
}
export function Notices({ account, campus, manage = false }) {
  const canCompose = manage && ['Super Admin', 'Faculty'].includes(account.role)
  const { data = [], error, pending, reload } = useRecords(account, 'notices', true),
    [filter, setFilter] = useState('All'),
    [search, setSearch] = useState(''),
    [compose, setCompose] = useState(false),
    [failure, setFailure] = useState('')
  const list = data
    .filter(
      (n) =>
        (filter !== 'Unread' || !n.read) &&
        (filter !== 'PDFs Only' || n.pdf) &&
        (filter !== 'Pinned' || n.priority === 'Pinned') &&
        [n.title, n.body, n.by, n.category].join(' ').toLowerCase().includes(search.toLowerCase()),
    )
    .sort((a, b) => Number(b.priority === 'Pinned') - Number(a.priority === 'Pinned'))
  return (
    <Panel title="Updates & notices" subtitle="Department circulars, assessments and announcements">
      <div className="sis-controls">
        <Field
          name="noticeSearch"
          label="Search notices"
          required={false}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Field
          name="noticeFilter"
          label="Show"
          choices={['All', ...(account.role === 'Student' ? ['Unread'] : []), 'PDFs Only', 'Pinned']}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        {canCompose && (
          <Action onClick={() => setCompose(!compose)}>{compose ? 'Close editor' : 'Post notice'}</Action>
        )}
      </div>
      {canCompose && compose && (
        <Form
          label="Publish notice"
          save={async (f) => {
            await service(account, 'notices', {
              ...Object.fromEntries(f),
              targets: Object.fromEntries(
                ['Department', 'Current year', 'Division', 'Lab sub-batch'].map((k) => [k, f.get(k) || '']),
              ),
              file: await upload(f.get('file')),
            })
            setCompose(false)
            reload()
          }}
        >
          <Field label="Title" name="title" />
          <Field label="Announcement" name="body" />
          <Field label="Category" name="category" choices={['Academic', 'Exam', 'NBA/Survey', 'General']} />
          <Field label="Priority" name="priority" choices={['Normal', 'Pinned', 'Urgent']} />
          <Field
            name="Department"
            label="Department"
            required={false}
            choices={
              account.role === 'Faculty'
                ? [account.department]
                : [['', 'All departments'], ...[...new Set(campus.accounts.map((p) => p.department).filter(Boolean))]]
            }
          />
          <Field name="Current year" label="Year" required={false} choices={['', ...choices['Current year']]} />
          <Field name="Division" label="Division (blank for all)" required={false} />
          <Field name="Lab sub-batch" label="Batch (blank for all)" required={false} />
          <Field name="file" label="Circular PDF" required={false} type="file" accept="application/pdf" />
        </Form>
      )}
      <Feedback message={error || failure} />
      <div className="wadia-section-space">
        {pending && <WadiaSectionLoader message="Loading notices" />}
        {!pending && !error && !list.length && <p>No notices match this view.</p>}
        {list.map((n) => (
          <article className="sis-notice" key={n.id}>
            <div className="sis-tags">
              <span>{n.category}</span>
              {n.priority !== 'Normal' && <strong>{n.priority}</strong>}
            </div>
            <h3>{n.title}</h3>
            <p>{n.body}</p>
            <small>
              {n.by} · {n.role} · {dateTime(n.created)}
            </small>
            <FileView account={account} id={n.pdf} name={n.title + '.pdf'} />
            {account.role === 'Student' && (
              <Action
                onClick={async () => {
                  try {
                    await service(account, 'receipt', { id: n.id, read: !n.read })
                    reload()
                  } catch (e) {
                    setFailure(e.message)
                  }
                }}
              >
                {n.read ? 'Acknowledged ✓' : 'Mark acknowledged'}
              </Action>
            )}
          </article>
        ))}
      </div>
    </Panel>
  )
}
function PhotoCrop({ onFile }) {
  const [image, setImage] = useState(null),
    [zoom, setZoom] = useState(1),
    [x, setX] = useState(50),
    [y, setY] = useState(50),
    [msg, setMsg] = useState('')
  useEffect(() => {
    let alive = true
    if (image) {
      const size = Math.min(image.width, image.height) / zoom,
        canvas = document.createElement('canvas')
      canvas.width = canvas.height = 256
      canvas
        .getContext('2d')
        .drawImage(
          image,
          ((image.width - size) * x) / 100,
          ((image.height - size) * y) / 100,
          size,
          size,
          0,
          0,
          256,
          256,
        )
      canvas.toBlob(
        (blob) => {
          if (alive && blob) onFile(new File([blob], 'profile.jpg', { type: 'image/jpeg' }))
        },
        'image/jpeg',
        0.9,
      )
    }
    return () => {
      alive = false
    }
  }, [image, zoom, x, y, onFile])
  return (
    <div>
      <Field
        name="photoInput"
        type="file"
        accept="image/png,image/jpeg"
        label="Profile photo"
        required={false}
        onChange={async (e) => {
          const file = e.target.files[0]
          try {
            if (file) {
              await upload(file)
              setImage(await createImageBitmap(file))
              setMsg('')
            }
          } catch (e) {
            setMsg(e.message)
          }
        }}
      />
      {image && (
        <>
          {[
            ['Zoom', zoom, setZoom, 1, 3, 0.1],
            ['Horizontal crop', x, setX, 0, 100, 1],
            ['Vertical crop', y, setY, 0, 100, 1],
          ].map(([k, v, set, min, max, step]) => (
            <label key={k}>
              {k}
              <input
                type="range"
                value={v}
                min={min}
                max={max}
                step={step}
                onChange={(e) => set(Number(e.target.value))}
              />
            </label>
          ))}
        </>
      )}
      <Feedback message={msg} />
    </div>
  )
}
export function MentorAlerts({ account }) {
  const { data = [], error } = useRecords(account, 'notifications', true)
  if (!data.length && !error) return null
  return (
    <Panel title="Mentorship notifications">
      <Feedback message={error} />
      {data.map((n) => (
        <p key={n.id}>
          {n.student_id} updated {n.section === 'health' ? 'medical' : 'guardian'} details · {dateTime(n.created)}
          {n.contact && <small> Emergency contact · {n.contact}</small>}
        </p>
      ))}
    </Panel>
  )
}
export function EmergencyContact({ account, student }) {
  const { data, error } = useRecords(account, 'emergency/' + student, true)
  if (!data)
    return error ? (
      <Feedback message={error} />
    ) : (
      <WadiaSectionLoader height="6rem" message="Loading emergency contact" />
    )
  return (
    <p>
      Student mobile · {data.phone || 'Unrecorded'}
      <br />
      Emergency contact · {data.priority} · {data.name || 'Unrecorded'} · {data.mobile || 'Unrecorded'}
    </p>
  )
}
export function CohortSummary({ account }) {
  const { data = [], error, pending } = useRecords(account, 'cohort-summary'),
    [department, select] = useState(''),
    [message, setMessage] = useState('')
  const headers = [
    'Department',
    'Admission year',
    'Admission quota',
    'Declared PwD status',
    'Intended career pathway',
    'Students',
  ]
  const rows = data.filter((r) => !department || r[0] === department)
  return (
    <Panel
      title="Student cohort profile"
      subtitle="Current enrolment and declared career intentions for accreditation review"
    >
      <div className="sis-controls">
        <Field
          label="Department"
          name="department"
          required={false}
          value={department}
          choices={[['', 'All departments'], ...[...new Set(data.map((r) => r[0]))]]}
          onChange={(e) => select(e.target.value)}
        />
        <Action
          onClick={() =>
            exportReport('CSV', 'Student cohort profile', headers, rows, [department || 'All departments']).catch(
              (e) => setMessage(e.message),
            )
          }
        >
          Export cohort CSV
        </Action>
      </div>
      <Feedback message={message || error} />
      <div className="sis-scroll wadia-section-space">
        {pending && <WadiaSectionLoader message="Loading student cohorts" />}
        {!pending && (
          <table>
            <thead>
              <tr>
                {headers.map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={JSON.stringify(r.slice(0, -1))}>
                  {r.map((v, i) => (
                    <td key={i}>{v}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </Panel>
  )
}
const sections = {
  identity: 'Basic & academic identity',
  family: 'Parent & guardian',
  health: 'Health & medical',
  achievement: 'Achievements & certifications',
  career: 'Resume & career',
  events: 'Events participated',
}
export function StudentProfile({ account, campus }) {
    const students = (campus?.accounts || []).filter((s) => s.role === 'Student' && s.active)
  const [key, select] = useState(account.role === 'Student' ? account.id : students[0]?.id)
  return (
    <div className="campus-stack">
      {account.role !== 'Student' && (
        <Field
          label="Student"
          name="student"
          choices={students.map((s) => [s.id, s.name + ' · ' + (s.rollNumber || s.id)])}
          value={key}
          onChange={(e) => select(e.target.value)}
        />
      )}
      {!key && <Panel title="Student profile"><p>No student profile is available for this account.</p></Panel>}
      {key && <Profile key={key} account={account} student={key} />}
    </div>
  )
}
function Profile({ account, student }) {
  const path = 'profile/' + student
  const [section, select] = useState('identity'),
    [photo, setPhoto] = useState(null),
    [preview, setPreview] = useState(''),
    [editing, edit] = useState(null),
    [message, setMessage] = useState('')
  const { data: response, error, reload } = useRecords(account, path, section === 'events', section)
  const data = response && response.identity ? {
    ...response, family: response.family || {}, health: response.health || {}, career: response.career || {},
    achievements: Array.isArray(response.achievements) ? response.achievements : [],
    resumes: Array.isArray(response.resumes) ? response.resumes : [], mentors: Array.isArray(response.mentors) ? response.mentors : [],
    events: Array.isArray(response.events) ? response.events : [],
  } : response
  useEffect(() => {
    if (!photo) {
      setPreview('')
      return
    }
    const url = URL.createObjectURL(photo)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [photo])
  async function save(s, body) {
    await service(account, path + '/' + s, body)
    reload()
  }
  async function act(s, body) {
    try {
      await save(s, body)
      setMessage('Saved.')
    } catch (e) {
      setMessage(e.message)
    }
  }
  if (!data || !data.identity)
    return error ? (
      <Feedback message={error} />
    ) : (
      <Panel title="Student profile">
        {data ? <p>Student identity data is incomplete.</p> : <WadiaSectionLoader height="24rem" message="Loading student profile" />}
      </Panel>
    )
  const fields = { identity: identityFields, family: familyFields, health: healthFields, career: careerFields }[
    section
  ]
  return (
    <Panel
      title={data.identity['Full name']}
      subtitle={[data.identity['Program / branch'], data.identity.PRN].filter(Boolean).join(' · ')}
    >
      <nav className="sis-tabs" aria-label="Profile sections">
        {Object.entries(sections).map(([k, v]) => (
          <button
            className={'button ' + (section === k ? 'button-primary' : 'button-outline')}
            key={k}
            aria-pressed={section === k}
            onClick={() => {
              select(k)
              setMessage('')
              edit(null)
            }}
          >
            {v}
          </button>
        ))}
      </nav>
      <Feedback message={error || message} />
      <h3>{sections[section]}</h3>
      {fields && (
        <Form
          key={section}
          save={async (f) => {
            await save(section, {
              values: Object.fromEntries(fields.filter((k) => f.has(k)).map((k) => [k, f.get(k)])),
              file: section === 'identity' ? await upload(photo) : undefined,
            })
            setPhoto(null)
          }}
        >
          {section === 'identity' && (
            <>
              <div>
                {preview ? (
                  <img className="sis-photo" alt="Crop preview" src={preview} />
                ) : (
                  <FileView account={account} id={data.identity.photo} photo />
                )}
                <p>Assigned mentor · {data.mentors.join(', ') || 'Unassigned'}</p>
              </div>
              <PhotoCrop onFile={setPhoto} />
            </>
          )}
          <Fields
            names={fields}
            values={data[section]}
            locked={
              section === 'identity' && account.role === 'Student'
                ? fields.filter((k) => !contactFields.includes(k))
                : []
            }
          />
        </Form>
      )}
      {section === 'achievement' && (
        <>
          {data.achievements.map((a) => (
            <article key={a.id} className="sis-notice">
              <h4>{a.Title}</h4>
              <p>
                {achievementFields
                  .slice(1)
                  .map((k) => a[k])
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              <FileView account={account} id={a.proof} name="Certificate" />
              <Action onClick={() => edit(a)}>Edit</Action>
            </article>
          ))}
          <Form
            key={editing?.id || data.achievements.length}
            label={editing ? 'Save achievement' : 'Add achievement'}
            save={async (f) => {
              await save(section, {
                id: editing?.id,
                values: Object.fromEntries(achievementFields.map((k) => [k, f.get(k)])),
                file: await upload(f.get('file')),
              })
              edit(null)
            }}
          >
            <Fields names={achievementFields} values={editing || {}} />
            <Field
              name="file"
              label="Certificate proof"
              type="file"
              required={!editing}
              accept="application/pdf,image/png,image/jpeg"
            />
          </Form>
        </>
      )}
      {section === 'career' && (
        <>
          <h3>Resume versions</h3>
          {data.resumes.map((r) => (
            <article key={r.id} className="sis-notice">
              <b>{r.name}</b> · {dateTime(r.uploaded)} · {r.active ? 'Active default' : 'Previous version'}
              <FileView account={account} id={r.id} name={r.name} />
              {!r.active && <Action onClick={() => act('resume', { id: r.id })}>Make default</Action>}{' '}
              <Action onClick={() => act('resume', { id: r.id, remove: true })}>Remove version</Action>
            </article>
          ))}
          {data.resumes.length < 2 && (
            <Form label="Upload resume" save={async (f) => save('resume', { file: await upload(f.get('file')) })}>
              <Field name="file" label="Resume PDF" type="file" accept="application/pdf" />
            </Form>
          )}
        </>
      )}
      {section === 'events' && <>
        <p><strong>{new Set(data.events.map(e=>e.id)).size}</strong> total events participated</p>
        {data.events.length ? data.events.map(e=><article className="sis-notice club-profile-entry" key={[e.id,e.role,e.source].join(':')}>
          {e.source==='clubs' && <ClubPoster account={account} id={e.id} title={e.title} thumbnail={e.thumbnail}/>}
          <div><b>{e.title}</b><p>{[e.date,e.club,e.venue,e.room,e.role.toLowerCase().replace(/^./,c=>c.toUpperCase())].filter(Boolean).join(' · ')}</p>
            {(e.certificate||e.certificateLink) && <CertificateDownload account={account} eventId={e.id} studentId={student} url={e.certificateLink}/>}
          </div>
        </article>) : <p>No verified event participation recorded.</p>}
      </>}
    </Panel>
  )
}
