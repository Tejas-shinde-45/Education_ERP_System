import { useState } from 'react'
import { ExportButtons, Panel, RecordsTable, Select } from './AcademicWorkspace'
import { Action, Field, OperationForm, dateTime } from './OperationsUI'
import { activeYear, isAdmin, roster, uid } from './campusData'
import { years } from './academicData'
import { demoGrading, gradeAttempt, gradeStats, publishResult, resultHistory } from './semesterGrading'

const semesters = Array.from({ length: 12 }, (_, index) => String(index + 1))
const headers = ['Course', 'Attempt', 'Credits', 'Internal', 'External', 'Lab', 'Total', 'Grade', 'Grade points']

export default function SemesterResults({ campus, account, save }) {
  const [selected, setSelected] = useState('')
  const [year, setYear] = useState(activeYear)
  const [semester, setSemester] = useState('1')
  const [editing, setEditing] = useState('')
  const [startCorrection, setStartCorrection] = useState(false)
  const [notice, setNotice] = useState('')
  const students = roster(campus, account)
  const student = students.find(person => person.id === selected) || students[0]
  const admin = isAdmin(account)
  const results = campus.semesterResults || []
  if (!student) return <Panel title="Semester results" subtitle="Your visible students will appear here."/>
  const { published, cumulative, backlogs } = resultHistory(results, student.id)
  const before = published.find(item => item.year === year && item.semester === semester)
  const draft = admin ? results.find(item => item.studentId === student.id && item.year === year && item.semester === semester && item.status === 'Draft') : undefined
  const active = draft || before
  const history = results.filter(item => admin && item.studentId === student.id && item.year === year && item.semester === semester && item.status === 'Superseded')
  const original = draft?.attempts.find(item => item.id === editing)
  const nameOf = id => campus.courses.find(course => course.id === id)?.title || id
  const cells = attempt => [nameOf(attempt.courseId), attempt.attemptNumber, attempt.credits, attempt.internal, attempt.external,
    attempt.lab ?? '—', attempt.total, attempt.grade, attempt.points]
  const transcriptRows = published.flatMap(result => result.attempts.map(item => [result.year, result.semester, ...cells(item), gradeStats(result.attempts).gpa]))
  const eligible = campus.courses.filter(course => course.studentIds.includes(student.id) || backlogs.some(item => item.courseId === course.id))
  const archivedAttempts = published.flatMap(item => item.attempts)
  function switchView(setter, value) { setter(value); setEditing(''); setStartCorrection(false); setNotice('') }
  function newDraft(reason = '') {
    const item = { id: uid(), studentId: student.id, year, semester, status: 'Draft', attempts: before?.attempts || [],
      ...(before ? { replacesId: before.id, reason } : {}) }
    save('semesterResults', [...results, item], before ? 'Opened result correction' : 'Opened semester result', item.id, before, item)
    setStartCorrection(false)
  }
  function saveAttempt(fields) {
    const courseId = original?.courseId || fields.courseId
    if (!eligible.some(course => course.id === courseId) && !original) throw new Error('Choose a registered course or backlog.')
    if (!original && draft.attempts.some(item => item.courseId === courseId)) throw new Error('Edit the existing course attempt for this semester.')
    const priorAttempts = archivedAttempts.filter(item => item.courseId === courseId)
    const latest = priorAttempts.reduce((selected, item) => !selected || selected.attemptNumber < item.attemptNumber ? item : selected, null)
    if (!original && latest && latest.grade !== 'F') throw new Error('The latest published attempt for this course has already passed.')
    if (!original && latest && published.some(result => result.attempts.some(item => item.id === latest.id) &&
      (result.year > year || result.year === year && Number(result.semester) >= Number(semester)))) {
      throw new Error('A repeat attempt must be recorded after the previous published semester.')
    }
    const attempt = gradeAttempt(fields, courseId, original?.attemptNumber || (latest?.attemptNumber || 0) + 1, original?.id || uid())
    const updated = { ...draft, attempts: [...draft.attempts.filter(item => item.id !== attempt.id), attempt] }
    save('semesterResults', results.map(item => item.id === draft.id ? updated : item), 'Saved course attempt', attempt.id, original, attempt)
    setEditing('')
  }
  function publish() {
    try {
      const next = publishResult(results, draft, account, new Date().toISOString())
      save('semesterResults', next.results, 'Published semester results', draft.id, next.previous, next.published)
      setNotice('Semester result published.')
    } catch (error) { setNotice(error.message) }
  }
  return <div className="academic-workspace campus-stack">
    <div className="workspace-controls academic-controls">
      <Select label="Student" value={student.id} choices={students.map(person => [person.id, person.name])} onChange={id => switchView(setSelected, id)}/>
      <Select label="Academic year" value={year} choices={years} onChange={value => switchView(setYear, value)}/>
      <Select label="Semester" value={semester} choices={semesters} onChange={value => switchView(setSemester, value)}/>
    </div>
    <Panel title={student.name + ' · Semester ' + semester} subtitle={demoGrading}>
      {notice && <p role="status">{notice}</p>}
      <p>Published CGPA {cumulative.gpa} · {cumulative.earned} credits earned · {backlogs.length} open backlogs</p>
      {backlogs.length > 0 && <p>Open backlogs · {backlogs.map(item => nameOf(item.courseId)).join(', ')}</p>}
      {active && <p>{active.status} · SGPA {gradeStats(active.attempts).gpa} · {gradeStats(active.attempts).earned} credits earned</p>}
      {!active && <p>No {admin ? '' : 'published '}result for this semester.</p>}
      {admin && <div className="campus-actions">
        {!active && <Action onClick={() => newDraft()}>Create draft result</Action>}
        {before && !draft && <Action onClick={() => setStartCorrection(true)}>Correct published result</Action>}
        {draft && <Action onClick={() => setEditing('new')}>Add course attempt</Action>}
        {draft?.attempts.length > 0 && <Action onClick={publish}>Publish semester result</Action>}
      </div>}
      {startCorrection && <OperationForm close={() => setStartCorrection(false)} submit="Open correction draft" onSave={({ reason }) => {
        if (!reason.trim()) throw new Error('Enter a correction reason.')
        newDraft(reason.trim())
      }}><Field name="reason" label="Reason for correction" maxLength={300}/></OperationForm>}
      {editing && draft && <OperationForm key={editing} close={() => setEditing('')} onSave={saveAttempt} submit="Save course attempt">
        {original ? <p>{nameOf(original.courseId)} · Attempt {original.attemptNumber}</p> :
          <Field name="courseId" label="Course" choices={[[ '', 'Choose course' ], ...eligible.map(course => [course.id, course.title])]}/>}
        <Field name="credits" label="Credits" type="number" min="1" max="20" defaultValue={original?.credits ?? 3}/>
        <Field name="withLab" label="Includes lab marks" choices={['No', 'Yes']} defaultValue={original?.lab != null ? 'Yes' : 'No'}/>
        <Field name="internal" label="Internal marks (out of 30)" type="number" min="0" max="30" step="0.01" defaultValue={original?.internal}/>
        <Field name="external" label="External marks (out of 70 or 50 with lab)" type="number" min="0" max="70" step="0.01" defaultValue={original?.external}/>
        <Field name="lab" label="Lab marks (out of 20, if applicable)" type="number" min="0" max="20" step="0.01" defaultValue={original?.lab ?? ''} required={false}/>
      </OperationForm>}
      {active && <RecordsTable headers={headers} rows={active.attempts.map(item => ({ id: item.id, cells: cells(item) }))}
        actions={draft ? id => <div className="campus-actions"><Action onClick={() => setEditing(id)}>Edit marks</Action>
          {(!before || !before.attempts.some(item => item.id === id)) && <Action onClick={() => {
            if (!window.confirm('Remove this draft attempt?')) return
            const removed = draft.attempts.find(item => item.id === id)
            const next = { ...draft, attempts: draft.attempts.filter(item => item.id !== id) }
            save('semesterResults', results.map(item => item.id === draft.id ? next : item), 'Removed draft attempt', id, removed)
            setEditing('')
          }}>Remove</Action>}
        </div> : undefined}/>}
      {history.length > 0 && <details><summary>Earlier published revisions</summary>{history.map(item => <div key={item.id}>
        <p>Published {dateTime(item.publishedAt)} by {item.publishedBy} · SGPA {gradeStats(item.attempts).gpa}</p>
        <RecordsTable headers={headers} rows={item.attempts.map(attempt => ({ id: attempt.id, cells: cells(attempt) }))}/>
      </div>)}</details>}
    </Panel>
    <Panel title="Published transcript" subtitle="Published semester history and repeat attempts">
      <ExportButtons title={student.name + ' · Demo transcript'} headers={['Year', 'Semester', ...headers, 'SGPA']} rows={transcriptRows}
        filters={['PRN ' + (student.prn || student.id), 'CGPA ' + cumulative.gpa]}/>
      <RecordsTable headers={['Year', 'Semester', ...headers, 'SGPA']} rows={transcriptRows.map((values, index) => ({ id: index, cells: values }))}/>
    </Panel>
  </div>
}
