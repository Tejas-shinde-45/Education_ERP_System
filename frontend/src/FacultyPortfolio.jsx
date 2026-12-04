import { useState } from 'react'
import { Panel } from './AcademicWorkspace'
import { Action, Field, OperationForm } from './OperationsUI'
import { FileView, ProfileAvatar, useRecords } from './StudentServices'
import { service, upload } from './educationServices'
import { WadiaSectionLoader } from './WadiaLoaders'
import { overviewChoice } from './moduleDirectory'

const path = 'faculty-portfolio'
const contactFields = ['Personal email', 'Phone', 'Specialization', 'ORCID', 'Biography']
const groups = [
  ['Qualifications & appointments', [
    ['qualification', 'Qualification', '5.2', ['Degree', 'University', 'Discipline']],
    ['appointment', 'Appointment and teaching experience', '5.3–5.5', ['Institution', 'Designation / cadre', 'Employment type', 'End date or ongoing', 'Teaching or interaction hours']],
  ]],
  ['Professional development', [
    ['membership', 'Professional membership', '6.1.1', ['Society', 'Membership number', 'Level', 'Position / contribution']],
    ['development', 'FDP or STTP', '6.1.2 / 6.1.5', ['Organizer', 'Role (participant / resource person / organizer)', 'Duration / hours', 'Venue']],
    ['mooc', 'MOOC certification', '6.1.4', ['Platform', 'Certificate identifier', 'Duration / hours', 'Score']],
    ['e-content', 'MOOC development and e-content', '6.1.3', ['Platform', 'Contribution', 'Course / resource URL']],
    ['mentoring', 'Student innovation mentoring', '6.1.6', ['Student team', 'Event / project', 'Outcome']],
    ['industry', 'Industry training and collaboration', '6.1.7', ['Organization', 'Role', 'Duration / hours', 'Outcome']],
    ['appraisal', 'Performance appraisal and development', '9.13', ['Assessment year', 'Review authority', 'Development outcome']],
  ]],
  ['Research & recognition', [
    ['publication', 'Research publication, book or chapter', '6.2.1 / 8.3', ['Type (journal / conference / book / chapter)', 'Venue or publisher', 'Authors', 'DOI / ISBN', 'Indexing', 'Institutional affiliation']],
    ['supervision', 'Ph.D. supervision', '6.2.2', ['Scholar', 'University', 'Role', 'Registration / award status']],
    ['ip', 'Patent or copyright', '6.2.3', ['Type (patent / copyright)', 'Application or registration number', 'Jurisdiction', 'Status', 'Inventors or authors']],
    ['prototype', 'Prototype or development work', '6.2.3', ['Project / sponsor', 'Team', 'Outcome']],
    ['grant', 'Research grant or sponsored project', '6.2.4 / 6.2.6', ['Funding agency', 'Sanction reference', 'Type (internal / external)', 'Role (PI / Co-PI)', 'Sanctioned amount (INR)', 'Utilized amount (INR)', 'Status / outcomes']],
    ['consultancy', 'Consultancy', '6.2.5', ['Client', 'Reference', 'Funding received (INR)', 'Outcome']],
    ['award', 'Award or recognition', '', ['Awarding body', 'Level', 'Citation']],
  ]],
]
const categories = groups.flatMap(([, items]) => items)
const categoryInfo = id => categories.find(([key]) => key === id)

