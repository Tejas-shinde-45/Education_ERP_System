import { useEffect, useState } from 'react'
import { overviewChoice } from './moduleDirectory'
import { accountDegree, accountStatus, emptyAccountFilters, facultyRank, filterChoices, filterRoster, rosterFilterFields, studentClass } from './accountDirectory'
import { ExportButtons, Panel, RecordsTable, Select } from './AcademicWorkspace'
import { Action, dateTime, Field, OperationForm, today } from './OperationsUI'
import { activeYear, activityRegister, attendanceStates, availableCourses, displayPerson, has, isAdmin, listRoles, roster, uid } from './campusData'
import { departmentNames } from './academicData'
import { exportReport } from './academicExports'
import AttendanceImport from './AttendanceImport'
import StudentAttendance from './StudentAttendance.jsx'

const choose = (label, values) => [['', label], ...values]
const row = (id, ...cells) => ({ id, cells })
const display = value => value == null ? '—' : typeof value === 'object' ? JSON.stringify(value) : String(value)
const roles = ['HOD', 'Class Teacher', 'Parent-Teacher', 'Club Authority', 'IQAC', 'Principal']
const accountHeaders = ['Account ID', 'Name', 'Department', 'Programme or designation', 'Batch or cadre', 'Current semester']

async function readImport(event, headers) {
  const file = event.target.files[0]
  event.target.value = ''
  if (!file) return null
  if (file.size > 10 * 1024 * 1024) throw new Error('Choose a file smaller than 10 MB.')
  const XLSX = await import('xlsx')
  const book = XLSX.read(await file.arrayBuffer())
  const [names, ...lines] = XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[0]], { header: 1, defval: '' })
  if (!headers.every((header, index) => String(names?.[index] || '').trim() === header)) throw new Error('Use the template column headers in the same order.')
  return lines.map((line, index) => ({ row: index + 2, values: headers.map((_, column) => String(line[column] ?? '').trim()) }))
    .filter(item => item.values.some(Boolean))
}

function Register({ title, headers, rows, actions, children, id, tableKey }) {
  return <Panel title={title} subtitle={rows.length + ' records'} id={id}>
    {children}
    <ExportButtons title={title} headers={headers} rows={rows.map(item => item.cells)}/>
    <RecordsTable key={tableKey} headers={headers} rows={rows} actions={actions}/>
  </Panel>
}

export function CampusOverview({ campus, registers, account, navigate }) {
  const courses = availableCourses(campus, account)
  const visible = new Set(courses.map(course => course.id))
  const own = account.role === 'Student'
  const attendance = own ? [] : campus.attendance.filter(item => visible.has(item.courseId))
    .flatMap(item => Object.values(item.entries))
    .filter(value => value && value !== 'Excused')
  const marks = campus.assessments.filter(item => visible.has(item.courseId))
    .flatMap(item => (own ? [item.marks[account.id]] : Object.values(item.marks))
      .filter(value => value != null).map(value => value * 100 / item.maximum))
  const percent = (numerator, denominator) => denominator ? Math.round(numerator * 100 / denominator) + '%' : '—'
  return <div className="academic-workspace campus-stack">
    <div className="workspace-controls academic-controls">
      <Panel title={String(courses.length)} subtitle={own ? 'Registered course sections' : 'Visible course sections'}/>
      {!own && <Panel title={percent(attendance.filter(value => ['Present', 'Late'].includes(value)).length, attendance.length)} subtitle="Recorded attendance"/>}
      <Panel title={percent(marks.reduce((sum, value) => sum + value, 0), marks.length * 100)} subtitle="Average assessment result"/>
    </div>
    <div className={own ? 'student-attendance-layout' : undefined}>
      <Register title={own ? 'My courses' : 'Teaching sections'} headers={['Course', 'Department', 'Instructor']}
        rows={courses.map(course => row(course.id, course.title, course.department, displayPerson(campus, course.facultyId)))}>
        <div className="campus-actions">
          <Action onClick={() => navigate('Academics')}>Open Academics</Action>
          <Action onClick={() => navigate('Examinations')}>Assessment marks</Action>
          <Action onClick={() => navigate(own ? 'Student profile' : 'Mentoring & student support')}>{own ? 'My student profile' : 'Student support'}</Action>
        </div>
      </Register>
      {own && <StudentAttendance campus={campus} account={account} courses={courses}/>}
    </div>
    {has(account, 'HOD') && <Panel title="Department activity review" subtitle={String((registers[activityRegister] || [])
      .filter(item => item.department === account.department && item.status === 'Submitted').length) + ' proposals awaiting HOD review'}>
      <Action onClick={() => navigate('Activities & approvals')}>Open activity queue</Action>
    </Panel>}
  </div>
}

