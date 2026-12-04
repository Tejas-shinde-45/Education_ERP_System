import { useEffect, useId, useRef, useState } from 'react'
import { Bell } from 'lucide-react'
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
import { frontendPreview } from './previewConfig'
import { overviewChoice } from './moduleDirectory'
import { campusDateInput, noticeExpiryTime } from './noticeExpiry'

export function useRecords(account, path, live = false, revision = 0) {
  const requestKey = JSON.stringify([account.id, path])
  const [state, set] = useState({}),
    [version, refresh] = useState(0)
  useEffect(() => {
    if (!path) return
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
    const timer = live && !frontendPreview && setInterval(load, 10000)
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
function Form({ save, children, label = 'Save changes', review = false, saveDraft }) {
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [reviewData, setReviewData] = useState(null)
  return (
    <form
      className="sis-form"
      onChange={() => setMessage('')}
      onSubmit={async (e) => {
        e.preventDefault()
        if (busy) return
        const draft = e.nativeEvent.submitter?.value === 'draft'
        const data = reviewData || new FormData(e.currentTarget)
        if (review && !draft && !reviewData) {
          setReviewData(data)
          return
        }
        setBusy(true)
        try {
          await (draft ? saveDraft(data) : save(data))
          setReviewData(null)
          setMessage(draft ? 'Draft saved.' : 'Saved.')
        } catch (e) {
          setMessage(e.message)
        } finally {
          setBusy(false)
        }
      }}
    >
      <div hidden={Boolean(reviewData)}><div className="sis-fields">{children}</div></div>
      {reviewData && <section aria-label="Review before submitting">
        <h4>Review before submitting</h4>
        <p>You can submit this section once. Your assigned Parent-Teacher handles later corrections.</p>
        <dl className="sis-review">{[...reviewData].filter(([, value]) => typeof value === 'string' ? value.trim() : value.size)
          .map(([name, value]) => <div key={name}><dt>{({ file: 'Attachment', photoInput: 'Profile photo' })[name] || name}</dt>
            <dd>{typeof value === 'string' ? value : value.name}</dd></div>)}</dl>
      </section>}
      <div className="sis-controls">
        <button disabled={busy} className="button button-primary">
          {busy ? 'Saving…' : reviewData ? 'Confirm and submit' : review ? 'Review submission' : label}
        </button>
        {reviewData && <button type="button" disabled={busy} className="button button-outline" onClick={() => setReviewData(null)}>Back to editing</button>}
        {saveDraft && !reviewData && <button type="submit" value="draft" formNoValidate disabled={busy} className="button button-outline">Save draft</button>}
      </div>
      <Feedback message={message} />
    </form>
  )
}
function Fields({ names, values = {}, locked = [], requiredFields = [] }) {
  return names.map((k) => (
    <Field
      key={k}
      name={k}
      label={k}
      disabled={locked.includes(k)}
      required={!locked.includes(k) && (requiredFields.includes(k) || achievementFields.includes(k) && k !== 'Rank / position')}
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
export function ProfileAvatar({ account, revision }) {
  const { data } = useRecords(account, 'profile-avatar', false, revision)
  const { url } = useFile(account, data?.photo)
  const initials = account.name?.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase()
  return <span className="profile-avatar" aria-hidden="true">
    {url ? <img src={url} alt="" /> : initials || '?'}
  </span>
}

export function FileView({ account, id, name = 'Document', photo = false }) {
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
function noticeOrder(a, b) {
  const priority = { Urgent: 2, Pinned: 1, Normal: 0 }
  return (priority[b.priority] || 0) - (priority[a.priority] || 0)
}

export function useNoticeFeed(account, enabled) {
  const feed = useRecords(account, enabled ? 'notices' : null, true)
  const [tick, advance] = useState(0)
  const now = Date.now()
  let nextExpiry = Infinity
  const data = (feed.data || []).filter(notice => {
    const expiry = noticeExpiryTime(notice.expiresOn)
    if (!(expiry > now)) return false
    nextExpiry = Math.min(nextExpiry, expiry)
    return true
  })

  useEffect(() => {
    if (!Number.isFinite(nextExpiry)) return
    const delay = Math.min(Math.max(nextExpiry - Date.now(), 0), 2_147_483_647)
    const timer = window.setTimeout(() => advance(value => value + 1), delay)
    return () => window.clearTimeout(timer)
  }, [nextExpiry, tick])
  return { ...feed, data }
}

function NoticeCard({ account, notice, reload, compact = false }) {
  const [failure, setFailure] = useState('')
  const [opened, setOpened] = useState(false)
  const dialog = useRef(null)
  const titleId = useId()
  const priority = notice.priority === 'Urgent' ? 'urgent' : 'normal'
  const details = <>
    <p>{notice.body}</p>
    <small>{[notice.by, notice.role, notice.created && Number.isFinite(Date.parse(notice.created)) && dateTime(notice.created)].filter(Boolean).join(' · ')}</small>
    {notice.expiresOn && <p><small>Visible through <time dateTime={notice.expiresOn}>{notice.expiresOn}</time> IST</small></p>}
    {notice.pdf && <FileView account={account} id={notice.pdf} name={notice.title + '.pdf'} />}
  </>
  const tags = <span className="notice-card-header">
    <span>{notice.category}</span>
    <strong>{notice.priority || 'Normal'}</strong>
  </span>

  async function openNotice() {
    dialog.current.showModal()
    if (notice.read || opened) return
    setOpened(true)
    setFailure('')
    try {
      await service(account, 'receipt', { id: notice.id, read: true })
      reload()
    } catch (error) {
      setOpened(false)
      setFailure(error.message)
    }
  }

  if (account.role !== 'Student') return <article className="notice-card" data-priority={priority}>
    {tags}<h3>{notice.title}</h3>{details}
  </article>

  return <div>
    <button type="button" className={'notice-card notice-tile' + (compact ? ' notice-tile-compact' : '')}
      data-priority={priority} data-opened={notice.read || opened} aria-haspopup="dialog" onClick={openNotice}>
      {tags}
      <span className="notice-tile-title">{notice.title}</span>
      {notice.expiresOn && <span className="notice-tile-expiry">Through {notice.expiresOn} IST</span>}
    </button>
    <dialog className="panel notice-dialog" aria-labelledby={titleId} ref={dialog}>
      {tags}
      <h3 id={titleId}>{notice.title}</h3>
      {details}
      <Feedback message={failure} />
      <form method="dialog"><button type="submit" className="button button-outline">Close</button></form>
    </dialog>
  </div>
}

export function NoticeNotifications({ account, feed }) {
  const { data = [], error, pending, reload } = feed
  const unread = account.role === 'Student' ? data.filter(notice => !notice.read).length : 0
  const menu = useRef(null)
  useEffect(() => {
    const openFromLink = () => {
      if (window.location.hash === '#notice-notifications-title' && menu.current) menu.current.open = true
    }
    openFromLink()
    window.addEventListener('hashchange', openFromLink)
    return () => window.removeEventListener('hashchange', openFromLink)
  }, [])
  return <details ref={menu} className="notice-notifications" onKeyDown={event => {
    if (event.key !== 'Escape' || !event.currentTarget.open) return
    event.stopPropagation()
    event.currentTarget.open = false
    event.currentTarget.querySelector('summary').focus()
  }}>
    <summary className="icon-button notification-button" aria-label={unread ? 'Notifications, ' + unread + (unread === 1 ? ' unread notice' : ' unread notices') : 'Notifications'}>
      <Bell size={18} aria-hidden="true" />
      {unread > 0 && <span className="notice-count" aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}
    </summary>
    <section className="panel notice-notification-panel" aria-labelledby="notice-notifications-title">
      <h2 id="notice-notifications-title">Notifications</h2>
      <Feedback message={error} />
      {pending && <WadiaSectionLoader message="Loading notices" />}
      {!pending && !error && data.length === 0 && <p>No notices yet.</p>}
      <div className="notice-card-list">
        {[...data].sort(noticeOrder).map(notice => <NoticeCard key={notice.id} account={account} notice={notice} reload={reload} />)}
      </div>
    </section>
  </details>
}

export function StudentNotice({ account, feed }) {
  const notice = [...(feed.data || [])].sort(noticeOrder)[0]
  if (!notice) return null
  return <div id="student-notices" className="student-notice">
    <NoticeCard key={notice.id} account={account} notice={notice} reload={feed.reload} compact />
  </div>
}

export function ManageNotices({ account, campus, feed }) {
  const canCompose = ['Super Admin', 'Faculty'].includes(account.role)
  const { data = [], error, pending, reload } = feed,
    [filter, setFilter] = useState('All'),
    [search, setSearch] = useState(''),
    [compose, setCompose] = useState(false)
  const list = data
    .filter(
      (n) =>
        (filter !== 'PDFs Only' || n.pdf) &&
        (filter !== 'Pinned' || n.priority === 'Pinned') &&
        [n.title, n.body, n.by, n.category].join(' ').toLowerCase().includes(search.toLowerCase()),
    )
    .sort(noticeOrder)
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
          choices={['All', 'PDFs Only', 'Pinned']}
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
          <Field label="Visible through (optional, IST)" name="expiresOn" type="date" min={campusDateInput()} required={false}
            title="The notice expires at the end of the selected day. Leave blank for no expiry." />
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
      <Feedback message={error} />
      <div className="wadia-section-space notice-card-list">
        {pending && <WadiaSectionLoader message="Loading notices" />}
        {!pending && !error && !list.length && <p>No notices match this view.</p>}
        {list.map(notice => <NoticeCard key={notice.id} account={account} notice={notice} reload={reload} />)}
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
  requests: 'Change requests',
}
const requestSections = {
  identity: sections.identity, family: sections.family, health: sections.health,
  achievement: sections.achievement, career: 'Career details', resume: 'Resume',
}
const requestFields = {
  identity: [...identityFields, 'Profile photo'],
  family: familyFields,
  health: healthFields,
  career: careerFields,
  achievement: ['Achievement record'],
  resume: ['Resume version'],
}
const fileRequestFields = ['Profile photo', 'Achievement record', 'Resume version']
const sectionFields = { identity: identityFields, family: familyFields, health: healthFields, career: careerFields }
const valuesFrom = (fields, form) => Object.fromEntries(fields.filter(key => form.has(key)).map(key => [key, form.get(key)]))

function ChangeRequestForm({ save }) {
  const [section, setSection] = useState('identity')
  const [field, setField] = useState(identityFields[0])
  const [clear, setClear] = useState(false)
  const file = fileRequestFields.includes(field)
  return <Form label="Send change request" save={form => save('change-request', { ...Object.fromEntries(form), clear })}>
    <Field name="section" label="Profile section" choices={Object.entries(requestSections)} value={section}
      onChange={event => {
        const next = event.target.value
        setSection(next)
        setField(requestFields[next][0])
        setClear(false)
      }} />
    <Field name="field" label="Field to correct" choices={requestFields[section]} value={field}
      onChange={event => { setField(event.target.value); setClear(false) }} />
    {!file && <label className="form-field"><span>Proposed value</span>
      <textarea key={field} name="proposed" maxLength={4000} rows={2} required={!clear} disabled={clear} />
    </label>}
    {!file && <label className="sis-inline-option"><input type="checkbox" checked={clear} onChange={event => setClear(event.target.checked)} /> Clear this field</label>}
    <label className="form-field"><span>Reason for the change</span>
      <textarea name="details" maxLength={2000} rows={3} required />
    </label>
  </Form>
}

export function ProfileRequestAlerts({ account, openProfile }) {
  const student = account.role === 'Student'
  const { data, error } = useRecords(account, student ? 'profile-request-notifications' : 'profile-change-requests', true)
  const alerts = student ? data : data?.requests?.filter(item => item.status === 'Pending')
  if (!alerts?.length && !error) return null
  return <Panel title="Profile request notifications">
    <Feedback message={error} />
    {student ? alerts?.map(item => <article className="sis-notice" key={item.id}>
      <strong>{item.field || requestSections[item.section]} · {item.status}</strong>
      {item.note && <p>{item.note}</p>}
      <small>{dateTime(item.date)}</small>
    </article>) : <p>{alerts?.length || 0} requests from assigned students need a review.</p>}
    {alerts?.length > 0 && <Action onClick={openProfile}>{student ? 'Open student profile' : 'Open request dashboard'}</Action>}
  </Panel>
}

function ProfileCompletion({ completion, select }) {
  const { completed, total, missing } = completion
  const percent = total ? Math.floor(100 * completed / total) : 0
  return <section className="sis-completion" aria-label="Profile completion">
    <div className="sis-completion-ring" style={{ '--completion': percent + '%' }}
      role="img" aria-label={percent + '% of required profile information complete'}>
      <strong>{percent}%</strong>
    </div>
    <div>
      <h3>Profile completion</h3>
      <p>{completed} of {total} required details filled</p>
      {missing.length ? <details open>
        <summary>{missing.length} required details missing</summary>
        <ul>{missing.map(({ section, label }) =>
          <li key={label}><button type="button" className="panel-link" onClick={() => select(section)}>{label}</button></li>)}</ul>
      </details> : <p>All required details are filled.</p>}
    </div>
  </section>
}

export function ProfileChangeQueue({ account }) {
  const { data, pending, error, reload } = useRecords(account, 'profile-change-requests', true)
  const [selected, select] = useState(null)
  const [division, setDivision] = useState('')
  const [minimumAge, setMinimumAge] = useState('')
  const [completionFilter, setCompletionFilter] = useState('')
  const roster = data?.students || []
  const divisions = [...new Set(roster.map(student => student.division))].sort()
  const students = roster.filter(student => !division || student.division === division)
  const incomplete = students.filter(student => student.completion.missing.length)
  const visibleStudents = completionFilter === 'incomplete' ? incomplete : completionFilter === 'complete'
    ? students.filter(student => !student.completion.missing.length) : students
  const requests = (data?.requests || []).filter(item => !division || item.division === division)
  const cutoff = Date.now() - Number(minimumAge || 0) * 86400000
  const visibleRequests = requests.filter(item => !minimumAge || Date.parse(item.created) <= cutoff)
  return <div className="campus-stack">
    <Panel title="Assigned student profiles" id="assigned-student-profiles">
      <Feedback message={error} />
      {pending && <WadiaSectionLoader message="Loading profile change requests" />}
      {data && <>
        <div className="sis-controls">
          <Field label="Division" name="division" required={false} choices={[[ '', 'All divisions' ], ...divisions]} value={division}
            onChange={event => setDivision(event.target.value)} />
          <Field label="Profile completion" name="completion" required={false} value={completionFilter}
            choices={[[ '', 'All profiles' ], ['incomplete', 'Incomplete'], ['complete', 'Complete']]}
            onChange={event => setCompletionFilter(event.target.value)} />
        </div>
        <div className="sis-dashboard-charts">
          <ProfileMetricBars title="Profile completion" items={[
            ['Complete', students.length - incomplete.length], ['Incomplete', incomplete.length],
          ]} />
          <ProfileMetricBars title="Open requests" items={[
            ['Awaiting review', requests.filter(item => item.status === 'Pending').length],
            ['Waiting for student', requests.filter(item => item.status === 'Needs information').length],
          ]} />
        </div>
        <h3>Assigned students</h3>
        {!visibleStudents.length && <p>No students match these filters.</p>}
        {visibleStudents.map(student => <article className="sis-notice" key={student.student}>
          <strong>{student.name} · {student.division}</strong>
          <p>{student.completion.completed} of {student.completion.total} required details filled · {student.openRequests} open requests</p>
          <progress aria-label={student.name + ' profile completion'} value={student.completion.completed} max={student.completion.total} />
          <Action onClick={() => select({ id: student.student, student: student.student })}>Open student profile</Action>
        </article>)}
      </>}
    </Panel>
    <div id="profile-request-queue"><Panel title="Profile change requests">
      <Field name="age" label="Time waiting" required={false} value={minimumAge}
        choices={[[ '', 'Any age' ], ['3', '3 days or more'], ['7', '7 days or more'], ['14', '14 days or more']]}
        onChange={event => setMinimumAge(event.target.value)} />
      {data && !visibleRequests.length && <p>No open requests match these filters.</p>}
      {visibleRequests.map(request => <article className="sis-notice" key={request.id}>
        <strong>{request.name} · {request.field || requestSections[request.section]}</strong>
        <p>{request.status} · {dateTime(request.created)}</p>
        <Action onClick={() => select(request)}>Review request</Action>
      </article>)}
    </Panel></div>
    {selected && <Profile key={selected.id} account={account} student={selected.student} initialSection="requests" onUpdated={reload} />}
  </div>
}

function ProfileMetricBars({ title, items }) {
  const max = Math.max(1, items.reduce((sum, [, count]) => sum + count, 0))
  return <section className="sis-chart" aria-label={title}>
    <h3>{title}</h3>
    {items.map(([label, count]) => <div key={label}>
      <span>{label}</span><strong>{count}</strong>
      <progress value={count} max={max} aria-label={label + ' · ' + count} />
    </div>)}
  </section>
}
export function StudentProfile({ account, campus, onUpdated }) {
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
      {key && <Profile key={key} account={account} student={key} onUpdated={onUpdated} initialSection={overviewChoice(Object.keys(sections), 'identity')} />}
    </div>
  )
}
function Profile({ account, student, initialSection = 'identity', onUpdated }) {
  const path = 'profile/' + student
  const [section, select] = useState(initialSection),
    [photo, setPhoto] = useState(null),
    [preview, setPreview] = useState(''),
    [editing, edit] = useState(null),
    [message, setMessage] = useState('')
  const { data: response, error, reload } = useRecords(account, path, section === 'events' || section === 'requests', section)
  const data = response && response.identity ? {
    ...response,
    family: response.family || {},
    health: response.health || {},
    career: response.career || {},
    achievements: Array.isArray(response.achievements) ? response.achievements : [],
    resumes: Array.isArray(response.resumes) ? response.resumes : [],
    mentors: Array.isArray(response.mentors) ? response.mentors : [],
    events: Array.isArray(response.events) ? response.events : [],
    parentTeachers: Array.isArray(response.parentTeachers) ? response.parentTeachers : [],
    changeRequests: Array.isArray(response.changeRequests) ? response.changeRequests : [],
    lockedSections: Array.isArray(response.lockedSections) ? response.lockedSections : [],
    drafts: response.drafts || {},
    completion: response.completion || { total: 0, completed: 0, missing: [] },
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
    onUpdated?.()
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
  const fields = sectionFields[section]
  const isStudent = account.role === 'Student'
  const requests = data.changeRequests || []
  const canWrite = key => !frontendPreview && (isStudent
    ? !data.lockedSections.includes(key) && !requests.some(row => row.section === key && ['Pending', 'Needs information'].includes(row.status))
    : data.canReviewChanges && requests.some(row => row.section === key && row.status === 'Pending'))
  const correction = !isStudent && requests.find(row => row.section === section && row.status === 'Pending')
  const lockedFields = fields?.filter(field => isStudent
    ? section === 'identity' && !contactFields.includes(field)
    : correction?.field && correction.field !== field) || []
  const draft = isStudent ? data.drafts?.[section] : null
  const canUploadPhoto = section === 'identity' && (isStudent || !correction?.field || correction.field === 'Profile photo')
  function openSection(key) {
    select(key)
    setMessage('')
    setPhoto(null)
    edit(null)
  }
  const identityCard = section === 'identity' && <div>
    {preview ? <img className="sis-photo" alt="Crop preview" src={preview}/> :
      <FileView account={account} id={draft?.photo || data.identity.photo} photo/>}
    <p>Assigned mentor · {data.mentors.join(', ') || 'Unassigned'}</p>
  </div>
  return (
    <Panel
      title={data.identity['Full name']}
      subtitle={[data.identity['Program / branch'], data.identity.PRN].filter(Boolean).join(' · ')}
    >
      <ProfileCompletion completion={data.completion} select={openSection} />
      {isStudent && <section className="sis-notice" aria-label="Parent-Teacher contact">
        <h3>Your Parent-Teacher</h3>
        {data.parentTeachers.length ? data.parentTeachers.map(teacher => <div key={teacher.name}>
          <strong>{teacher.name}</strong>
          <p>Phone {teacher.phone} · Email {teacher.email}</p>
        </div>) : <p>A Parent-Teacher has not been assigned yet.</p>}
        {data.parentTeachers.length > 0 && <small>Phone and email are placeholders.</small>}
      </section>}
      <nav className="sis-tabs" aria-label="Profile sections">
        {Object.entries(sections).map(([k, v]) => (
          <button
            className={'button ' + (section === k ? 'button-primary' : 'button-outline')}
            key={k}
            aria-pressed={section === k}
            onClick={() => openSection(k)}
          >
            {v}
          </button>
        ))}
      </nav>
      <Feedback message={error || message} />
      <h3>{sections[section]}</h3>
      {isStudent && !frontendPreview && requestSections[section] && !canWrite(section) &&
        <p>This section is locked. <button type="button" className="panel-link" onClick={() => openSection('requests')}>Request a change</button></p>}
      {fields && !canWrite(section) && <>
        {identityCard}
        <div className="sis-fields"><Fields key={section} names={fields} values={data[section]} locked={fields}/></div>
      </>}
      {fields && canWrite(section) && (
        <Form
          key={section}
          label={isStudent ? 'Submit section' : 'Save correction'}
          review={isStudent}
          saveDraft={isStudent ? async form => {
            await save(section, { draft: true, values: valuesFrom(fields, form),
              file: canUploadPhoto ? await upload(photo) : undefined })
            setPhoto(null)
          } : undefined}
          save={async (f) => {
            await save(section, {
              values: valuesFrom(fields, f),
              file: canUploadPhoto ? await upload(photo) : undefined,
            })
            setPhoto(null)
          }}
        >
          {identityCard}
          {canUploadPhoto && <PhotoCrop onFile={setPhoto} />}
          <Fields
            names={fields}
            values={{ ...data[section], ...draft }}
            locked={lockedFields}
            requiredFields={isStudent ? (section === 'identity' ? contactFields : section === 'family' ?
              ['Permanent address', 'Emergency contact priority'] : []) : []}
          />
          {isStudent && <p>You can submit this section once. Later changes go through your assigned Parent-Teacher.</p>}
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
              {canWrite('achievement') && <Action onClick={() => edit(a)}>Edit</Action>}
              {!isStudent && canWrite('achievement') && <Action onClick={() => act('achievement', { id: a.id, remove: true })}>Remove</Action>}
            </article>
          ))}
          {canWrite('achievement') && <Form
            review={isStudent}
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
          </Form>}
        </>
      )}
      {section === 'career' && (
        <>
          <h3>Resume versions</h3>
          {data.resumes.map((r) => (
            <article key={r.id} className="sis-notice">
              <b>{r.name}</b> · {dateTime(r.uploaded)} · {r.active ? 'Active default' : 'Previous version'}
              <FileView account={account} id={r.id} name={r.name} />
              {canWrite('resume') && !isStudent && <>
                {!r.active && <Action onClick={() => act('resume', { id: r.id })}>Make default</Action>}{' '}
                <Action onClick={() => act('resume', { id: r.id, remove: true })}>Remove version</Action>
              </>}
            </article>
          ))}
          {canWrite('resume') && data.resumes.length < 2 && (
            <Form label="Upload resume" review={isStudent} save={async (f) => save('resume', { file: await upload(f.get('file')) })}>
              <Field name="file" label="Resume PDF" type="file" accept="application/pdf" />
            </Form>
          )}
        </>
      )}
      {section === 'requests' && <>
        {frontendPreview && <p>Profile changes require the connected ERP workspace.</p>}
        {isStudent && !frontendPreview && <ChangeRequestForm save={save} />}
        {!requests.length && <p>No change requests yet.</p>}
        {[...requests].reverse().map(request => <article key={request.id} className="sis-notice">
          <strong>{request.field || requestSections[request.section]} · {request.status}</strong>
          <p>{request.details}</p>
          {request.field && <dl className="sis-review">
            <div><dt>Value when requested</dt><dd>{request.current || 'Blank'}</dd></div>
            <div><dt>Proposed value</dt><dd>{request.clear ? 'Clear this field' : request.proposed || 'See request reason'}</dd></div>
          </dl>}
          <small>{dateTime(request.created)}{request.reviewedBy && ' · ' + request.reviewedBy}</small>
          {request.note && <p>{request.note}</p>}
          {request.replies?.map(reply => <p key={reply.created}>Student reply · {reply.text}</p>)}
          {request.status === 'Needs information' && isStudent && <Form label="Send reply"
            save={form => save('change-request', { id: request.id, reply: form.get('reply') })}>
            <label className="form-field"><span>Reply to your Parent-Teacher</span>
              <textarea name="reply" maxLength={2000} required rows={3} />
            </label>
          </Form>}
          {['Pending', 'Needs information'].includes(request.status) && data.canReviewChanges && <>
            {request.status === 'Pending' && <div className="sis-controls">
              <Action onClick={() => openSection(request.section === 'resume' ? 'career' : request.section)}>Open section to correct</Action>
            </div>}
            {request.updated && <Action onClick={() => act('change-request', { id: request.id, decision: 'Resolved' })}>Mark resolved</Action>}
            <Form label="Send decision" save={form => save('change-request', { id: request.id, decision: form.get('decision'), note: form.get('note') })}>
              <Field name="decision" label="Decision" choices={['Needs information', 'Rejected']} />
              <Field name="note" label="Message to student" maxLength={1000} />
            </Form>
          </>}
          {data.corrections?.some(change => change.requestId === request.id) && <details>
            <summary>Correction history</summary>
            {data.corrections.filter(change => change.requestId === request.id).map(change => <div key={change.id} className="sis-notice">
              <strong>{change.by} · {dateTime(change.created)}</strong>
              {Object.entries(change.changes).map(([field, values]) => <dl key={field} className="sis-review">
                <div><dt>{change.field || field} before</dt><dd>{formatCorrectionValue(field, values.before)}</dd></div>
                <div><dt>{change.field || field} after</dt><dd>{formatCorrectionValue(field, values.after)}</dd></div>
              </dl>)}
            </div>)}
          </details>}
        </article>)}
      </>}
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

function formatCorrectionValue(field, value) {
  if (field === 'photo') return value ? 'Photo on file' : 'No photo on file'
  if (Array.isArray(value)) {
    return value.map(row => (row.Title || row.name || 'Attachment') + (row.active ? ' (default)' : '')).join(', ') || 'None'
  }
  return value || 'Blank'
}