export default function FacultyPortfolio({ account, onUpdated }) {
  const { data, error, reload } = useRecords(account, path)
  const [tab, selectTab] = useState(() => overviewChoice(['faculty-evidence'], '') ? groups[0][0] : 'Identity')
  const [editing, setEditing] = useState(null)
  const [category, setCategory] = useState('')
  const [notice, setNotice] = useState('')
  const [removing, setRemoving] = useState(false)
  const [confirmRemoval, setConfirmRemoval] = useState(null)
  const group = groups.find(([name]) => name === tab)?.[1] || []

  async function save(body) {
    await service(account, path, body)
    setEditing(null)
    setNotice('Saved.')
    reload()
    if (body.action === 'identity') onUpdated()
  }

  if (!data) return error
    ? <Panel title="My Profile"><p role="alert">{error}</p><Action onClick={reload}>Retry</Action></Panel>
    : <WadiaSectionLoader message="Loading faculty profile" />

  const identity = { ...data.identity, Designation: data.identity.Designation || account.designation || account.cadre || '' }
  return (
    <Panel title={identity['Full name']} subtitle={[identity.Designation, identity.Department].filter(Boolean).join(' · ')}>
      <div id="faculty-evidence" className="sis-tabs" aria-label="Faculty profile sections">
        {['Identity', ...groups.map(([name]) => name)].map(name =>
          <button key={name} type="button" className={'button ' + (tab === name ? 'button-primary' : 'button-outline')}
            aria-pressed={tab === name} onClick={() => { selectTab(name); setEditing(null); setConfirmRemoval(null); setNotice('') }}>{name}</button>)}
      </div>
      {(notice || error) && <p role="status">{error || notice}</p>}
      {tab === 'Identity' ? <>
        <ProfileAvatar account={account} revision={data.photo} />
        <dl className="sis-fields">
          {Object.entries(identity).map(([label, value]) => <div key={label}><dt><strong>{label}</strong></dt><dd>{value || '—'}</dd></div>)}
        </dl>
        {editing ? <OperationForm close={() => setEditing(null)} onSave={async (_, form) => {
          await save({ action: 'identity', values: Object.fromEntries(contactFields.map(field => [field, form.get(field)])), file: await upload(form.get('photo')) })
        }}>
          {contactFields.map(field => <Field key={field} name={field} label={field} type={field === 'Personal email' ? 'email' : 'text'}
            required={false} maxLength={1000} defaultValue={identity[field] || ''} />)}
          <Field name="photo" label="Profile photo (PNG or JPEG, up to 3 MB)" type="file" accept="image/png,image/jpeg" required={false} />
        </OperationForm> : <Action onClick={() => setEditing('identity')}>Edit contact details and photo</Action>}
      </> : <>
        {!editing && <Action onClick={() => { setCategory(group[0][0]); setEditing({}) }}>Add evidence</Action>}
        {editing && <OperationForm key={editing.id || 'new'} close={() => setEditing(null)} submit="Save evidence"
          onSave={async (fields, form) => {
            const details = Object.fromEntries(categoryInfo(category)[3].map(field => [field, fields[field].trim()]).filter(([, value]) => value))
            await save({ action: 'evidence', id: editing.id, category, title: fields.title, date: fields.date, details,
              file: await upload(form.get('file')) })
          }}>
          <Field name="category" label="Category" choices={group.map(([id, name]) => [id, name])}
            value={category} onChange={event => setCategory(event.target.value)} />
          <Field name="title" label="Title" maxLength={200} defaultValue={editing.title} />
          <Field name="date" label="Activity, award or publication date" type="date" defaultValue={editing.date} />
          {categoryInfo(category)[3].map(field => <Field key={field} name={field} label={field} required={false} maxLength={1000}
            defaultValue={editing.details?.[field]} />)}
          <Field name="file" label={editing.file ? 'Replace PDF (up to 3 MB)' : 'Supporting PDF (up to 3 MB)'} type="file"
            accept=".pdf,application/pdf" required={false} />
        </OperationForm>}
        {data.entries.filter(row => group.some(([id]) => id === row.category)).map(row => {
          const [, label, criterion] = categoryInfo(row.category)
          return <article className="sis-notice" key={row.id}>
            <h3>{row.title}</h3>
            <p>{label} · <time dateTime={row.date}>{row.date}</time>{criterion && ' · NBA ' + criterion}</p>
            <dl className="sis-fields">{Object.entries(row.details).map(([field, value]) =>
              <div key={field}><dt><strong>{field}</strong></dt><dd>{value}</dd></div>)}</dl>
            <FileView account={account} id={row.file} name={row.fileName} />
            {confirmRemoval === row.id ? <div className="sis-tabs">
              <span>Delete this evidence record?</span>
              <button type="button" className="button button-outline" disabled={removing} onClick={async () => {
                setRemoving(true)
                try { await save({ action: 'delete', id: row.id }); setConfirmRemoval(null) }
                catch (failure) { setNotice(failure.message) }
                finally { setRemoving(false) }
              }}>Delete</button>
              <button type="button" className="button button-outline" disabled={removing} onClick={() => setConfirmRemoval(null)}>Cancel</button>
            </div> : <div className="sis-tabs">
              <Action onClick={() => { setCategory(row.category); setEditing(row); setConfirmRemoval(null) }}>Edit</Action>
              <Action onClick={() => setConfirmRemoval(row.id)}>Remove</Action>
            </div>}
          </article>
        })}
        {!editing && !data.entries.some(row => group.some(([id]) => id === row.category)) && <p>No evidence in this section yet.</p>}
      </>}
    </Panel>
  )
}