function RosterFilters({ accounts, role, filters, onChange, onRoleChange, children }) {
  const searchLabel = role === 'Student' ? 'Search students' : role === 'Faculty' ? 'Search faculty' : 'Search accounts'
  const options = role ? accounts.filter(person => person.role === role) : accounts
  const fields = rosterFilterFields(role)
  return <div className="workspace-controls academic-controls roster-filters">
    {onRoleChange && <Select label="Account role" value={role} onChange={onRoleChange}
      choices={choose('All roles', [...new Set(['Student', 'Faculty', ...accounts.map(person => person.role)])])}/>}
    <Field label={searchLabel} name="roster-search" type="search" required={false}
      placeholder={role === 'Student' ? 'Name, PRN or roll number' : 'Name or account ID'}
      value={filters.query} onChange={event => onChange({ ...filters, query: event.target.value })}/>
    {fields.map(([key, label, value]) => {
      const matches = filterChoices(options, value)
      const values = key === 'rank' ? [...new Set(['Assistant Professor', 'Associate Professor', 'Professor', ...matches])] : matches
      return <Select key={key} label={label} value={filters[key]} choices={choose('All', values)}
        onChange={next => onChange({ ...filters, [key]: next })}/>
    })}
    {Object.values(filters).some(Boolean) && <button type="button" className="button button-outline"
      onClick={() => onChange(emptyAccountFilters)}>Clear filters</button>}
    {children}
  </div>
}

export function Directory({ campus, role, navigate, degree = '' }) {
  const [filters, setFilters] = useState(emptyAccountFilters)
  const student = role === 'Student'
  const scopedAccounts = degree ? campus.accounts.filter(person => accountDegree(person) === degree) : campus.accounts
  const people = filterRoster(scopedAccounts, filters, role)
  return <div className="academic-workspace campus-stack">
    <RosterFilters accounts={scopedAccounts} role={role} filters={filters} onChange={setFilters}>
      <Action onClick={() => navigate('Users & audit')}>Manage accounts and imports</Action>
      {student && <Action onClick={() => navigate('Admissions decisions')}>Admissions decisions</Action>}
    </RosterFilters>
    <Register title={student ? 'Student directory' : 'Faculty directory'}
      tableKey={JSON.stringify(filters)}
      headers={['ID', 'Name', 'Department', ...(student ? ['Programme', 'Academic year', 'Class / division'] : ['Rank / designation', 'Assigned sections']), 'Status']}
      rows={people.map(person => {
        const details = student ? studentClass(person) : null
        const academic = student ? [person.program || '—', details.year || '—', details.division || '—'] :
          [facultyRank(person) || '—', campus.courses.filter(course => course.facultyId === person.id).length]
        return row(person.id, person.prn || person.id, person.name, person.department, ...academic, accountStatus(person))
      })}/>
  </div>
}

