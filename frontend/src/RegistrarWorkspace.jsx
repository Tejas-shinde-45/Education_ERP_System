import { useState } from 'react'
import { Plus } from 'lucide-react'
import { Panel, Select } from './AcademicWorkspace'
import { Action, dateTime, Field, OperationForm, OperationTable } from './OperationsUI'
import { cohorts, decisions, departments, terms, weekdays, timetableConflicts } from './studentOperations'
import { timetableActivityConflicts } from './activityOperations'
import EnrollmentWizard from './EnrollmentWizard'

function ClassEditor({ schedule, activities, entry, term, day, role, department, close, save }) {
  const [draft, setDraft] = useState(entry || {
    id: '', term, day: day || weekdays[0], department, cohort: cohorts[0],
    course: '', instructor: '', room: '', start: '09:00', end: '10:00',
  })
  const change = field => event => setDraft(current => ({ ...current, [field]: event.target.value }))
  const conflicts = [...timetableConflicts(draft, schedule), ...timetableActivityConflicts(draft, activities)]
  function submit() {
    const next = { ...draft, course: draft.course.trim(), instructor: draft.instructor.trim(), room: draft.room.trim() }
    if (!next.course || !next.instructor || !next.room) throw new Error('Enter a course, faculty member, and room.')
    if (next.end <= next.start) throw new Error('End time must be later than start time.')
    if (role === 'HOD' && next.department !== department) throw new Error('HOD can edit classes only in the selected department.')
    if (conflicts.length) throw new Error('Resolve the timetable conflicts before saving.')
    save({ ...next, id: entry?.id || crypto.randomUUID() })
  }
  return <Panel title={entry ? 'Edit class' : 'Schedule a class'} subtitle="Checks room, faculty, and cohort overlaps before saving.">
    <OperationForm onSave={submit} close={close} submit="Save class">
      <Field label="Academic term" name="term" choices={terms} value={draft.term} onChange={change('term')}/>
      <Field label="Day of week" name="day" choices={weekdays} value={draft.day} onChange={change('day')}/>
      <Field label="Department" name="department" choices={role === 'HOD' ? [department] : departments} value={draft.department} onChange={change('department')}/>
      <Field label="Cohort" name="cohort" choices={cohorts} value={draft.cohort} onChange={change('cohort')}/>
      <Field label="Course" name="course" maxLength={100} value={draft.course} onChange={change('course')}/>
      <Field label="Faculty member" name="instructor" list="timetable-faculty" maxLength={100} value={draft.instructor} onChange={change('instructor')}/>
      <datalist id="timetable-faculty">{[...new Set(schedule.map(item => item.instructor))].map(name => <option key={name} value={name}/>)}</datalist>
      <Field label="Room" name="room" list="timetable-rooms" maxLength={80} value={draft.room} onChange={change('room')}/>
      <datalist id="timetable-rooms">{[...new Set(schedule.map(item => item.room))].map(room => <option key={room} value={room}/>)}</datalist>
      <Field label="Start time" name="start" type="time" value={draft.start} onChange={change('start')}/>
      <Field label="End time" name="end" type="time" value={draft.end} onChange={change('end')}/>
      {conflicts.length > 0 && <div className="operation-error" role="status">
        <b>Timetable conflict</b>
        <ul>{conflicts.map(({ item, reasons }) => <li key={item.id}>
          {reasons.join(', ')} · {item.course} · {item.department} · {item.start}–{item.end}
        </li>)}</ul>
      </div>}
    </OperationForm>
  </Panel>
}

export function Timetable({ data, update, account, activities = [] }) {
  const role = account.role === 'Super Admin' ? 'Admin' : 'HOD'
  const [department, setDepartment] = useState(role === 'HOD' ? account.department : '')
  const [term, setTerm] = useState(terms[0])
  const [day, setDay] = useState('')
  const [editor, setEditor] = useState(null)
  const [notice, setNotice] = useState('')
  const schedule = data.schedule.filter(item => item.term === term &&
    (!day || item.day === day) && (!department || item.department === department))
    .sort((a, b) => weekdays.indexOf(a.day) - weekdays.indexOf(b.day) || a.start.localeCompare(b.start))
  const headers = ['Day', 'Time', 'Course', 'Faculty', 'Room', 'Department', 'Cohort']
  const rows = schedule.map(item => ({
    id: item.id, cells: [item.day, item.start + '–' + item.end, item.course, item.instructor, item.room, item.department, item.cohort],
  }))
  return <div className="workspace-content academic-workspace">
    <div className="workspace-controls academic-controls">
      <Select label="Department" value={department} onChange={value => { setDepartment(value); setEditor(null) }}
        choices={role === 'Admin' ? [['', 'All departments'], ...departments] : [account.department]}/>
      <Select label="Term" value={term} onChange={value => { setTerm(value); setEditor(null) }} choices={terms}/>
      <Select label="Day" value={day} onChange={setDay} choices={[[ '', 'All days' ], ...weekdays]}/>
      <button className="button button-primary" type="button" onClick={() => setEditor('new')}><Plus size={15}/> Add class</button>
    </div>
    {notice && <p role="status" className="academic-message">{notice}</p>}
    {editor && <ClassEditor key={editor} schedule={data.schedule} activities={activities} entry={data.schedule.find(item => item.id === editor)}
      term={term} day={day} role={role} department={department || departments[0]} close={() => setEditor(null)}
      save={item => {
        update({ ...data, schedule: editor === 'new' ? [...data.schedule, item] : data.schedule.map(row => row.id === item.id ? item : row) })
        setEditor(null)
        setTerm(item.term)
        if (day) setDay(item.day)
        if (department) setDepartment(item.department)
        setNotice('Class saved to the timetable.')
      }}/>}
    <OperationTable title="Weekly timetable" headers={headers} rows={rows} filters={[term, day || 'All days', department || 'All departments']}
      actions={id => <div className="academic-row-actions">
        <Action onClick={() => setEditor(id)}>Edit</Action>
        <Action onClick={() => {
          if (!window.confirm('Remove this class from the demo timetable?')) return
          update({ ...data, schedule: data.schedule.filter(item => item.id !== id) })
          if (editor === id) setEditor(null)
          setNotice('Class removed.')
        }}>Remove</Action>
      </div>}/>
  </div>
}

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
  return <div className="workspace-content academic-workspace">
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
