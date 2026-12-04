import { useState } from 'react'
import { Panel } from './AcademicWorkspace'
import { Field } from './OperationsUI'
import { activeYear, has, uid } from './campusData'
import { studentClass } from './accountDirectory'

export default function ParentTeacherAssignments({ campus, onSave }) {
  const teachers = campus.accounts.filter(account => account.active && account.role === 'Faculty' && has(account, 'Parent-Teacher'))
  const [teacher, setTeacher] = useState('')
  const [classes, setClasses] = useState([])
  const [selected, setSelected] = useState([])
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const roster = campus.accounts.filter(account => account.active && account.role === 'Student').map(account => {
    const { year, division } = studentClass(account)
    return { ...account, group: [account.department, year, division].filter(Boolean).join(' · ') || 'Unclassified' }
  })
  const groups = [...new Set(roster.map(student => student.group))].sort()
  const assigned = new Set(campus.mentors.filter(row => row.active && row.facultyId === teacher).map(row => row.studentId))
  const candidates = roster.filter(student => classes.includes(student.group) && !assigned.has(student.id))
  const selectedIds = candidates.filter(student => selected.includes(student.id)).map(student => student.id)

  function updateClass(group, checked) {
    setClasses(current => checked ? [...current, group] : current.filter(item => item !== group))
    if (!checked) setSelected(current => current.filter(id => !roster.some(student => student.id === id && student.group === group)))
  }

  async function assign() {
    if (!teachers.some(account => account.id === teacher) || !selectedIds.length || busy) return
    setBusy(true)
    setMessage('')
    try {
      const rows = selectedIds.map(studentId => ({
        id: uid(), studentId, facultyId: teacher, year: activeYear, active: true, assignmentType: 'Parent-Teacher',
      }))
      await onSave([...campus.mentors, ...rows])
      setSelected([])
      setMessage('Assigned ' + rows.length + (rows.length === 1 ? ' student.' : ' students.'))
    } catch (error) {
      setMessage(error.message)
    } finally {
      setBusy(false)
    }
  }

  return <Panel title="Parent-Teacher assignments">
    <Field label="Parent-Teacher" name="parentTeacher" disabled={busy}
      choices={[[ '', 'Choose a Parent-Teacher' ], ...teachers.map(account => [account.id, account.name + ' · ' + account.department])]}
      value={teacher} onChange={event => { setTeacher(event.target.value); setSelected([]); setMessage('') }} />
    {!teachers.length && <p>Grant a faculty member the Parent-Teacher role in Users &amp; Audit to assign students.</p>}
    {teacher && <>
      <fieldset className="sis-actions" disabled={busy}>
        <legend>Classes</legend>
        {groups.map(group => <label key={group}>
          <input type="checkbox" checked={classes.includes(group)} onChange={event => updateClass(group, event.target.checked)} />
          {group}
        </label>)}
      </fieldset>
      {classes.length > 0 && <fieldset className="sis-actions" disabled={busy}>
        <legend>Students to assign</legend>
        {candidates.length ? <>
          <label>
            <input type="checkbox" checked={selectedIds.length === candidates.length}
              onChange={event => setSelected(event.target.checked ? candidates.map(student => student.id) : [])} />
            Select all eligible students in these classes
          </label>
          <ul className="parent-teacher-students">
            {candidates.map(student => <li key={student.id}><label>
              <input type="checkbox" checked={selected.includes(student.id)} onChange={event => {
                setSelected(current => event.target.checked ? [...current, student.id] : current.filter(id => id !== student.id))
              }} />
              {student.name} · {student.rollNumber || student.id} · {student.group}
            </label></li>)}
          </ul>
        </> : <p>All active students in these classes are already assigned to this teacher.</p>}
      </fieldset>}
      <button type="button" className="button button-primary" disabled={busy || !selectedIds.length} onClick={assign}>
        {busy ? 'Assigning…' : 'Assign selected students (' + selectedIds.length + ')'}
      </button>
      <details className="sis-notice">
        <summary>Assigned students ({assigned.size})</summary>
        <ul>{roster.filter(student => assigned.has(student.id)).map(student =>
          <li key={student.id}>{student.name} · {student.group}</li>)}</ul>
      </details>
    </>}
    {message && <p role="status">{message}</p>}
  </Panel>
}