export function Teaching({ campus, account, save, mode, initialCourse = '' }) {
  const courses = availableCourses(campus, account)
  const [selected, setSelected] = useState(initialCourse)
  const [edit, setEdit] = useState(null)
  const [manage, setManage] = useState(false)
  const [importing, setImporting] = useState(false)
  const course = courses.find(item => item.id === selected) || courses[0]
  const marks = mode === 'marks'
  const field = marks ? 'assessments' : 'attendance'
  if (!course) return <Panel title="No courses assigned" subtitle="Assigned sections appear here."/>
  const records = campus[field].filter(record => record.courseId === course.id)
  const people = course.studentIds.filter(id => account.role !== 'Student' || account.id === id)
  const title = marks ? 'Assessment marks' : 'Course attendance'
  const headers = [marks ? 'Assessment' : 'Date', ...(marks ? ['Maximum'] : ['Topic']), ...people.map(id => displayPerson(campus, id))]
  const studentAttendance = !marks && account.role === 'Student'
  const shownRecords = studentAttendance ? records.filter(record => record.entries[account.id]) : records
  const rows = shownRecords.map(record => row(record.id, ...(marks ? [record.title, record.maximum] : [record.date, record.topic]),
    ...people.map(id => (marks ? record.marks[id] : record.entries[id]) ?? '—')))
  const existing = records.find(record => record.id === edit)
  const canEdit = account.role !== 'Student'
  const admin = isAdmin(account)
  const semesterTotals = (campus.attendanceImports || []).filter(item => item.courseId === course.id && people.includes(item.studentId))
  function selectCourse(id) {
    setSelected(id)
    setEdit(null)
    setImporting(false)
  }
  function saveCourse(fields) {
    const id = fields.code.trim().toUpperCase()
    const title = fields.title.trim()
    const faculty = campus.accounts.find(person => person.id === fields.facultyId && person.active && person.role === 'Faculty')
    if (!id || !title || !faculty || courses.some(item => item.id === id)) throw new Error('Enter a unique course code, title, and active instructor.')
    const studentIds = campus.accounts.filter(person => person.role === 'Student' && person.active && fields[person.id]).map(person => person.id)
    if (!studentIds.length) throw new Error('Select at least one student.')
    const next = { id, title: id + ' · ' + title, department: faculty.department, facultyId: faculty.id, studentIds }
    save('courses', [...campus.courses, next], 'Created course section', id, null, next)
    setSelected(id)
    setManage(false)
  }
  function registerStudent({ studentId }) {
    const person = campus.accounts.find(item => item.id === studentId && item.active && item.role === 'Student')
    if (!person || people.includes(studentId)) throw new Error('Choose an active student who is not already registered.')
    const next = { ...course, studentIds: [...course.studentIds, studentId] }
    save('courses', campus.courses.map(item => item.id === course.id ? next : item), 'Registered student', course.id, course, next)
  }
  function submit(fields) {
    const maximum = Number(fields.maximum)
    if (marks && (!Number.isFinite(maximum) || maximum <= 0)) throw new Error('Maximum marks must be greater than zero.')
    const results = Object.fromEntries(people.map(id => {
      const value = fields[id]
      if (marks && (value === '' || !Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > maximum)) {
        throw new Error('Marks for ' + displayPerson(campus, id) + ' must be between zero and the assessment maximum.')
      }
      return [id, marks ? Number(value) : value]
    }))
    const id = marks ? (existing?.id || uid()) : course.id + ':' + fields.date
    if (!marks && records.some(record => record.id === id && record.id !== existing?.id)) {
      throw new Error('An attendance session already exists for that date. Edit the existing session.')
    }
    const record = { id, courseId: course.id, year: activeYear, ...(marks
      ? { title: fields.title.trim(), maximum, marks: results }
      : { date: fields.date, topic: fields.topic.trim(), entries: results }) }
    if (!marks) {
      const now = new Date().toISOString()
      record.year = existing?.year || course.year || activeYear
      record.entryUpdatedAt = { ...existing?.entryUpdatedAt }
      for (const [studentId, status] of Object.entries(results)) {
        if (existing?.date !== fields.date || existing?.entries[studentId] !== status) record.entryUpdatedAt[studentId] = now
      }
    }
    if (!(record.title || record.topic)) throw new Error('Enter an assessment title or session topic.')
    save(field, [...campus[field].filter(item => item.id !== existing?.id), record], existing ? 'Updated' : 'Created', id, existing, record)
    setEdit(null)
  }
  return <div className="academic-workspace campus-stack">
    <div className="workspace-controls academic-controls">
      <Select label="Course section" value={course.id} onChange={selectCourse} choices={courses.map(item => [item.id, item.title])}/>
      {canEdit && <Action onClick={() => { setEdit('new'); setManage(false); setImporting(false) }}>{marks ? 'New assessment' : 'Record attendance'}</Action>}
      {admin && !marks && <Action onClick={() => { setManage(!manage); setEdit(null); setImporting(false) }}>Manage course sections</Action>}
      {canEdit && !marks && <Action onClick={() => { setImporting(!importing); setEdit(null); setManage(false) }}>Import attendance workbook</Action>}
    </div>
    {importing && canEdit && !marks && <AttendanceImport campus={campus} courses={courses} save={save} close={() => setImporting(false)}/>}
    {manage && admin && <Panel title="Course sections and registrations" subtitle="Assign an instructor and manage the course roster.">
      <OperationForm onSave={saveCourse} close={() => setManage(false)} submit="Create course section">
        <Field name="code" label="Course code" maxLength={24}/>
        <Field name="title" label="Section title" maxLength={120}/>
        <Field name="facultyId" label="Assigned instructor" choices={choose('Choose faculty', campus.accounts.filter(person => person.role === 'Faculty' && person.active).map(person => [person.id, person.name]))}/>
        <fieldset className="campus-addons"><legend>Register students</legend>
          {campus.accounts.filter(person => person.role === 'Student' && person.active).map(person =>
            <label key={person.id}><input type="checkbox" name={person.id}/>{person.name}</label>)}
        </fieldset>
      </OperationForm>
      <OperationForm key={course.id} onSave={registerStudent} close={() => setManage(false)} submit="Register in selected section">
        <Field name="studentId" label={'Add student to ' + course.id} choices={choose('Choose student', campus.accounts.filter(person =>
          person.role === 'Student' && person.active && !people.includes(person.id)).map(person => [person.id, person.name]))}/>
      </OperationForm>
    </Panel>}
    {edit && canEdit && <Panel title={existing ? 'Edit ' + title.toLowerCase() : title} subtitle={course.title}>
      <OperationForm key={course.id + edit} onSave={submit} close={() => setEdit(null)}>
        {marks ? <>
          <Field name="title" label="Assessment title" defaultValue={existing?.title}/>
          <Field name="maximum" label="Maximum marks" type="number" min="1" max="1000" defaultValue={existing?.maximum ?? 100}/>
        </> : <>
          <Field name="date" label="Session date" type="date" defaultValue={existing?.date || today()} max={today()}/>
          <Field name="topic" label="Session topic" defaultValue={existing?.topic}/>
        </>}
        {people.map(id => marks
          ? <Field key={id} name={id} label={displayPerson(campus, id)} type="number" min="0" step="0.01" defaultValue={existing?.marks[id]}/>
          : <Field key={id} name={id} label={displayPerson(campus, id)} choices={attendanceStates} defaultValue={existing?.entries[id] || 'Present'}/>)}
      </OperationForm>
    </Panel>}
    <div className={studentAttendance ? 'student-attendance-layout' : undefined}>
      <div className="student-attendance-records">
        <Register title={title} headers={headers} rows={rows} actions={canEdit ? id => <Action onClick={() => setEdit(id)}>Edit</Action> : undefined}/>
        {!marks && <Register title="Imported semester attendance" headers={['Student', 'Year', 'Semester', 'Conducted', 'Attended', 'Attendance (%)', 'Workbook']}
          rows={semesterTotals.map(item => row(item.id, displayPerson(campus, item.studentId), item.year, item.semester, item.conducted, item.attended,
            Math.round(item.attended * 10000 / item.conducted) / 100, item.filename))}/>}
      </div>
      {studentAttendance && <StudentAttendance key={course.id} campus={campus} account={account} courses={courses} course={course} onCourseChange={selectCourse}/>}
    </div>
  </div>
}

