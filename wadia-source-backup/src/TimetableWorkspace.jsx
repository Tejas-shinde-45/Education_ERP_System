import { Fragment, useEffect, useRef, useState } from 'react'
import { Download, Plus, Redo2, Undo2 } from 'lucide-react'
import { Panel, Select } from './AcademicWorkspace'
import { Field, OperationForm } from './OperationsUI'
import { departments, terms, timetableConflicts } from './studentOperations'
import { timetableActivityConflicts } from './activityOperations'
import { dayNames, displayPeriods, divisionPeriods, durationOf, endAfter, getTimetableData, makePeriods, timetableThemes } from './timetableData'
import './timetable.css'

const emptyChoice = label => [['', label]]
const timeLabel = period => period.start + '–' + period.end
const permitted = (account, department) => account.role === 'Super Admin' || account.department === department
const timetableDragType = 'application/x-erp-timetable'
const lectureDragType = 'application/x-erp-scheduled-lecture'
const sessionTypes = ['Lecture', 'Practical']
const divisionScopes = [['single', 'One division'], ['all', 'All divisions']]

function allowTimetableDrop(event) {
  if (event.dataTransfer.types.includes(timetableDragType)) event.preventDefault()
}

function Setup({ account, close, save }) {
  return <Panel title="New timetable" subtitle="Set up the week and enter a name for each division.">
    <OperationForm close={close} submit="Create timetable" onSave={fields => {
      const divisions = fields.divisions.split(',').map(name => name.trim()).filter(Boolean)
      if (!fields.name.trim() || !divisions.length || divisions.length > 8 ||
        new Set(divisions.map(name => name.toLowerCase())).size !== divisions.length) {
        throw new Error('Enter a timetable name and one to eight distinct division names.')
      }
      const breaks = [['short', 'Short break'], ['lunch', 'Lunch break']].flatMap(([key, label]) => {
        const start = fields[key + 'Start'], end = fields[key + 'End']
        if (Boolean(start) !== Boolean(end)) throw new Error('Enter both times for ' + label.toLowerCase() + '.')
        return start ? [{ start, end, label }] : []
      })
      save({ id: crypto.randomUUID(), name: fields.name.trim(), department: fields.department,
        term: fields.term, divisions, days: dayNames.slice(0, Number(fields.days)), subjects: [],
        periods: makePeriods(fields.start, fields.end, Number(fields.duration), breaks) })
    }}>
      <Field label="Timetable name" name="name" maxLength={80} placeholder="Third Year · Semester I"/>
      <Field label="Department" name="department" choices={account.role === 'Super Admin' ? departments : [account.department]}/>
      <Field label="Academic term" name="term" choices={terms} defaultValue={terms.at(-1)}/>
      <Field label="Divisions (comma separated)" name="divisions" defaultValue="Division 1, Division 2, Division 3, Division 4" maxLength={160}/>
      <Field label="Teaching days, starting Monday" name="days" choices={dayNames.map((day, index) => [index + 1, index ? 'Monday to ' + day : day])} defaultValue="5"/>
      <Field label="Lecture duration (minutes)" name="duration" type="number" min="15" max="240" defaultValue="60"/>
      <Field label="Day starts" name="start" type="time" defaultValue="09:00"/>
      <Field label="Day ends" name="end" type="time" defaultValue="17:00"/>
      <Field label="Short break starts" name="shortStart" type="time" required={false}/>
      <Field label="Short break ends" name="shortEnd" type="time" required={false}/>
      <Field label="Lunch starts" name="lunchStart" type="time" defaultValue="12:00" required={false}/>
      <Field label="Lunch ends" name="lunchEnd" type="time" defaultValue="13:00" required={false}/>
    </OperationForm>
  </Panel>
}

