import { useEffect, useState } from 'react'
import { CalendarDays, MapPin, Plus } from 'lucide-react'
import { Field, OperationForm, Action, today, dateTime } from './OperationsUI'
import { departmentNames } from './academicData'
import { service, upload } from './educationServices'
import { Feedback, useRecords } from './StudentServices'
import { WadiaSectionLoader } from './WadiaLoaders'
import { MaterialDialog } from './StudyMaterialDialogs'
import ClubCalendar, { clubColor } from './ClubCalendar'
import ClubAttendance, { AttendanceTemplate } from './ClubAttendance'
import { ClubPoster, eventPath } from './ClubMedia'
import './clubs.css'
import { overviewChoice } from './moduleDirectory'

const statusLabels = {
  DRAFT: 'Draft',
  PENDING_APPROVAL: 'Pending approval',
  CHANGES_REQUESTED: 'Changes requested',
  APPROVED_PUBLISHED: 'Published',
  REJECTED: 'Rejected',
  COMPLETED: 'Completed',
}
const published = (event) => ['APPROVED_PUBLISHED', 'COMPLETED'].includes(event.status)
const upcoming = (event) =>
  event.status !== 'COMPLETED' && new Date(event.event_date + 'T' + event.end_time + ':00+05:30') > Date.now()