import { EmergencyContact, useRecords } from './StudentServices'
import { service } from './educationServices'
import { WadiaSectionLoader } from './WadiaLoaders'

export function Mentoring({ campus, account, save, activities = [], initialStudent = '' }) {
  const people = roster(campus, account)
  const ids = new Set(people.map(person => person.id))
  const [student, setStudent] = useState(initialStudent)
  const [query, setQuery] = useState('')
  const [mode, setMode] = useState(initialStudent ? 'profile' : '')
  const [notice, setNotice] = useState('')
  const current = people.find(person => person.id === student) || people[0]
  const students = people.filter(person => [person.name, person.id, person.department, person.program].some(value => value?.toLowerCase().includes(query.toLowerCase())))
  const faculty = campus.accounts.filter(person => person.role === 'Faculty' && person.active)
  const admins = isAdmin(account)
  const assignments = campus.mentors.filter(item => ids.has(item.studentId) && (admins || item.facultyId === account.id))
  const support = campus.support.filter(item => item.studentId === current?.id && (account.role !== 'Student' || ['Evidence', 'Activity'].includes(item.type)))
  const participation = activities.filter(item => item.completion?.status === 'Verified' && item.completion.participants.includes(current?.id))
  function saveSupport(fields) {
    if (!fields.title.trim() || !fields.notes.trim()) throw new Error('Enter a title and details.')
    const record = { ...fields, id: uid(), studentId: current.id, authorId: account.id, state: fields.type === 'Follow-up' ? 'Open' : fields.type === 'Evidence' ? 'Submitted' : 'Recorded' }
    save('support', [...campus.support, record], 'Created', record.id, null, record)
    setMode('')
  }
  function saveAssignment(fields) {
    if (!faculty.some(person => person.id === fields.facultyId) || !ids.has(fields.studentId)) throw new Error('Choose an active faculty member and student.')
    if (assignments.some(item => item.active && item.studentId === fields.studentId && item.facultyId === fields.facultyId)) throw new Error('This mentor is already assigned.')
    const record = { ...fields, id: uid(), year: activeYear, active: true }
    save('mentors', [...campus.mentors, record], 'Assigned', record.id, null, record)
    setMode('')
  }
  async function importAssignments(event) {
    try {
      const lines = await readImport(event, ['Student ID', 'Faculty ID'])
      if (!lines) return
      const added = []
      const errors = []
      lines.forEach(({ row, values: [studentId, facultyId] }) => {
        if (!ids.has(studentId) || !faculty.some(person => person.id === facultyId)) errors.push('Row ' + row + ': unknown student or active faculty ID.')
        else if ([...assignments, ...added].some(item => item.active && item.studentId === studentId && item.facultyId === facultyId)) errors.push('Row ' + row + ': duplicate assignment.')
        else added.push({ id: uid(), studentId, facultyId, year: activeYear, active: true })
      })
      if (errors.length) throw new Error(errors.join(' '))
      if (!added.length) throw new Error('The file contains no assignments.')
      save('mentors', [...campus.mentors, ...added], 'Imported', 'Mentor assignments', null, added)
      setNotice(added.length + ' assignments imported.')
    } catch (error) { setNotice(error.message) }
  }
  function updateRecord(field, records, id, changes, action) {
    const before = records.find(item => item.id === id)
    const after = { ...before, ...changes }
    save(field, records.map(item => item.id === id ? after : item), action, id, before, after)
  }
  return <div className="academic-workspace campus-stack">
    <div className="workspace-controls academic-controls">
      <Field label="Find student" name="search" required={false} value={query} onChange={event => setQuery(event.target.value)}/>
      {admins && <Action onClick={() => setMode('assignment')}>Assign mentor</Action>}
    </div>
    <Register id="mentor-roster" title={account.role === 'Student' ? 'My student profile' : 'Student roster'} headers={['Student ID', 'Student', 'Programme', 'Department', 'Year']}
      rows={students.map(person => row(person.id, person.id, person.name, person.program, person.department, person.year))}
      actions={id => <Action onClick={() => { setStudent(id); setMode('profile') }}>Open profile</Action>}/>
    {current && mode === 'profile' && <Panel title={current.name} subtitle={[current.id, current.program, current.department, current.year].filter(Boolean).join(' · ')}>
      <EmergencyContact key={current.id} account={account} student={current.id}/>
    </Panel>}
    {current && <Register id="mentor-participation" title={current.name + ' · verified participation'} headers={['Event', 'Date', 'Department', 'Certificate']}
      rows={participation.map(item => row(item.id, item.title, item.date, item.department, item.completion.certificates ? 'Verified' : '—'))}
      actions={id => {
        const item = participation.find(activity => activity.id === id)
        return item.completion.certificates && <Action onClick={() => exportReport('PDF', 'Demo participation certificate', ['Student', 'Activity', 'Date', 'Verified by'],
          [[current.name, item.title, item.date, item.completion.reviews.at(-1)?.actor]], [item.year]).catch(error => setNotice(error.message))}>Certificate PDF</Action>
      }}/>}
    {notice && <p role="status" className="academic-message">{notice}</p>}
    {current && <Register id="mentor-support" title={current.name + ' · support history'} headers={['Date', 'Type', 'Title', 'Details', 'Recorded by', 'Status']}
      rows={support.map(item => row(item.id, item.date, item.type, item.title, item.notes, displayPerson(campus, item.authorId), item.state))}
      actions={id => {
        const item = support.find(record => record.id === id)
        if (account.role === 'Student') return null
        if (item.state === 'Open') return <Action onClick={() => updateRecord('support', campus.support, id, { state: 'Completed' }, 'Completed follow-up')}>Complete</Action>
        if (item.state === 'Submitted' && item.type === 'Evidence') return <>
          <Action onClick={() => updateRecord('support', campus.support, id, { state: 'Verified' }, 'Verified evidence')}>Verify</Action>
          <Action onClick={() => updateRecord('support', campus.support, id, { state: 'Rejected' }, 'Rejected evidence')}>Reject</Action>
        </>
        return null
      }}>
      {mode !== 'support' && <Action onClick={() => setMode('support')}>{account.role === 'Student' ? 'Submit evidence' : 'Add support record'}</Action>}
      {mode === 'support' && <OperationForm key={current.id} onSave={saveSupport} close={() => setMode('')}>
        <Field name="type" label="Record type" choices={account.role === 'Student' ? ['Evidence'] : ['Check-in', 'Follow-up', 'Evidence', 'Activity', 'Parent–teacher meeting']}/>
        <Field name="date" label="Record or follow-up date" type="date" defaultValue={today()}/>
        <Field name="title" label="Title" maxLength={120}/>
        <Field name="notes" label="Details or evidence link" maxLength={500}/>
      </OperationForm>}
    </Register>}
    {account.role !== 'Student' && <Register id="mentor-assignments" title="Mentor assignments" headers={['Student ID', 'Faculty ID', 'Student', 'Mentor', 'Year', 'Status']}
      rows={assignments.map(item => row(item.id, item.studentId, item.facultyId, displayPerson(campus, item.studentId), displayPerson(campus, item.facultyId), item.year, item.active ? 'Active' : 'Inactive'))}
      actions={admins ? id => assignments.find(item => item.id === id)?.active && <Action onClick={() => updateRecord('mentors', campus.mentors, id, { active: false }, 'Deactivated assignment')}>Deactivate</Action> : undefined}>
      {admins && <div className="workspace-controls academic-controls">
        <ExportButtons title="Mentor assignment template" headers={['Student ID', 'Faculty ID']} rows={[[people[0]?.id || '', faculty[0]?.id || '']]}/>
        <Field name="assignments" label="Import CSV or Excel" type="file" accept=".csv,.xlsx,.xls" required={false} onChange={importAssignments}/>
      </div>}
      {notice && <p role="status" className="academic-message">{notice}</p>}
      {mode === 'assignment' && admins && <OperationForm onSave={saveAssignment} close={() => setMode('')}>
        <Field name="studentId" label="Student" choices={choose('Select student', people.map(person => [person.id, person.name]))}/>
        <Field name="facultyId" label="Mentor" choices={choose('Select faculty', faculty.map(person => [person.id, person.name]))}/>
      </OperationForm>}
    </Register>}
  </div>
}

