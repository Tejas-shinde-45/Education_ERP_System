import { useState } from 'react'
import { Panel, Select } from './AcademicWorkspace'
import { dateTime } from './OperationsUI'
import { activeYear } from './campusData'
import { studentAttendanceBySubject } from './studentAttendanceData.js'
import './student-attendance.css'

const dateOnly = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' })
const percentage = (attended, total) => total ? Math.round(attended * 1000 / total) / 10 + '%' : '—'

function AttendanceRings({ subjects, selectedId, activeId, onInspect, onSelect, attended, counted }) {
  const innerRadius = 42
  const ringWidth = 10
  const outerRadius = innerRadius + Math.max(0, subjects.length - 1) * ringWidth
  const size = (outerRadius + 9) * 2
  const center = size / 2
  return <div className="student-attendance-chart">
    <svg viewBox={'0 0 ' + size + ' ' + size} strokeWidth={ringWidth} role="group" aria-label="Attendance rings by subject">
      {subjects.map((item, index) => {
        const total = item.attended + item.absent
        const progress = total ? item.attended / total * 100 : 0
        const radius = outerRadius - index * ringWidth
        return <g key={item.id} tabIndex={0} role="button" aria-pressed={selectedId === item.id}
          data-series={index % 5}
          className={'student-attendance-ring' + (activeId === item.id ? ' is-highlighted' : activeId ? ' is-muted' : '')}
          aria-label={item.title + ', ' + (total ? percentage(item.attended, total) + ' attendance' : 'no counted attendance')}
          onPointerEnter={() => onInspect(item.id)} onPointerLeave={() => onInspect('')}
          onFocus={() => onInspect(item.id)} onBlur={() => onInspect('')}
          onClick={() => onSelect(item.id)} onKeyDown={event => {
            if (event.key !== 'Enter' && event.key !== ' ') return
            event.preventDefault()
            onSelect(item.id)
          }}>
          <circle className="attendance-ring-track" cx={center} cy={center} r={radius}/>
          {progress > 0 && <circle className="attendance-ring-progress" cx={center} cy={center} r={radius} pathLength={100}
            strokeDasharray={progress + ' 100'} transform={'rotate(-90 ' + center + ' ' + center + ')'}/>}
        </g>
      })}
    </svg>
    <div className="attendance-chart-value" aria-hidden="true">
      <strong>{percentage(attended, counted)}</strong><small>Attendance</small>
    </div>
  </div>
}

export default function StudentAttendance({ campus, account, courses, course, onCourseChange }) {
  const [selectedYear, setSelectedYear] = useState('')
  const [selectedSubject, setSelectedSubject] = useState(null)
  const [inspectedSubject, setInspectedSubject] = useState('')
  const courseIds = new Set(courses.map(item => item.id))
  const years = [...new Set([
    ...courses.map(item => item.year || activeYear),
    ...campus.attendance.filter(item => courseIds.has(item.courseId) && item.entries?.[account.id]).map(item => item.year),
    ...(campus.attendanceImports || []).filter(item => courseIds.has(item.courseId) && item.studentId === account.id).map(item => item.year),
  ].filter(Boolean))].sort().reverse()
  const year = course ? course.year || activeYear : selectedYear || (years.includes(activeYear) ? activeYear : years[0])
  const subjects = studentAttendanceBySubject(courses, campus, account.id, year)
  const selected = subjects.find(item => item.id === (selectedSubject ?? course?.id))
  const highlighted = subjects.find(item => item.id === inspectedSubject) || selected
  function selectSubject(id) {
    setSelectedSubject(id)
    if (id && onCourseChange && course?.id !== id) onCourseChange(id)
  }
  const totals = (highlighted ? [highlighted] : subjects).reduce((sum, item) => ({
    attended: sum.attended + item.attended,
    absent: sum.absent + item.absent,
    excused: sum.excused + item.excused,
  }), { attended: 0, absent: 0, excused: 0 })
  const counted = totals.attended + totals.absent
  return <aside className="student-attendance-panel" aria-label="Recorded attendance">
    <Panel title="Recorded attendance" subtitle={year || 'No registered subjects'}>
      <div className="student-attendance-filters">
        {!course && years.length > 1 && <Select label="Academic year" value={year} choices={years}
          onChange={value => { setSelectedYear(value); setSelectedSubject(null); setInspectedSubject('') }}/>}
        {subjects.length > 0 && <Select label="Chart subject" value={selected?.id || ''} onChange={selectSubject}
          choices={[[ '', 'All subjects' ], ...subjects.map(item => [item.id, item.title])]}/>}
      </div>
      <div className="student-attendance-summary">
        {subjects.length > 0 && <AttendanceRings subjects={subjects} selectedId={selected?.id} activeId={highlighted?.id}
          attended={totals.attended} counted={counted} onInspect={setInspectedSubject} onSelect={selectSubject}/>}
        <div className="student-attendance-legend" data-series={highlighted ? subjects.indexOf(highlighted) % 5 : undefined}>
          <strong>{highlighted?.title || 'All subjects'}</strong>
          <span><i aria-hidden="true"/>{totals.attended} attended <i aria-hidden="true"/>{totals.absent} absent</span>
          {totals.excused > 0 && <small>{totals.excused} excused · excluded from rate</small>}
          {!counted && <small>No counted attendance yet.</small>}
        </div>
      </div>
      {subjects.length > 0 && <ul className="student-attendance-subjects">
        {subjects.map((item, index) => {
          const total = item.attended + item.absent
          const update = item.updatedAt ? <span>{item.importedSemester ? 'Imported' : 'Last updated'} <time dateTime={item.updatedAt}>{dateTime(item.updatedAt)}</time></span>
            : item.lastSession ? <span>Latest session <time dateTime={item.lastSession}>{dateOnly.format(new Date(item.lastSession + 'T12:00:00Z'))}</time></span>
            : <span>{item.importedSemester ? 'Import date unavailable' : 'No attendance recorded'}</span>
          return <li key={item.id} data-series={index % 5} className={highlighted?.id === item.id ? 'is-selected' : undefined}>
            <button type="button" onClick={() => selectSubject(item.id)} aria-pressed={selected?.id === item.id}>
              <i aria-hidden="true"/>{item.title}
            </button>
            <b>{percentage(item.attended, total)}</b>
            <small>{total > 0 && <span>{item.attended} of {total} attended</span>}
              {item.importedSemester && <span>Semester {item.importedSemester} workbook totals</span>}
              {update}
              {item.workbookUpdatedAt && <span>Workbook imported <time dateTime={item.workbookUpdatedAt}>{dateTime(item.workbookUpdatedAt)}</time></span>}
            </small>
          </li>
        })}
      </ul>}
    </Panel>
  </aside>
}