function LessonEditor({ board, initial, faculty, save, close, remove }) {
  const [start, setStart] = useState(initial.start)
  const [end, setEnd] = useState(initial.duration ? endAfter(initial.start, initial.duration) : initial.end)
  const [scope, setScope] = useState(initial.scope || 'single')
  const [kind, setKind] = useState(initial.kind || 'Lecture')
  const [details, setDetails] = useState({ course: initial.course || '', instructor: initial.instructor || '', room: initial.room || '' })
  const change = key => event => setDetails(current => ({ ...current, [key]: event.target.value }))
  return <Panel title={initial.id ? 'Edit lecture' : 'Assign lecture'}>
    <OperationForm close={close} submit="Save lecture" onSave={fields => save({
      ...fields, cohort: fields.cohort || board.divisions[0], id: initial.id || crypto.randomUUID(),
    })}>
      {board.subjects.length > 0 && <Field label="Fill from subject list" name="preset" required={false}
        choices={[...emptyChoice('Choose a subject'), ...board.subjects.map(item => [item.id, item.course + ' · ' + item.instructor])]}
        onChange={event => {
          const subject = board.subjects.find(item => item.id === event.target.value)
          if (!subject) return
          setDetails({ course: subject.course, instructor: subject.instructor, room: subject.room })
          setKind(subject.kind || 'Lecture')
          setScope(subject.scope || 'single')
          const nextStart = subject.preferredStart || start
          const defaultPeriod = board.periods.find(period => !period.label)
          setStart(nextStart)
          setEnd(endAfter(nextStart, subject.duration || durationOf(defaultPeriod)))
        }}/>}
      <Field label="Day" name="day" defaultValue={initial.day} choices={board.days}/>
      <Field label="Division scope" name="scope" value={scope} choices={divisionScopes} onChange={event => setScope(event.target.value)}/>
      {scope === 'single' && <Field label="Division" name="cohort" defaultValue={initial.cohort} choices={board.divisions}/>}
      <Field label="Session type" name="kind" value={kind} choices={sessionTypes} onChange={event => setKind(event.target.value)}/>
      <Field label="Starts" name="start" type="time" value={start}
        onChange={event => {
          const next = event.target.value
          if (start && end) setEnd(endAfter(next, durationOf({ start, end })))
          setStart(next)
        }}/>
      <Field label="Ends" name="end" type="time" value={end} onChange={event => setEnd(event.target.value)}/>
      <Field label="Subject" name="course" value={details.course} onChange={change('course')} maxLength={100}/>
      <Field label="Faculty" name="instructor" value={details.instructor} onChange={change('instructor')}
        choices={[...emptyChoice('Choose faculty'), ...new Set([...faculty, initial.instructor].filter(Boolean))]}/>
      <Field label="Room" name="room" value={details.room} onChange={change('room')} maxLength={40}/>
    </OperationForm>
    {initial.id && <button type="button" className="button button-outline" onClick={() => remove(initial.id)}>Unschedule lecture</button>}
  </Panel>
}

function SubjectForm({ faculty, firstPeriod, save, close }) {
  const [duration, setDuration] = useState(durationOf(firstPeriod))
  return <Panel title="Add subject to the timetable">
    <OperationForm close={close} submit="Add subject" onSave={fields => {
      const course = fields.course.trim(), room = fields.room.trim()
      if (!course || !room) throw new Error('Enter a subject and room.')
      save({ ...fields, id: crypto.randomUUID(), course, room, duration: Number(fields.duration) })
    }}>
      <Field label="Subject" name="course" maxLength={100}/>
      <Field label="Faculty" name="instructor" choices={[...emptyChoice('Choose faculty'), ...faculty]}/>
      <Field label="Room" name="room" maxLength={40}/>
      <Field label="Session type" name="kind" choices={sessionTypes} onChange={event =>
        setDuration(event.target.value === 'Practical' ? 120 : durationOf(firstPeriod))}/>
      <Field label="Duration (minutes)" name="duration" type="number" min="1" max="1439" step="1" value={duration}
        onChange={event => setDuration(event.target.value)}/>
      <Field label="Division scope" name="scope" choices={divisionScopes}/>
      <Field label="Preferred start when assigning (optional)" name="preferredStart" type="time" required={false}/>
    </OperationForm>
  </Panel>
}

