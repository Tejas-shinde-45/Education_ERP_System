import { useState } from 'react'
import { Select } from './AcademicWorkspace'
import { Action, Field, OperationForm } from './OperationsUI'
import { isAdmin, has, displayPerson } from './campusData'
import { catalog, criterionKey } from './academicData'
import { exportReport } from './academicExports'
import { loadPhoto, openPhoto, savePhotos } from './attachmentStore'

export function Completion({ activity, campus, close, submit }) {
  const existing = activity.completion
  const students = campus.accounts.filter(person => person.active && person.role === 'Student' && person.department === activity.department)
  const [people, setPeople] = useState(() => existing?.participants || [])
  return <OperationForm key={activity.id} close={close} submit="Submit report for verification" onSave={async (fields, form) => {
    const actual = Number(fields.actual)
    const spend = Number(fields.spend)
    if (!Number.isInteger(actual) || actual < people.length || !Number.isFinite(spend) || spend < 0) {
      throw new Error('Enter non-negative spending and a headcount at least as large as the linked participant list.')
    }
    if (!fields.proceedings.trim() || !fields.outcomes.trim()) throw new Error('Enter proceedings and outcomes.')
    const added = await savePhotos(form.getAll('photos').filter(file => file.size))
    const photos = added.length ? added : existing?.photos || []
    return submit({ actual, spend, proceedings: fields.proceedings.trim(), outcomes: fields.outcomes.trim(),
      feedback: fields.feedback.trim(), recommendations: fields.recommendations.trim(), photos, participants: people,
      participantChangeReason: fields.participantChangeReason || '', status: 'Submitted', submittedAt: new Date().toISOString(), reviews: existing?.reviews || [] })
  }}>
    <Field name="actual" label="Actual participants" type="number" min="0" defaultValue={existing?.actual ?? activity.expected ?? 0}/>
    <Field name="spend" label="Actual spend (INR)" type="number" min="0" step="0.01" defaultValue={existing?.spend ?? 0}/>
    {existing?.participants?.some(id=>!people.includes(id)) && <Field name="participantChangeReason" label="Reason for removing participants"/>}
    {['proceedings', 'outcomes', 'feedback', 'recommendations'].map((name, index) => <label className="form-field" key={name}>
      <span>{['Proceedings', 'Outcomes', 'Feedback', 'Recommendations'][index]}</span>
      <textarea name={name} rows="3" maxLength="2000" required={index < 2} defaultValue={existing?.[name]}/>
    </label>)}
    <Field name="photos" label="Evidence photos · up to six JPG/PNG" type="file" accept="image/jpeg,image/png" multiple required={false}/>
    <fieldset className="campus-addons"><legend>Link student participants</legend>{students.map(person => <label key={person.id}>
      <input type="checkbox" checked={people.includes(person.id)} onChange={event => setPeople(event.target.checked
        ? [...people, person.id] : people.filter(id => id !== person.id))}/>{person.name}
    </label>)}</fieldset>
  </OperationForm>
}

export function CompletionSummary({ activity, account, campus, review }) {
  const { completion } = activity
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const canReview = isAdmin(account) || (has(account, 'HOD') && account.department === activity.department)
  const allowed = canReview || activity.ownerId === account.id || activity.coordinatorId === account.id
  if (!allowed) return null
  async function download(format) {
    setBusy(true)
    setMessage('')
    try {
      const photos = await Promise.all(completion.photos.map(async reference => {
        const blob = await loadPhoto(reference.id)
        return blob && { ...reference, bytes: new Uint8Array(await blob.arrayBuffer()) }
      }))
      const headers = ['Item', 'Details']
      const rows = [
        ['Event', activity.title], ['Coordinator', activity.coordinator || activity.owner], ['Department', activity.department],
        ['Schedule (IST)', [activity.date, activity.start, activity.end, activity.venue].filter(Boolean).join(' · ')],
        ['Expected / actual participants', [activity.expected ?? '—', completion.actual].join(' / ')],
        ['Budget / actual spend (INR)', [activity.budget ?? '—', completion.spend].join(' / ')], ['Proceedings', completion.proceedings],
        ['Outcomes', completion.outcomes], ['Feedback', completion.feedback], ['Recommendations', completion.recommendations],
        ['Participants', completion.participants.map(id => displayPerson(campus, id)).join(', ')], ['Verification', completion.status],
      ]
      await exportReport(format, activity.title + ' · Activity completion', headers, rows, [activity.year], photos.filter(Boolean))
      if (photos.some(item => !item)) setMessage('Report exported. Some photos are unavailable in this browser.')
    } catch (error) { setMessage(error.message || 'The report could not be exported.') }
    finally { setBusy(false) }
  }
  return <div className="campus-stack">
    <h3>Completion report · {completion.status}</h3>
    <p>{completion.actual} participants · ₹{completion.spend.toLocaleString('en-IN')} spent · {completion.participants.length} linked students</p>
    <p>{completion.proceedings}</p><p>{completion.outcomes}</p>
    {completion.feedback && <p>Feedback · {completion.feedback}</p>}
    {completion.recommendations && <p>Recommendations · {completion.recommendations}</p>}
    <div className="campus-actions">{completion.photos.map(photo => <Action key={photo.id} onClick={() => openPhoto(photo).catch(error => setMessage(error.message))}>{photo.name}</Action>)}</div>
    <div className="campus-actions">{['Word', 'PDF'].map(format => <button className="button button-outline" type="button" key={format}
      disabled={busy} onClick={() => download(format)}>Export {format}</button>)}</div>
    {message && <p role="status">{message}</p>}
    {completion.reviews?.map((item, index) => <p key={index}>{item.date.slice(0, 10)} · {item.actor} · {item.decision} · {item.comment}</p>)}
    {canReview && completion.status === 'Submitted' && <OperationForm onSave={({ decision, criterion, comment, certificates }) => {
      if (!comment.trim()) throw new Error('Enter a verification comment.')
      const verifier = { actor: account.name, date: new Date().toISOString(), decision, comment: comment.trim() }
      const updated = { ...completion, status: decision, certificates: decision === 'Verified' && certificates === 'on',
        reviews: [...(completion.reviews || []), verifier] }
      const evidence = decision === 'Verified' && criterion ? {
        id: 'activity-sar-' + activity.id, activityId: activity.id, criterion, title: activity.title + ' · Completion report',
        year: activity.year, department: activity.department, owner: activity.coordinator || activity.owner, notes: completion.outcomes,
        status: 'Verified', reviewedBy: account.name, reviewedAt: verifier.date, attachments: completion.photos,
      } : null
      return review(updated, evidence)
    }} close={() => setMessage('Review remains pending.')} submit="Record evidence verification">
      <Field name="decision" label="Decision" choices={['Verified', 'Returned']}/>
      <Field name="criterion" label="NBA criterion (optional)" choices={[[ '', 'Do not link to SAR' ], ...catalog.map(item => [criterionKey(item), item.code + ' · ' + item.title])]} required={false}/>
      <Field name="comment" label="Verification comment" maxLength={300}/>
      <label><input name="certificates" type="checkbox"/> Issue verified participation certificates to linked students</label>
    </OperationForm>}
  </div>
}