export function Administration({ campus, account, save, degree = '' }) {
  const [tab, setTab] = useState(() => overviewChoice(['Accounts', 'Audit trail'], 'Accounts'))
  const [edit, setEdit] = useState('')
  const [query, setQuery] = useState('')
  const [accountRole, setAccountRole] = useState('')
  const [accountFilters, setAccountFilters] = useState(emptyAccountFilters)
  const [date, setDate] = useState('')
  const [importRole, setImportRole] = useState('Student')
  const [notice, setNotice] = useState('')
  useEffect(() => {
    setAccountFilters(emptyAccountFilters)
  }, [degree])
  const existing = campus.accounts.find(item => item.id === edit)
  if (!isAdmin(account)) return <Panel title="Administrator access" subtitle="Select an administrator demo account to manage users."/>
  const scopedAccounts = degree ? campus.accounts.filter(person =>
    !['Student', 'Faculty'].includes(person.role) || accountDegree(person) === degree) : campus.accounts
  const visibleAccounts = filterRoster(scopedAccounts, accountFilters, accountRole)
  const detailHeaders = accountRole === 'Student' ? ['PRN', 'Roll number', 'Academic year', 'Class / division', 'Programme', 'Batch'] :
    accountRole === 'Faculty' ? ['Rank / designation'] : []
  function changeAccountRole(role) {
    setAccountRole(role)
    setAccountFilters(current => ({ ...emptyAccountFilters, query: current.query, status: current.status }))
  }
  const events = campus.audit.filter(item => (!date || item.date.slice(0, 10) === date) &&
    [item.actor, item.action, item.area, item.target].some(value => value.toLowerCase().includes(query.toLowerCase())))
  async function submit(fields, form) {
    const name = fields.name.trim()
    const id = existing?.id || fields.id.trim()
    if (!id || !name || (!existing && campus.accounts.some(item => item.id.toLowerCase() === id.toLowerCase()))) throw new Error('Enter a name and a unique account ID.')
    const addons = [...roles, 'Faculty Coordinator'].filter(role => fields[role] === 'on')
    const role = existing?.role || fields.role
    if (role !== 'Super Admin' && !fields.department) throw new Error('Choose a department for this account.')
    if (role === 'Student' && addons.some(item => item !== 'Club Authority') ||
      role === 'Faculty' && addons.some(item => !['HOD', 'Class Teacher', 'Parent-Teacher', 'Faculty Coordinator'].includes(item)) ||
      role === 'Super Admin' && addons.some(item => !['IQAC', 'Principal'].includes(item))) throw new Error('The selected permission add-ons do not apply to this account role.')
    const next = { ...existing, id, name, role, department: fields.department, active: fields.status === 'Active', addons }
    if (id === account.id && (!next.active || !next.addons.includes('Principal') || !next.addons.includes('IQAC'))) throw new Error('Keep the active administrator enabled with IQAC and Principal permissions.')
    await service(account, 'clubs/accounts/' + encodeURIComponent(id), {
      account: next, clubIds: form.getAll('clubId'), designation: fields.clubTitle,
    })
    save('accounts', existing ? campus.accounts.map(item => item.id === id ? next : item) : [...campus.accounts, next],
      existing ? 'Updated account' : 'Created account', id, existing, next)
    setEdit('')
  }
  async function importAccounts(event) {
    try {
      const lines = await readImport(event, accountHeaders)
      if (!lines) return
      const errors = []
      const added = []
      const ids = new Set(campus.accounts.map(person => person.id.toLowerCase()))
      for (const { row, values: [id, name, department, description, group, semester] } of lines) {
        if (!id || !name || !departmentNames.includes(department) || !description || !group ||
          (importRole === 'Student' && (!/^\d+$/.test(semester) || Number(semester) < 1 || Number(semester) > 12))) {
          errors.push('Row ' + row + ': complete the required fields, using a recognised department and a valid semester for students.')
          continue
        }
        if (ids.has(id.toLowerCase())) {
          errors.push('Row ' + row + ': account ID already exists.')
          continue
        }
        ids.add(id.toLowerCase())
        added.push({ id, name, department, role: importRole, active: true, addons: [], ...(importRole === 'Student'
          ? { program: description, batch: group, semester: Number(semester), year: 'Year ' + Math.ceil(Number(semester) / 2) }
          : { designation: description, cadre: group }) })
      }
      if (errors.length) throw new Error(errors.join(' '))
      if (!added.length) throw new Error('The file contains no accounts.')
      save('accounts', [...campus.accounts, ...added], 'Imported accounts', importRole, null, added)
      setNotice(added.length + ' accounts imported.')
    } catch (error) { setNotice(error.message) }
  }
  return <div className="academic-workspace campus-stack">
    <div className="workspace-controls academic-controls">
      <Select label="Administration" value={tab} onChange={setTab} choices={['Accounts', 'Audit trail']}/>
      {tab === 'Accounts' ? <Action onClick={() => setEdit('new')}>New account</Action> : <>
        <Field label="Search audit trail" name="query" required={false} value={query} onChange={event => setQuery(event.target.value)}/>
        <Field label="Audit date (UTC)" name="date" type="date" required={false} value={date} onChange={event => setDate(event.target.value)}/>
      </>}
    </div>
    {tab === 'Accounts' ? <>
      <Panel title="Student and faculty import" subtitle="Use the template to add demo accounts in bulk. A file with validation errors leaves the roster unchanged.">
        <div className="workspace-controls academic-controls">
          <Select label="Account type" value={importRole} onChange={role => { setImportRole(role); setNotice('') }} choices={['Student', 'Faculty']}/>
          <ExportButtons title={importRole + ' import template'} headers={accountHeaders}
            rows={importRole === 'Student' ? [['DEMO-NEW-STUDENT', 'Demo Learner', departmentNames[0], 'B.Tech Computer Science', 'A', 2]]
              : [['DEMO-NEW-FACULTY', 'Demo Lecturer', departmentNames[0], 'Lecturer', 'Assistant Professor', '']]}/>
          <Field label="Import CSV or Excel" name="accounts" type="file" accept=".csv,.xlsx,.xls" required={false} onChange={importAccounts}/>
          <ExportButtons title={importRole + ' roster'} headers={accountHeaders}
            rows={scopedAccounts.filter(person => person.role === importRole).map(person =>
              [person.id, person.name, person.department, person.program || person.designation, person.batch || person.cadre, person.semester])}/>
        </div>
        {notice && <p role="status" className="academic-message">{notice}</p>}
      </Panel>
      {edit && <Panel title={existing ? 'Edit demo account' : 'New demo account'} subtitle="Accounts are used to preview access inside this browser.">
        <AccountEditor key={edit} existing={existing} account={account} submit={submit} close={() => setEdit('')}/>
      </Panel>}
      <Register title="Users and permissions" tableKey={JSON.stringify([accountRole, accountFilters])}
        headers={['Account', 'Name', 'Role', 'Department', ...detailHeaders, 'Add-ons', 'Status']}
        rows={visibleAccounts.map(item => {
          const details = studentClass(item)
          const academic = accountRole === 'Student' ? [item.prn, item.rollNumber, details.year, details.division, item.program, item.batch] :
            accountRole === 'Faculty' ? [facultyRank(item)] : []
          return row(item.id, item.id, item.name, item.role, item.department || 'Institute', ...academic.map(value => value || '—'),
            item.addons.join(', '), accountStatus(item))
        })}
        actions={id => <Action onClick={() => setEdit(id)}>Edit</Action>}>
        <RosterFilters accounts={scopedAccounts} role={accountRole} filters={accountFilters}
          onChange={setAccountFilters} onRoleChange={changeAccountRole}/>
      </Register>
    </> : <Register title="Audit trail" headers={['Time', 'Actor', 'Action', 'Area', 'Record', 'Before', 'After']}
      rows={events.map(item => row(item.id, dateTime(item.date), item.actor, item.action, item.area, item.target, display(item.before), display(item.after)))}/>}
  </div>
}

