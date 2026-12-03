import { useState } from 'react'
import { Panel, Select } from './AcademicWorkspace'
import { Action, dateTime, Field, OperationForm, OperationTable } from './OperationsUI'
import { decisions, departments } from './studentOperations'
import EnrollmentWizard from './EnrollmentWizard'

export function AdmissionsDecisions({ data, update, enroll, students, openStudents }) {
  const [status, setStatus] = useState('')
  const [department, setDepartment] = useState('')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState('')
  const [notice, setNotice] = useState('')
  const [onboarding, setOnboarding] = useState(false)
  const applicant = data.applicants.find(record => record.id === selected)
  const enrolled = students.find(person => person.id === applicant?.studentId)
  const rows = data.applicants.filter(record => (!status || record.status === status) &&
    (!department || record.department === department) &&
    [record.id, record.name, record.programme].some(value => value.toLowerCase().includes(query.trim().toLowerCase())))
    .map(record => ({
      id: record.id, status: 5, cells: [record.id, record.name, record.programme, record.department, record.term, record.status],
    }))
  return <div className="workspace-content academic-workspace" id="applicant-queue">
    <div className="workspace-controls academic-controls">
      <Field label="Search applicants" name="query" placeholder="Name, ID, or programme" required={false}
        value={query} onChange={event => setQuery(event.target.value)}/>
      <Select label="Status" value={status} onChange={setStatus} choices={[[ '', 'All statuses' ], 'Submitted', ...decisions]}/>
      <Select label="Department" value={department} onChange={setDepartment} choices={[[ '', 'All departments' ], ...departments]}/>
    </div>
    {notice && <p role="status" className="academic-message">{notice}</p>}
    {applicant && <Panel title={applicant.name + ' · ' + applicant.status} subtitle={applicant.id + ' · ' + applicant.programme}>
      {enrolled ? <div className="campus-actions"><p>Enrolled as {enrolled.name} · PRN {enrolled.prn}</p>
        <Action onClick={() => openStudents(enrolled.id)}>Open student profile</Action></div> : !onboarding && <OperationForm key={applicant.id + applicant.history.length} close={() => setSelected('')} submit="Record decision"
        onSave={({ decision, reason }) => {
          if (!decisions.includes(decision) || decision === applicant.status) throw new Error('Select a different decision.')
          if (!reason.trim()) throw new Error('Enter a decision reason.')
          const item = { status: decision, reason: reason.trim(), author: 'Admissions admin', date: new Date().toISOString() }
          update({ ...data, applicants: data.applicants.map(record => record.id === applicant.id ?
            { ...record, status: decision, history: [...record.history, item] } : record) })
          setStatus('')
          setNotice('Decision recorded for ' + applicant.name + '.')
        }}>
        <Field label="Decision" name="decision" defaultValue=""
          choices={[[ '', 'Choose decision' ], ...decisions.filter(value => value !== applicant.status)]}/>
        <Field label="Reason" name="reason" maxLength={240}/>
      </OperationForm>}
      {!enrolled && applicant.status === 'Admitted' && !onboarding && <Action onClick={() => setOnboarding(true)}>
        {applicant.onboarding ? 'Resume onboarding' : 'Start onboarding'}
      </Action>}
      <h3>Decision history</h3>
      {applicant.history.length ? <ul className="operation-history">
        {[...applicant.history].reverse().map(record => <li key={record.date + record.status}>
          <b>{record.status}</b> · {record.reason}<small>{record.author} · {dateTime(record.date)}</small>
        </li>)}
      </ul> : <p className="academic-message">No decision has been recorded.</p>}
    </Panel>}
    {onboarding && applicant?.status === 'Admitted' && !enrolled && <EnrollmentWizard key={applicant.id} applicant={applicant} enroll={(...args) => {
      enroll(...args)
      setOnboarding(false)
      setNotice('Student enrolled.')
    }} close={() => setOnboarding(false)} saveDraft={(item, draft, step) => {
      update({ ...data, applicants: data.applicants.map(record => record.id === item.id ? { ...record, onboarding: { draft, step } } : record) })
    }}/>}
    <OperationTable title="Admissions decision queue" headers={['Application', 'Applicant', 'Programme', 'Department', 'Intake', 'Status']}
      rows={rows} filters={[status || 'All statuses', department || 'All departments', query].filter(Boolean)}
      actions={id => <Action onClick={() => { setSelected(id); setOnboarding(false) }}>Review</Action>}/>
  </div>
}