const schedule = (event) => event.event_date + ' · ' + event.start_time + '–' + event.end_time + ' IST'
function Status({ event }) {
  return <span className={'club-status club-' + event.status.toLowerCase()}>{statusLabels[event.status]}</span>
}
export default function Clubs({ account, initialView = 'Discover', onCalendarChanged }) {
  const { data, pending, error, reload } = useRecords(account, 'clubs/overview', true)
  const [view, setView] = useState(() => overviewChoice(['Discover', 'Calendar', 'My proposals', 'Approval queue'], initialView))
  const [filter, setFilter] = useState('')
  const [search, setSearch] = useState('')
  const [period, setPeriod] = useState('Upcoming')
  const [page, setPage] = useState(0)
  const [dialog, setDialog] = useState(null)
  const [revision, setRevision] = useState(0)
  const [message, setMessage] = useState('')
  const clubs = data?.clubs || []
  const events = data?.events || []
  const assigned = clubs.filter((c) => c.can_make)
  const canCheck = clubs.some((c) => c.can_check)
  const eligible = events.filter((e) => !filter || e.club_id === filter)
  const find = (event) => setDialog({ kind: 'event', id: event.id, event })
  const close = () => setDialog(null)
  const change = () => {
    reload()
    setRevision((v) => v + 1)
    onCalendarChanged?.().catch((e) => setMessage(e.message))
  }
  const selected = events.find((e) => e.id === dialog?.id) || dialog?.event
  const matchesSearch = (e) =>
    [e.title, e.club_name, e.venue_name, e.room_number].some((value) =>
      value?.toLowerCase().includes(search.toLowerCase().trim()),
    )
  const discovery = eligible
    .filter((e) => published(e) && (period === 'Upcoming' ? upcoming(e) : !upcoming(e)) && matchesSearch(e))
    .sort(
      (a, b) =>
        (period === 'Upcoming' ? 1 : -1) * (a.event_date + a.start_time).localeCompare(b.event_date + b.start_time),
    )
  const queue = eligible
    .filter((e) => e.can_review && matchesSearch(e))
    .sort((a, b) => a.event_date.localeCompare(b.event_date))
  const managed = eligible
    .filter((e) => !published(e) || e.can_attendance || e.can_delete)
    .filter(matchesSearch)
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
  const tabs = [
    'Discover',
    'Calendar',
    ...(assigned.length ? ['My proposals'] : []),
    ...(canCheck ? ['Approval queue'] : []),
  ]
  const roleView =
    (view === 'My proposals' && !assigned.length) || (view === 'Approval queue' && !canCheck) ? 'Discover' : view
  return (
    <div className="club-workspace">
      <div className="club-toolbar panel">
        <div className="club-actions" aria-label="Club activity views">
          {tabs.map((tab) => (
            <button
              key={tab}
              className="button button-outline"
              aria-pressed={roleView === tab}
              onClick={() => {
                setView(tab)
                setPage(0)
              }}
            >
              {tab}
            </button>
          ))}
        </div>
        <div className="club-actions">
          {assigned.length > 0 && (
            <button
              className="button button-primary"
              onClick={() => setDialog({ kind: 'proposal', club: assigned[0] })}
            >
              <Plus size={16} /> Propose event
            </button>
          )}
          {data?.can_create_club && <Action onClick={() => setDialog({ kind: 'catalog' })}>Add club</Action>}
        </div>
      </div>
      {data?.alerts?.length > 0 && (
        <details className="panel">
          <summary>Club notifications · {data.alerts.length}</summary>
          <ul className="club-alerts">
            {data.alerts.map((alert) => (
              <li key={alert.id}>
                {alert.message}
                <small>{dateTime(alert.created_at)}</small>
              </li>
            ))}
          </ul>
        </details>
      )}
      <Feedback message={message || error} />
      {roleView !== 'Calendar' && (
        <div className="club-filter panel">
          <Field
            label="Filter by club"
            name="eventClub"
            choices={[['', 'All visible clubs'], ...clubs.map((c) => [c.id, c.name])]}
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value)
              setPage(0)
            }}
            required={false}
          />
          <Field
            label="Find an event"
            name="eventSearch"
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(0)
            }}
            required={false}
          />
          {roleView === 'Discover' && (
            <div className="club-actions">
              {['Upcoming', 'Past'].map((label) => (
                <button
                  key={label}
                  className="button button-outline"
                  aria-pressed={period === label}
                  onClick={() => {
                    setPeriod(label)
                    setPage(0)
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {roleView === 'Calendar' ? (
        <>
          <Field
            label="Filter calendar by club"
            name="calendarClub"
            choices={[['', 'All visible clubs'], ...clubs.map((c) => [c.id, c.name])]}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            required={false}
          />
          <ClubCalendar account={account} open={find} revision={revision} clubId={filter} />
        </>
      ) : (
        <section className="club-results">
          <h2>
            {roleView === 'Discover'
              ? period + ' campus events'
              : roleView === 'Approval queue'
                ? 'Club approval queue'
                : 'Club proposals & attendance'}
          </h2>
          {pending && <WadiaSectionLoader height="22rem" message="Loading club events" />}
          {!pending &&
            !error &&
            (roleView === 'Discover' ? (
              <>
                {!discovery.length && <p>No {period.toLowerCase()} events match your filters.</p>}
                <div className="club-discovery">
                  {discovery.slice(page * 12, page * 12 + 12).map((event) => (
                    <button type="button" className="club-event-card" key={event.id} onClick={() => find(event)}>
                      <span className="club-event-art">
                        <ClubPoster
                          account={account}
                          id={event.id}
                          title={event.title}
                          thumbnail={event.thumbnail_url}
                        />
                        <span className="club-date-strip">
                          <CalendarDays size={15} aria-hidden="true" />
                          {schedule(event)}
                        </span>
                      </span>
                      <span className="club-event-summary">
                        <strong>{event.title}</strong>
                        <span>{event.club_name}</span>
                        <span className="club-room">
                          <MapPin size={13} aria-hidden="true" />
                          {event.venue_name} · {event.room_number}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
                {discovery.length > 12 && (
                  <div className="club-actions club-pagination">
                    <button className="button button-outline" disabled={!page} onClick={() => setPage((v) => v - 1)}>
                      Previous
                    </button>
                    <span>
                      Page {page + 1} of {Math.ceil(discovery.length / 12)}
                    </span>
                    <button
                      className="button button-outline"
                      disabled={(page + 1) * 12 >= discovery.length}
                      onClick={() => setPage((v) => v + 1)}
                    >
                      Next
                    </button>
                  </div>
                )}
              </>
            ) : (
              <div className="club-review-list">
                {(roleView === 'Approval queue' ? queue : managed).length === 0 && <p>No events in this view.</p>}
                {(roleView === 'Approval queue' ? queue : managed).map((event) => (
                  <article key={event.id} className="panel club-review">
                    <div>
                      <h3>{event.title}</h3>
                      <small>
                        {event.club_name} · {schedule(event)}
                      </small>
                      <p>
                        {event.venue_name} · {event.room_number}
                      </p>
                      {event.reviewer_remarks && <p>{event.reviewer_remarks}</p>}
                    </div>
                    <Status event={event} />
                    <Action onClick={() => find(event)}>{event.can_review ? 'Review' : 'Open event'}</Action>
                  </article>
                ))}
              </div>
            ))}
        </section>
      )}
      {dialog?.kind === 'proposal' && (
        <Proposal
          account={account}
          club={dialog.club || clubs.find((c) => c.id === selected?.club_id)}
          event={selected}
          close={close}
          saved={(event) => {
            change()
            find(event)
          }}
        />
      )}
      {dialog?.kind === 'event' && selected && (
        <EventDetail
          key={selected.id}
          account={account}
          event={selected}
          close={close}
          refresh={change}
          edit={() => setDialog({ kind: 'proposal', id: selected.id, event: selected })}
          attendance={() => setDialog({ kind: 'attendance', id: selected.id, event: selected })}
        />
      )}
      {dialog?.kind === 'attendance' && selected && (
        <ClubAttendance account={account} event={selected} close={() => find(selected)} />
      )}
      {dialog?.kind === 'catalog' && data?.can_create_club && (
        <MaterialDialog title="Add a student club" close={close}>
          <div className="material-dialog-body">
            <OperationForm
              close={close}
              submit="Save club"
              onSave={async (fields) => {
                await service(account, 'clubs/catalog', { ...fields, notify_hod: fields.notify_hod === 'on' })
                change()
                close()
              }}
            >
              <Field label="Club name" name="name" maxLength={110} />
              <Field label="Short code" name="short_code" maxLength={24} placeholder="GDG" />
              {account.role === 'Super Admin' ? <Field
                label="Department"
                name="department"
                choices={[['', 'Institute-wide'], ...departmentNames]}
                required={false}
              /> : <p>Department · {account.department}</p>}
              <Field label="Description" name="description" maxLength={600} required={false} />
              <label className="club-check">
                <input type="checkbox" name="notify_hod" /> Notify department HOD on proposal submission
              </label>
            </OperationForm>
          </div>
        </MaterialDialog>
      )}
    </div>
  )
}

function Proposal({ account, club, event, close, saved }) {
  const [fields, setFields] = useState({
    title: event?.title || '',
    event_date: event?.event_date || today(),
    start_time: event?.start_time || '',
    end_time: event?.end_time || '',
    venue_name: event?.venue_name || '',
    room_number: event?.room_number || '',
    expected_participants: event?.expected_participants || 30,
  })
  const [source, setSource] = useState(null)
  const [preview, setPreview] = useState('')
  const [conflict, setConflict] = useState('')
  const [submitting, setSubmitting] = useState(true)
  const update = (name, value) => setFields((current) => ({ ...current, [name]: value }))
  useEffect(() => {
    if (!source) {
      setPreview('')
      return
    }
    const url = URL.createObjectURL(source)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [source])
  useEffect(() => {
    const { event_date, start_time, end_time, venue_name, room_number } = fields
    setConflict('')
    if (!event_date || !start_time || end_time <= start_time || !venue_name.trim() || !room_number.trim()) return
    let active = true
    const timer = setTimeout(() => {
      service(account, 'clubs/proposals/' + encodeURIComponent(club.id) + '/conflict', {
        id: event?.id,
        event_date,
        start_time,
        end_time,
        venue_name,
        room_number,
      })
        .then((data) => {
          if (active)
            setConflict(
              data.conflict
                ? 'That room is already booked or pending during this time.'
                : 'Room available for this time.',
            )
        })
        .catch((problem) => {
          if (active) setConflict(problem.message)
        })
    }, 250)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [
    account.id,
    club.id,
    event?.id,
    fields.event_date,
    fields.start_time,
    fields.end_time,
    fields.venue_name,
    fields.room_number,
  ])
  return (
    <MaterialDialog title={event ? 'Edit event proposal' : 'New event proposal'} close={close}>
      <div className="material-dialog-body">
        <p>{club.name}</p>
        {event?.reviewer_remarks && (
          <p className="club-note">
            <strong>Reviewer feedback</strong> · {event.reviewer_remarks}
          </p>
        )}
        <div className="club-proposal">
          <div className="club-live-preview">
            {preview ? (
              <img className="club-poster" src={preview} alt="Live event poster preview" />
            ) : (
              <ClubPoster
                account={account}
                id={event?.id}
                title={fields.title || 'Event preview'}
                thumbnail={event?.thumbnail_url}
              />
            )}
            <strong>{fields.title || 'Event title'}</strong>
            <small>
              {fields.event_date} {fields.start_time} · {fields.room_number}
            </small>
          </div>
          <OperationForm
            submit={submitting ? 'Submit for approval' : 'Save draft'}
            close={close}
            onSave={async (values) => {
              if (source && !/\.(png|jpe?g)$/i.test(source.name)) throw new Error('Choose a PNG or JPEG poster.')
              const result = await service(
                account,
                event ? eventPath(event.id) + 'edit' : 'clubs/proposals/' + encodeURIComponent(club.id),
                { ...values, ...fields, submit: submitting, poster: await upload(source) },
              )
              saved(result)
            }}
          >
            {[
              ['title', 'Event title', 'text', 120],
              ['event_date', 'Event date', 'date'],
              ['start_time', 'Start time (IST)', 'time'],
              ['end_time', 'End time (IST)', 'time'],
              ['venue_name', 'Venue', 'text', 120],
              ['room_number', 'Exact room number', 'text', 100],
              ['expected_participants', 'Expected participants', 'number'],
            ].map(([name, label, type, maxLength]) => (
              <Field
                key={name}
                name={name}
                label={label}
                type={type}
                maxLength={maxLength}
                value={fields[name]}
                min={type === 'number' ? 1 : undefined}
                max={type === 'number' ? 10000 : undefined}
                onChange={(e) => update(name, e.target.value)}
              />
            ))}
            <Feedback message={conflict} />
            <Field
              label="Poster image · PNG/JPEG up to 3 MB · 2:3 recommended"
              name="poster"
              type="file"
              accept="image/png,image/jpeg"
              required={false}
              onChange={(e) => setSource(e.target.files[0] || null)}
            />
            <Field
              label="Short summary"
              name="short_description"
              maxLength={260}
              defaultValue={event?.short_description}
            />
            <label className="form-field">
              <span>Detailed description</span>
              <textarea
                name="full_description"
                required
                rows={4}
                maxLength={6000}
                defaultValue={event?.full_description}
              />
            </label>
            <label className="club-check">
              <input type="checkbox" checked={submitting} onChange={(e) => setSubmitting(e.target.checked)} /> Submit
              for approval
            </label>
          </OperationForm>
        </div>
      </div>
    </MaterialDialog>
  )
}

function EventDetail({ account, event, close, refresh, edit, attendance }) {
  const [decision, setDecision] = useState('approve')
  const [removing, setRemoving] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const path = eventPath(event.id)
  async function act(action, body) {
    await service(account, path + action, body)
    refresh()
    if (action === 'delete') close()
  }
  async function quick(action, body) {
    if (busy) return
    setBusy(true)
    setProblem('')
    try {
      await act(action, body)
    } catch (error) {
      setProblem(error.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <MaterialDialog title={event.title} close={close}>
      <div className="material-dialog-body">
        <div className="club-event-detail">
          <ClubPoster account={account} id={event.id} title={event.title} thumbnail={event.thumbnail_url} />
          <div>
            <Status event={event} />
            <span className={'club-pill ' + clubColor(event.club_id)}>{event.club_name}</span>
            <p>
              <strong>{schedule(event)}</strong>
            </p>
            <p>
              {event.venue_name} · {event.room_number}
            </p>
            <p>{event.expected_participants} expected participants</p>
            <p>{event.short_description}</p>
            <p className="club-description">{event.full_description}</p>
            <h3>Organizers & contact</h3>
            {event.contact.map((person) => (
              <p key={person.id}>
                {person.name} · {person.designation}
                {person.email && (
                  <>
                    {' '}
                    · <a href={'mailto:' + person.email}>{person.email}</a>
                  </>
                )}
              </p>
            ))}
            {!event.contact.length && <p>Contact {event.club_name} for event details.</p>}
          </div>
        </div>
        {event.reviewer_remarks && (
          <p className="club-note">
            <strong>Reviewer remarks</strong> · {event.reviewer_remarks}
          </p>
        )}
        <div className="club-actions">
          {event.can_register && (
            <button
              className="button button-primary"
              disabled={busy}
              onClick={() => quick('register', { register: !event.registered })}
            >
              {event.registered ? 'Cancel registration' : 'Register for event'}
            </button>
          )}
          {event.can_edit && <Action onClick={edit}>Edit proposal</Action>}
          {event.can_attendance && (
            <>
              <AttendanceTemplate />
              <Action onClick={attendance}>Upload attendance / certificates</Action>
            </>
          )}
          {event.can_complete && (
            <button className="button button-outline" disabled={busy} onClick={() => quick('complete', {})}>
              Mark completed
            </button>
          )}
          {event.can_delete && <Action onClick={() => setRemoving(true)}>Delete event…</Action>}
        </div>
        <Feedback message={problem} />
        {event.can_review && !removing && (
          <OperationForm close={close} submit="Record decision" onSave={(fields) => act('review', fields)}>
            <Field
              label="Review decision"
              name="decision"
              choices={[
                ['approve', 'Approve & publish'],
                ['recheck', 'Request changes'],
                ['reject', 'Reject'],
              ]}
              value={decision}
              onChange={(e) => setDecision(e.target.value)}
            />
            <Field label="Reviewer remarks" name="remarks" maxLength={1000} required={decision !== 'approve'} />
          </OperationForm>
        )}
        {removing && (
          <OperationForm
            close={() => setRemoving(false)}
            submit="Confirm event deletion"
            onSave={(fields) => act('delete', fields)}
          >
            <Field label="Reason for deletion" name="reason" maxLength={500} />
          </OperationForm>
        )}
      </div>
    </MaterialDialog>
  )
}