function AccountEditor({ existing, account, submit, close }) {
  const { data, error } = useRecords(account, 'clubs/accounts/' + encodeURIComponent(existing?.id || 'new'))
  if (!data) return error ? <p role="alert">{error}</p> : <WadiaSectionLoader height="10rem" message="Loading club assignments"/>
  return <AccountFields existing={existing} clubs={data.clubs} memberships={data.memberships} submit={submit} close={close}/>
}

function AccountFields({ existing, clubs, memberships, submit, close }) {
  const [role, setRole] = useState(existing?.role || listRoles[0])
  const [clubRole, setClubRole] = useState(Boolean(memberships.length || existing?.addons.some(role =>
    ['Faculty Coordinator', 'Club Authority'].includes(role))))
  const assigned = memberships.map(membership => membership.club_id)
  const baseRoles = role === 'Faculty' ? ['HOD', 'Class Teacher', 'Parent-Teacher'] : role === 'Super Admin' ? ['IQAC', 'Principal'] : []
  return <OperationForm onSave={submit} close={close}>
          {!existing && <Field name="id" label="Account ID" maxLength={30}/>}
          <Field name="name" label="Display name" defaultValue={existing?.name} maxLength={120}/>
          {!existing && <Field name="role" label="Base role" choices={listRoles} value={role} onChange={event => { setRole(event.target.value); setClubRole(false) }}/>}
          <Field name="department" label="Department" choices={choose('Institute-wide', departmentNames)} defaultValue={existing?.department || ''} required={false}/>
          <Field name="status" label="Account status" choices={['Active', 'Inactive']} defaultValue={existing?.active === false ? 'Inactive' : 'Active'}/>
          <fieldset className="campus-addons" key={role}><legend>Permission add-ons</legend>{baseRoles.map(addon =>
            <label key={addon}><input type="checkbox" name={addon} defaultChecked={existing?.addons.includes(addon)}/>{addon === 'HOD' ? 'Is HOD' : addon}</label>)}
            {role !== 'Super Admin' && <label><input type="checkbox" name={role === 'Faculty' ? 'Faculty Coordinator' : 'Club Authority'}
              checked={clubRole} onChange={event => setClubRole(event.target.checked)}/>
              {role === 'Faculty' ? 'Is Faculty Coordinator' : 'Is Student Club Coordinator / Club Head'}</label>}
          </fieldset>
          {clubRole && role === 'Faculty' && <fieldset className="campus-addons"><legend>Assigned clubs</legend>
            {clubs.map(club => <label key={club.id}><input name="clubId" type="checkbox" value={club.id} defaultChecked={assigned.includes(club.id)}/>{club.name}</label>)}
          </fieldset>}
          {clubRole && role === 'Student' && <>
            <Field name="clubId" label="Assigned club" choices={choose('Choose club', clubs.map(club => [club.id, club.name]))} defaultValue={assigned[0] || ''}/>
            <Field name="clubTitle" label="Club designation" maxLength={90} defaultValue={memberships[0]?.role_title || ''}/>
          </>}
  </OperationForm>
}
