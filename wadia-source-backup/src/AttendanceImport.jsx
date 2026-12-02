import { useState } from 'react'
import { ExportButtons, Panel, RecordsTable, Select } from './AcademicWorkspace'
import { Action, Field } from './OperationsUI'
import { activeYear } from './campusData'
import { years } from './academicData'
import { attendancePreview, parseAttendanceSheets } from './attendanceImportData'
import { cohorts } from './studentOperations'

export default function AttendanceImport({ campus, courses, save, close }) {
  const [year, setYear] = useState(activeYear)
  const [semester, setSemester] = useState('1')
  const [cohort, setCohort] = useState('')
  const [replace, setReplace] = useState(false)
  const [input, setInput] = useState({ sheets: [], filename: '' })
  const [selections, setSelections] = useState({})
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [reviewed, setReviewed] = useState(false)
  async function upload(event) {
    const file = event.target.files[0]
    if (!file) return
    event.target.value = ''
    setMessage('')
    setReviewed(false)
    setInput({ sheets: [], filename: '' })
    setBusy(true)
    try {
      if (file.size > 8 * 1024 * 1024) throw new Error('Choose a workbook up to 8 MB.')
      const XLSX = await import('xlsx')
      const book = XLSX.read(await file.arrayBuffer(), { sheetRows: 2002 })
      const sheets = parseAttendanceSheets(book.SheetNames.map(name => ({
        name, rows: XLSX.utils.sheet_to_json(book.Sheets[name], { header: 1, defval: '' }),
      })))
      if (book.SheetNames.length > 25 || book.SheetNames.some(name => {
        const sheet = book.Sheets[name]
        return XLSX.utils.decode_range(sheet['!fullref'] || sheet['!ref'] || 'A1').e.r > 2000
      })) throw new Error('Use no more than 25 sheets and 2,001 rows per sheet.')
      const initial = Object.fromEntries(sheets.map(sheet => [sheet.id, {
        included: true,
        columns: Object.fromEntries(sheet.columns.map(column => {
          const label = column.label.trim().toLowerCase()
          const exact = courses.filter(course => [course.id, course.title, course.title.split(' · ').at(-1)]
            .some(value => value.toLowerCase() === label))
          return [column.id, exact.length === 1 ? exact[0].id : '']
        })),
      }]))
      setInput({ sheets, filename: file.name })
      setSelections(initial)
    } catch (error) { setMessage(error.message || 'Workbook could not be read.') }
    finally { setBusy(false) }
  }
  const { proposed, issues } = reviewed ? attendancePreview({ sheets: input.sheets, selections, campus, courses, year, semester, cohort, replace })
    : { proposed: [], issues: [] }
  const changes = proposed.filter(item => item.state !== 'Unchanged')
  const confirm = () => {
    if (!reviewed || issues.length || !changes.length) return
    const ids = new Set(changes.map(item => item.id))
    const previous = campus.attendanceImports || []
    const stored = changes.map(({ state, student, course, ...item }) => ({ ...item, filename: input.filename, importedAt: new Date().toISOString() }))
    save('attendanceImports', [...previous.filter(item => !ids.has(item.id)), ...stored], 'Imported attendance workbook', input.filename,
      previous.filter(item => ids.has(item.id)), stored)
    setMessage(stored.length + ' reviewed totals saved.')
    setReviewed(false)
    setInput({ sheets: [], filename: '' })
  }
  const issueHeaders = ['Sheet', 'Row or column', 'Issue']
  return <Panel title="Import semester attendance" subtitle="Map the workbook columns, review the totals, and confirm. Session attendance stays separate.">
    <div className="workspace-controls academic-controls">
      <Field label="Attendance workbook" name="workbook" type="file" accept=".xlsx,.xls,.csv" required={false} onChange={upload} disabled={busy}/>
      <Select label="Academic year" value={year} choices={years} onChange={value => { setYear(value); setReviewed(false) }}/>
      <Select label="Semester" value={semester} choices={Array.from({ length: 12 }, (_, i) => String(i + 1))}
        onChange={value => { setSemester(value); setReviewed(false) }}/>
      <Select label="Cohort for roll number matching" value={cohort} choices={[[ '', 'Match by PRN only' ], ...cohorts]}
        onChange={value => { setCohort(value); setReviewed(false) }}/>
    </div>
    <label><input type="checkbox" checked={replace} onChange={event => { setReplace(event.target.checked); setReviewed(false) }}/> Allow replacement of existing totals after review</label>
    {input.filename && <p>{input.filename}</p>}
    {input.sheets.map(sheet => <details className="campus-addons" key={sheet.id} open>
      <summary>{sheet.name} · {sheet.learners.length} student rows</summary>
      <label><input type="checkbox" checked={selections[sheet.id].included}
        onChange={event => { const included = event.target.checked; setSelections(previous => ({ ...previous, [sheet.id]: { ...previous[sheet.id], included } })); setReviewed(false) }}/> Include sheet</label>
      {selections[sheet.id].included && (sheet.error ? <p role="alert">{sheet.error} Exclude this sheet or correct the workbook.</p> :
        <div className="activity-mappings">{sheet.columns.map(column => <Select key={column.id} label={column.label + ' · Column ' + (Number(column.id) + 1)}
          value={selections[sheet.id].columns[column.id]} choices={[[ '', 'Choose course' ], ['skip', 'Skip column'], ...courses.map(course => [course.id, course.title])]}
          onChange={value => { setSelections(previous => ({ ...previous, [sheet.id]: { ...previous[sheet.id], columns: { ...previous[sheet.id].columns, [column.id]: value } } })); setReviewed(false) }}/>)}</div>)}
    </details>)}
    {message && <p role="status">{message}</p>}
    {reviewed && <>
      <p>{changes.length} changes · {proposed.length - changes.length} unchanged · {issues.length} issues</p>
      {issues.length > 0 && <><ExportButtons title="Attendance import issues" headers={issueHeaders} rows={issues}/>
        <RecordsTable headers={issueHeaders} rows={issues.map((cells, index) => ({ id: index, cells }))}/></>}
      <RecordsTable headers={['Student', 'Course', 'Conducted', 'Attended', 'Change']}
        rows={proposed.map((item, index) => ({ id: index, cells: [item.student, item.course, item.conducted, item.attended, item.state] }))}/>
    </>}
    <div className="campus-actions">
      <Action onClick={close}>Close import</Action>
      {input.sheets.length > 0 && <Action onClick={() => { setReviewed(true); setMessage('') }}>Preview mapped totals</Action>}
      {reviewed && <button type="button" className="button button-primary" onClick={confirm} disabled={issues.length > 0 || !changes.length}>Confirm import</button>}
    </div>
  </Panel>
}