export function Timetable({ data, update, account, accounts = [], activities = [], theme = 'classic' }) {
  const [selectedId, setSelectedId] = useState('sample-TE')
  const [editing, setEditing] = useState(null)
  const [feedback, setFeedback] = useState(null)
  const [exporting, setExporting] = useState(false)
  const [history, setHistory] = useState({ past: [], future: [] })
  const editorRef = useRef(null)
  useEffect(() => {
    if (editing) editorRef.current?.focus()
  }, [editing])
  const faculty = accounts.filter(person => person.active && person.role === 'Faculty').map(person => person.name)
  const { boards, schedule } = getTimetableData(data, faculty)
  const available = boards.filter(board => permitted(account, board.department))
  const board = available.find(item => item.id === selectedId) || available[0]
  const lessons = schedule.filter(item => item.boardId === board?.id)
  const periods = board ? displayPeriods(board.periods, lessons) : []
  const palette = timetableThemes[theme] || timetableThemes.classic
  const themeStyles = Object.fromEntries(Object.entries(palette).map(([key, value]) => ['--timetable-' + key, value]))
  const names = [...new Set([...faculty, ...schedule.map(item => item.instructor),
    ...(board?.subjects.map(item => item.instructor) || [])].filter(Boolean))].sort()
  const snapshot = { timetables: boards, schedule }
  function persist(timetables, next = schedule) {
    setHistory(current => ({ past: [...current.past, snapshot], future: [] }))
    update({ ...data, timetables, schedule: next })
  }

  function applyHistory(redo) {
    const { past, future } = history
    const next = (redo ? future : past).at(-1)
    if (!next) return
    setHistory(redo
      ? { past: [...past, snapshot], future: future.slice(0, -1) }
      : { past: past.slice(0, -1), future: [...future, snapshot] })
    update({ ...data, ...next })
    setEditing(null)
    setFeedback({ text: redo ? 'Timetable change redone.' : 'Timetable change undone.' })
  }
  const replaceBoard = next => persist(boards.map(item => item.id === next.id ? next : item))
  const begin = draft => { setFeedback(null); setEditing(draft) }
  const select = id => { setSelectedId(id); begin(null) }

  function saveLecture(fields) {
    const { id, day, cohort, start, end, kind = 'Lecture', scope = 'single' } = fields
    const course = fields.course.trim(), instructor = fields.instructor.trim(), room = fields.room.trim()
    if (!course || !instructor || !room || !board.days.includes(day) || !board.divisions.includes(cohort)) {
      throw new Error('Choose a subject, faculty member, room, teaching day and division.')
    }
    if (!start || !end || start >= end) throw new Error('Choose an end time after the start time.')
    if (start < board.periods[0].start || end > board.periods.at(-1).end) {
      throw new Error('This session would fall outside teaching hours.')
    }
    const overlappingBreak = board.periods.find(period => period.label && period.start < end && period.end > start)
    if (overlappingBreak) throw new Error('This session would overlap ' + overlappingBreak.label.toLowerCase() + '.')
    const lecture = { id, day, cohort: scope === 'all' ? board.divisions[0] : cohort, start, end, course, instructor, room,
      kind, scope, ...(scope === 'all' ? { cohorts: [...board.divisions] } : {}),
      boardId: board.id, term: board.term, department: board.department }
    const conflicts = [...timetableConflicts(lecture, schedule), ...timetableActivityConflicts(lecture, activities)]
    if (conflicts.length) {
      const details = conflicts.map(({ item, reasons }) => {
        const label = reasons.map(reason => reason === 'Cohort' ? 'Division' : reason).join(' / ')
        const otherBoard = boards.find(entry => entry.id === item.boardId)
        const location = item.department && !permitted(account, item.department) ? 'another department' :
          [item.course, otherBoard?.name, item.cohort].filter(Boolean).join(' · ')
        return label + ' conflict with ' + location + ' (' + timeLabel(item) + ')'
      })
      throw new Error(details.join('. ') + '.')
    }
    persist(boards, schedule.some(item => item.id === id) ?
      schedule.map(item => item.id === id ? lecture : item) : [...schedule, lecture])
    setEditing(null)
    setFeedback({ text: course + ' saved for ' + day + ', ' + cohort + ', ' + timeLabel(lecture) + '.' })
  }

  function drag(event, payload) {
    setFeedback(current => current?.target ? null : current)
    event.dataTransfer.setData(timetableDragType, JSON.stringify(payload))
    if (payload.lessonId) event.dataTransfer.setData(lectureDragType, payload.lessonId)
    event.dataTransfer.effectAllowed = payload.lessonId ? 'move' : 'copy'
  }

  function unschedule(id) {
    const lecture = lessons.find(item => item.id === id)
    if (!lecture) return
    const { course, instructor, room, kind = 'Lecture', scope = 'single' } = lecture
    const duration = durationOf(lecture)
    const defaultDuration = durationOf(board.periods.find(period => !period.label))
    const alreadyInPool = board.subjects.some(subject =>
      subject.course === course && subject.instructor === instructor && subject.room === room &&
      (subject.kind || 'Lecture') === kind && (subject.scope || 'single') === scope &&
      (subject.duration || defaultDuration) === duration)
    const timetables = alreadyInPool ? boards : boards.map(item => item.id === board.id ?
      { ...item, subjects: [...item.subjects, { id: crypto.randomUUID(), course, instructor, room, duration, kind, scope }] } : item)
    persist(timetables, schedule.filter(item => item.id !== id))
    setEditing(null)
    setFeedback({ text: course + ' was unscheduled and is available in the subject pool.' })
  }

  useEffect(() => {
    function isOutsideDrop(event) {
      return event.dataTransfer?.types.includes(lectureDragType) &&
        event.target instanceof Element && !event.target.closest('.timetable-scroll')
    }

    function allowOutsideDrop(event) {
      if (!isOutsideDrop(event)) return
      event.preventDefault()
      event.dataTransfer.dropEffect = 'move'
    }

    function dropOutside(event) {
      if (!isOutsideDrop(event)) return
      event.preventDefault()
      unschedule(event.dataTransfer.getData(lectureDragType))
    }

    function handleHistoryShortcut(event) {
      if (event.defaultPrevented || !(event.ctrlKey || event.metaKey) || event.altKey || event.isComposing) return
      if (event.target instanceof HTMLElement &&
        (event.target.isContentEditable || event.target.closest('input, textarea'))) return
      const key = event.key.toLowerCase()
      if (key !== 'z' && key !== 'y') return
      const redo = key === 'y' || event.shiftKey
      if (!(redo ? history.future : history.past).length) return
      event.preventDefault()
      applyHistory(redo)
    }

    document.addEventListener('dragover', allowOutsideDrop)
    document.addEventListener('drop', dropOutside)
    document.addEventListener('keydown', handleHistoryShortcut)
    return () => {
      document.removeEventListener('dragover', allowOutsideDrop)
      document.removeEventListener('drop', dropOutside)
      document.removeEventListener('keydown', handleHistoryShortcut)
    }
  })

  function drop(event, day, cohort, period) {
    event.preventDefault()
    try {
      const raw = event.dataTransfer.getData(timetableDragType)
      if (!raw) return
      const { lessonId, subjectId } = JSON.parse(raw)
      const lesson = lessons.find(item => item.id === lessonId)
      const source = lesson || board.subjects.find(item => item.id === subjectId)
      if (!source) return
      if (period.label) throw new Error('This period is reserved for ' + period.label.toLowerCase() + '.')
      const duration = lesson ? durationOf(lesson) : source.duration || durationOf(board.periods.find(slot => !slot.label))
      const end = endAfter(period.start, duration)
      if (!end || end > board.periods.at(-1).end) throw new Error('This session would run past the end of the teaching day.')
      saveLecture({ ...source, id: lesson?.id || crypto.randomUUID(), day, cohort, start: period.start, end })
    } catch (error) {
      setFeedback({ error: true, text: error.message, target: { boardId: board.id, day } })
    }
  }

  async function exportPdf() {
    setExporting(true)
    setFeedback(null)
    try {
      const { createTimetablePdf } = await import('./timetablePdf')
      const document = await createTimetablePdf(board, lessons, theme)
      const filename = [board.name, board.term].join(' ').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')
      document.save(filename + '.pdf')
    } catch {
      setFeedback({ error: true, text: 'Could not create the timetable PDF. Try exporting again.' })
    } finally {
      setExporting(false)
    }
  }

  const firstPeriod = board?.periods.find(period => !period.label)
  return <div className="workspace-content academic-workspace timetable-workspace" style={themeStyles}>
    <div className="workspace-controls academic-controls">
      {board && <Select label="Timetable" value={board.id} onChange={select}
        choices={available.map(item => [item.id, item.name + ' · ' + item.term])}/>}
      <button type="button" className="button button-outline" onClick={() => begin('setup')}><Plus size={15}/> New timetable</button>
      <button type="button" className="button button-outline" disabled={!history.past.length}
        aria-keyshortcuts="Control+Z Meta+Z" title="Undo (Ctrl+Z)" onClick={() => applyHistory(false)}><Undo2 size={15}/> Undo</button>
      <button type="button" className="button button-outline" disabled={!history.future.length}
        aria-keyshortcuts="Control+Y Control+Shift+Z Meta+Shift+Z" title="Redo (Ctrl+Y)" onClick={() => applyHistory(true)}><Redo2 size={15}/> Redo</button>
      {board && <>
        <button type="button" className="button button-primary" onClick={() => begin({ ...firstPeriod, day: board.days[0], cohort: board.divisions[0] })}><Plus size={15}/> Assign lecture</button>
        <button type="button" className="button button-outline" onClick={exportPdf} disabled={exporting}
          title={'Download ' + board.name + ' · ' + board.term}><Download size={15}/> {exporting ? 'Exporting…' : 'Download timetable PDF'}</button>
      </>}
    </div>
    {feedback && !feedback.target && <p className={feedback.error ? 'operation-error' : 'academic-message'} role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p>}
    {editing && <div ref={editorRef} tabIndex={-1} aria-label="Timetable editor">
    {editing === 'setup' && <Setup account={account} close={() => begin(null)} save={next => {
      persist([...boards, next])
      select(next.id)
    }}/>}
    {board && editing === 'subject' && <SubjectForm faculty={names} firstPeriod={firstPeriod}
      close={() => begin(null)} save={subject => {
        replaceBoard({ ...board, subjects: [...board.subjects, subject] })
        begin(null)
      }}/>}
    {board && editing && typeof editing === 'object' && <LessonEditor
      key={[board.id, editing.id, editing.day, editing.cohort, editing.start].join(':')}
      board={board} initial={editing} faculty={names} save={saveLecture} close={() => begin(null)}
      remove={unschedule}/>}
    </div>}
    {board && <div className="timetable-sheet">
      <header><h2>{board.name}</h2><p>{board.department} · {board.term} · {board.divisions.length} divisions</p></header>
      <div className="timetable-pool">
        <button type="button" className="button button-outline" onClick={() => begin('subject')}><Plus size={15}/> Add subject</button>
        {board.subjects.map(item => <button key={item.id} type="button" draggable
          onDragStart={event => drag(event, { subjectId: item.id })}
          onClick={() => begin({ ...item, id: undefined, ...firstPeriod, start: item.preferredStart || firstPeriod.start,
            day: board.days[0], cohort: board.divisions[0] })}>
          <strong>{item.course}</strong><span>{item.instructor} · {item.room}</span>
          {item.duration && <span>{item.kind} · {item.duration} min{item.scope === 'all' ? ' · All divisions' : ''}</span>}
        </button>)}
      </div>
      <p className="timetable-help">Drag a lecture outside the grid to unschedule it. Use Ctrl+Z to undo or Ctrl+Y to redo.</p>
      {board.days.map(day => <section key={day} className="timetable-day">
        <h3>{day}</h3>
        {feedback?.target?.boardId === board.id && feedback.target.day === day &&
          <p className="timetable-drop-error" role="alert">{feedback.text}</p>}
        <div className="timetable-scroll" tabIndex={0} role="region" aria-label={day + ' schedule'}>
          <table style={{ minWidth: 135 + periods.length * 100 }} aria-label={day + ' timetable'}>
            <thead><tr><th scope="col">Class</th><th scope="col">Detail</th>
              {periods.map(period => <th key={period.start} scope="col">{timeLabel(period)}</th>)}
            </tr></thead>
            <tbody>{board.divisions.map((cohort, index) => <Fragment key={cohort}>
              {['Subject', 'Faculty', 'Room'].map((detail, row) => <tr key={detail} className={index % 2 ? 'timetable-division-alt' : undefined}>
                {row === 0 && <th rowSpan={3} className="timetable-division">{cohort}</th>}
                <th scope="row">{detail}</th>
                {divisionPeriods(periods, lessons, day, cohort).map(({ item, period, span }) => {
                  if (period.label) return index === 0 && row === 0 ?
                    <td key={period.start} className="timetable-break" rowSpan={board.divisions.length * 3}
                      onDragOver={allowTimetableDrop} onDrop={event => drop(event, day, cohort, period)}>
                      {period.label}
                    </td> : null
                  if (item?.scope === 'all') return index === 0 && row === 0 ?
                    <td key={period.start} className="timetable-filled timetable-shared" colSpan={span} rowSpan={board.divisions.length * 3}
                      onDragOver={allowTimetableDrop} onDrop={event => drop(event, day, cohort, period)}>
                      <button type="button" draggable onDragStart={event => drag(event, { lessonId: item.id })}
                        aria-label={'Edit ' + item.course + ', ' + day + ', all divisions, ' + timeLabel(item)} onClick={() => begin(item)}>
                        <strong>{item.course}</strong>
                        <span>All divisions · {item.kind} · {durationOf(item)} min</span>
                        <span>{item.instructor} · {item.room}</span>
                      </button>
                    </td> : null
                  return <td key={period.start} colSpan={span} className={item ? 'timetable-filled' : ''}
                    onDragOver={allowTimetableDrop} onDrop={event => drop(event, day, cohort, period)}>
                    {row === 0 ? <button type="button" draggable={Boolean(item)}
                      onDragStart={item ? event => drag(event, { lessonId: item.id }) : undefined}
                      aria-label={(item ? 'Edit ' + item.course : 'Assign lecture') + ', ' + day + ', ' + cohort + ', ' + timeLabel(period)}
                      onClick={() => begin(item || { ...period, day, cohort })}>{item?.course || '+'}
                      {item?.kind === 'Practical' && <small>Practical · {durationOf(item)} min</small>}
                    </button> :
                      item?.[row === 1 ? 'instructor' : 'room']}
                  </td>
                })}
              </tr>)}
            </Fragment>)}</tbody>
          </table>
        </div>
      </section>)}
    </div>}
  </div>
}

