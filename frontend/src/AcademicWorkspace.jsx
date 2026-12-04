import { useEffect, useRef, useState } from 'react'
import { BarChart, Bar, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ChevronDown, ChevronLeft, ChevronRight, Download, Plus, Search } from 'lucide-react'
import { catalog, criterionKey, departmentNames, evidenceModule, modules, sectionLabel, years } from './academicData'
import { calculations, calculate } from './nbaCalculations'
import { exportReport } from './academicExports'
import { departments } from './data'
import { billBalance } from './studentOperations'
import { activityRegister, auditEntry, has, isAdmin, teachingReport } from './campusData'
import { deliveryState, approvalState } from './activityOperations'
import { openPhoto } from './attachmentStore'
import { buildCriterionReport, buildSarPackage, buildSarProgress, criterionSections, sarHeaders } from './sarPackage'
import { SarProgressDashboard, SarRequirementChecklist } from './SarProgress'
import { directoryReportTypes, overviewChoice, overviewSection, registerModules } from './moduleDirectory'
import { exportCriterionPdf } from './criterionPdf'
import { sarTableRecords, sarTables } from './sarTemplates'
import './academic-workspace.css'

export const academicPages = ['Academic modules', 'NBA SAR Center', 'Reports & analytics']
const formats = ['CSV', 'Excel', 'Word', 'PDF']
const generalStates = ['Draft', 'Pending', 'Active', 'In review', 'Completed', 'Rejected']
const evidenceStates = ['Draft', 'Submitted', 'In review', 'Verified', 'Rejected']

export function Select({ label, value, onChange, choices, required }) {
  return <label className="form-field academic-select"><span>{label}</span>
    <div className="form-select"><select value={value} onChange={event => onChange(event.target.value)} required={required}>
      {choices.map(choice => {
        const [key, text] = Array.isArray(choice) ? choice : [choice, choice]
        return <option key={key} value={key}>{text}</option>
      })}
    </select><ChevronDown size={14}/></div>
  </label>
}

export function ExportButtons({ title, headers, rows, filters = [] }) {
  const [format, setFormat] = useState('PDF')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function run() {
    setError('')
    setBusy(true)
    try {
      await exportReport(format, title, headers, rows, filters)
    } catch {
      setError('The export could not be generated. Please try again.')
    } finally {
      setBusy(false)
    }
  }
  return <div className="academic-export">
    <Select label="Export format" value={format} onChange={setFormat} choices={formats}/>
    <button type="button" className="button button-outline" disabled={busy || !rows.length} onClick={run}>
      <Download size={15}/> {busy ? 'Preparing…' : 'Export'}
    </button>
    {error && <p role="alert">{error}</p>}
  </div>
}

export function RecordsTable({ headers, rows, actions }) {
  const [page, setPage] = useState(0)
  const pageSize = 10
  const current = Math.min(page, Math.max(0, Math.ceil(rows.length / pageSize) - 1))
  const first = current * pageSize
  return <div className="table-wrap academic-table">
    <table>
      <thead><tr>{headers.map(header => <th key={header} scope="col">{header}</th>)}
        {actions && <th scope="col">Actions</th>}</tr></thead>
      <tbody>{rows.slice(first, first + pageSize).map(({ id, cells, status, link }) => (
        <tr key={id}>{cells.map((cell, index) => <td key={headers[index]}>
          {index === status ? <span className={'status-pill ' + String(cell).toLowerCase().replaceAll(' ', '-')}>{cell}</span>
            : headers[index] === 'Evidence link' && link ? <a className="panel-link" href={link} target="_blank" rel="noreferrer">Open evidence</a> : cell}
        </td>)}{actions && <td>{actions(id)}</td>}</tr>
      ))}</tbody>
    </table>
    {!rows.length && <div className="empty-state">No records match these filters.</div>}
    <div className="table-pagination">
      <span>{rows.length ? 'Showing ' + (first + 1) + '–' + Math.min(first + pageSize, rows.length) + ' of ' + rows.length : '0 records'}</span>
      {rows.length > pageSize && <div>
        <button className="pagination-button" type="button" disabled={!current} onClick={() => setPage(current - 1)} aria-label="Previous page"><ChevronLeft size={15}/></button>
        <span className="pagination-current">{current + 1}</span>
        <button className="pagination-button" type="button" disabled={first + pageSize >= rows.length} onClick={() => setPage(current + 1)} aria-label="Next page"><ChevronRight size={15}/></button>
      </div>}
    </div>
  </div>
}

export function Panel({ title, subtitle, children, id }) {
  return <article className="panel" id={id}>
    <div className="panel-header"><div><h2>{title}</h2><p>{subtitle}</p></div></div>
    {children}
  </article>
}

function Editor({ record, module, defaultCriterion, fixedCriterion, criterionOptions, defaultYear, defaultDepartment, states, onCancel, onSave, account }) {
  const restricted = !isAdmin(account)
  const [draft, setDraft] = useState(record || {
    title: '', owner: restricted ? account.name : '', department: restricted ? account.department : defaultDepartment || departmentNames[0], year: defaultYear,
    status: 'Draft', notes: '', value: '', criterion: defaultCriterion, link: '',
  })
  const patch = (field, value) => setDraft(previous => ({ ...previous, [field]: value }))
  const input = (field, label, extra = {}) => <label className="form-field"><span>{label}</span>
    <input value={draft[field] ?? ''} onChange={event => patch(field, event.target.value)} {...extra}/>
  </label>
  function submit(event) {
    event.preventDefault()
    if (!draft.title.trim() || !draft.owner.trim()) return
    onSave({
      ...draft, id: draft.id || crypto.randomUUID(), title: draft.title.trim(), owner: draft.owner.trim(),
      value: module.metric ? Number(draft.value) : '',
    })
  }
  return <Panel title={record ? 'Edit record' : 'Add record'} subtitle={module.name}>
    <form className="academic-form" onSubmit={submit}>
      <div className="form-grid">
        {input('title', module.subject, { required: true, maxLength: 180 })}
        {input('owner', module.owner, { required: true, maxLength: 100, readOnly: restricted })}
        <Select label="Department" value={draft.department} onChange={value => patch('department', value)} choices={restricted ? [account.department] : departmentNames}/>
        <Select label="Academic year" value={draft.year} onChange={value => patch('year', value)} choices={years}/>
        <Select label="Status" value={draft.status} onChange={value => patch('status', value)} choices={states}/>
        {module.metric && input('value', module.metric, {
          type: 'number', min: module.metric.includes('Mapping') ? 1 : 0,
          max: module.metric.includes('%') ? 100 : module.metric.includes('Mapping') ? 3 : undefined,
          step: module.metric.includes('Mapping') || module.metric.includes('seats') ? 1 : 0.01, required: true,
        })}
        {module.evidence && <Select label="Criterion" value={draft.criterion} onChange={value => patch('criterion', value)}
          choices={(fixedCriterion ? [catalogByKey.get(fixedCriterion)] : criterionOptions || catalog)
            .map(item => [criterionKey(item), item.code + ' · ' + item.title])} required/>}
        {module.evidence && input('link', 'Evidence link (optional)', { type: 'url', pattern: 'https?://.+' })}
        <label className="form-field"><span>Notes</span>
          <textarea rows={2} maxLength={1000} value={draft.notes} onChange={event => patch('notes', event.target.value)}/>
        </label>
      </div>
      <div className="form-actions">
        <button type="button" className="button button-outline" onClick={onCancel}>Cancel</button>
        <button className="button button-primary" type="submit">Save record</button>
      </div>
    </form>
  </Panel>
}

const catalogByKey = new Map(catalog.map(item => [criterionKey(item), item]))
const criterionCode = key => catalogByKey.get(key)?.code || ''

function Register({ module, records, setRecords, criterion, criterionOptions, defaultYear, account, scope, startNew }) {
  const [query, setQuery] = useState('')
  const [recordYear, setYear] = useState(defaultYear)
  const [recordDepartment, setDepartment] = useState('')
  const year = scope?.year ?? recordYear
  const department = scope?.department ?? recordDepartment
  const allowedCriteria = criterionOptions && new Set(criterionOptions.map(criterionKey))
  const [status, setStatus] = useState('')
  const [editor, setEditor] = useState(startNew ? 'new' : null)
  const editorPosition = useRef(null)
  useEffect(() => {
    if (startNew) editorPosition.current?.scrollIntoView({ block: 'start' })
  }, [startNew])
  const [message, setMessage] = useState('')
  const admin = isAdmin(account)
  const states = module.evidence ? evidenceStates : generalStates
  const editable = record => (!module.evidence || ['Draft', 'Rejected'].includes(record.status)) &&
    (admin || record.owner === account.name)
  const headers = [module.subject, module.owner, 'Department', 'Academic year',
    ...(module.evidence ? ['Criterion', 'Evidence link'] : []), ...(module.metric ? [module.metric] : []), 'Status', 'Notes']
  const visible = records.filter(record => (!criterion || record.criterion === criterion) &&
    (!allowedCriteria || allowedCriteria.has(record.criterion)) &&
    (!year || record.year === year) && (!department || record.department === department) &&
    (!status || record.status === status) &&
    [record.title, record.owner, record.notes, criterionCode(record.criterion)].some(value => value?.toLowerCase().includes(query.trim().toLowerCase())))
  const rows = visible.map(record => ({
    id: record.id, status: headers.length - 2, link: /^https?:\/\//i.test(record.link || '') ? record.link : '',
    cells: [record.title, record.owner, record.department, record.year,
      ...(module.evidence ? [criterionCode(record.criterion), record.link || ''] : []), ...(module.metric ? [record.value] : []), record.status, record.notes],
  }))
  function save(record) {
    const prior = records.find(item => item.id === record.id)
    const event = auditEntry(account, prior ? 'Updated record' : 'Created record', module.name, record.id, prior, record)
    setRecords(previous => previous.some(item => item.id === record.id)
      ? previous.map(item => item.id === record.id ? record : item)
      : [record, ...previous], event)
    setEditor(null)
    setYear(record.year)
    setStatus('')
    setDepartment('')
    setQuery('')
    setMessage('Record updated.')
  }
  return <>
    <div className="workspace-toolbar">
      <div><h2>{module.name}</h2></div>
      <button className="button button-primary" type="button" onClick={() => setEditor('new')}><Plus size={16}/> {module.evidence ? 'Add evidence' : 'Add record'}</button>
    </div>
    {editor && <div ref={editorPosition}><Editor key={editor} module={module} record={records.find(record => record.id === editor)} account={account}
      defaultCriterion={criterion || criterionKey(criterionOptions?.[0] || catalog[0])} fixedCriterion={criterion} criterionOptions={criterionOptions}
      defaultYear={year || defaultYear || years[0]} defaultDepartment={department} states={module.evidence ? ['Draft', 'Submitted'] : states}
      onCancel={() => setEditor(null)} onSave={save}/></div>}
    {message && <p role="status" className="academic-message">{message}</p>}
    <div className="workspace-controls academic-controls">
      <label className="search-field"><Search size={16}/><input aria-label="Search records" value={query}
        onChange={event => setQuery(event.target.value)} placeholder="Search records…"/></label>
      {!scope && <Select label="Academic year" value={year} onChange={setYear} choices={[[ '', 'All years' ], ...years]}/>}
      {!scope && admin && <Select label="Department" value={department} onChange={setDepartment} choices={[[ '', 'All departments' ], ...departmentNames]}/>}
      <Select label="Status" value={status} onChange={setStatus} choices={[[ '', 'All statuses' ], ...states]}/>
      <ExportButtons title={module.name} headers={headers} rows={rows.map(row => row.cells)}
        filters={[year || 'All years', department || 'All departments', status || 'All statuses', criterion && criterionCode(criterion), query && 'Search: ' + query].filter(Boolean)}/>
    </div>
    <RecordsTable headers={headers} rows={rows} actions={id => {
      const current = records.find(item => item.id === id)
      const canReview = admin && module.evidence && ['Submitted', 'In review'].includes(current.status)
      return <div className="academic-row-actions">
      {editable(current) && <button className="button button-outline" type="button" onClick={() => setEditor(id)}>Edit</button>}
      {canReview && ['Verified', 'Rejected'].map(result =>
        <button key={result} type="button" className="button button-outline" onClick={() =>
          save({ ...current, status: result, reviewedBy: account.name, reviewedAt: new Date().toISOString() })}>
          {result === 'Verified' ? 'Verify' : 'Reject'}
        </button>)}
      {current.attachments?.map(photo => <button key={photo.id} className="button button-outline" type="button"
        onClick={() => openPhoto(photo).catch(error => setMessage(error.message))}>{photo.name}</button>)}
      {admin && <button className="button button-outline" type="button" onClick={() => {
        if (window.confirm('Delete this demo record?')) {
          const prior = records.find(item => item.id === id)
          setRecords(previous => previous.filter(record => record.id !== id), auditEntry(account, 'Deleted record', module.name, id, prior))
          if (editor === id) setEditor(null)
          setMessage('Record deleted.')
        }
      }}>Delete</button>}
      </div>
    }}/>
  </>
}

export function registersFor(account) {
  return registerModules.filter(module => {
    if (isAdmin(account)) return true
    if (account.role === 'Student') return ['Student surveys', 'Grievances', 'Career guidance', 'Industry training', 'Incubation'].includes(module.name)
    return ['Faculty & research', 'Teaching & student outcomes'].includes(module.group) ||
      (has(account, 'HOD') && ['Campus & mentoring', 'Quality & governance'].includes(module.group))
  })
}

function Modules({ data, update, defaultYear, account }) {
  const available = registersFor(account)
  const groups = [...new Set(available.map(module => module.group))]
  const requested = available.find(item => item.id === overviewSection())
  const [group, setGroup] = useState(requested?.group || groups[0])
  const choices = available.filter(module => module.group === group)
  const [selected, setSelected] = useState(requested?.id || '')
  const module = choices.find(item => item.id === selected) || choices[0]
  if (!module) return <Panel title="Academic modules" subtitle="No registers are available for this account." />
  return <>
    <div className="workspace-controls academic-controls">
      <Select label="Module area" value={group} onChange={setGroup} choices={groups}/>
      <Select label="Register" value={module.id} onChange={setSelected} choices={choices.map(item => [item.id, item.name])}/>
    </div>
    <Register key={module.id + defaultYear} module={module} records={(data.registers[module.id] || []).filter(record =>
      isAdmin(account) || (has(account, 'HOD') ? record.department === account.department : record.owner === account.name))} defaultYear={defaultYear} account={account}
      setRecords={(apply, event) => update(previous => ({
        ...previous, registers: { ...previous.registers, [module.id]: apply(previous.registers[module.id] || []) },
        campus: { ...previous.campus, audit: [event, ...previous.campus.audit] },
      }))}/>
  </>
}

function Calculator() {
  const [id, setId] = useState('5.1')
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const config = calculations.find(item => item.id === id)
  const labels = config.single ? ['Three-year total'] : config.historical ? ['CAYm1', 'CAYm2', 'CAYm3'] : ['CAY', 'CAYm1', 'CAYm2']
  return <Panel title="NBA formula calculator" subtitle="Draft calculations from the reference ERP. Review the figures against the applicable SAR before submission.">
    <div className="academic-form">
      <Select label="Criterion" value={id} onChange={value => { setId(value); setResult(null); setError('') }}
        choices={calculations.map(item => [item.id, item.id + ' · ' + item.name])}/>
      <p>{config.description}</p>
      <form key={id} onSubmit={event => {
        event.preventDefault()
        const form = new FormData(event.currentTarget)
        const figures = labels.map((_, index) => Object.fromEntries(Object.keys(config.fields)
          .map(field => [field, Number(form.get(index + '-' + field))])))
        try { setResult(calculate(config, figures)); setError('') }
        catch (failure) { setResult(null); setError(failure.message) }
      }}>
        <div className="academic-calculator-grid">{labels.map((label, index) => <fieldset key={label}>
          <legend>{label}</legend>
          {Object.entries(config.fields).map(([field, title]) => <label className="form-field" key={field}><span>{title}</span>
            <input name={index + '-' + field} type="number" min="0" max={field === 'meanGpa' ? 10 : field === 'meanPercentage' ? 100 : undefined}
              step="0.01" required={!['meanGpa', 'meanPercentage'].includes(field)}/>
          </label>)}
        </fieldset>)}</div>
        <button className="button button-primary" type="submit">Calculate</button>
      </form>
      {error && <p role="alert">{error}</p>}
      {result && <div role="status" className="academic-result">
        {result.values.map((value, index) => <b key={labels[index]}>{labels[index]} · {Array.isArray(value)
          ? value.map(item => item.toFixed(2)).join(' / ') : value.toFixed(2) + config.unit}</b>)}
        {result.average !== undefined && !config.single && <b>Average · {result.average.toFixed(2)}{config.unit}</b>}
        {result.marks !== undefined && <b>Draft marks · {result.marks}</b>}
      </div>}
    </div>
  </Panel>
}

function Sar({ data, update, defaultYear, account }) {
  const sections = [...new Set(catalog.map(item => item.section))]
  const requestedSection = overviewSection().split(':')
  const criterionLink = requestedSection[0] === 'criterion' && sections.includes(requestedSection[1])
  const views = ['Overview', 'Criteria & evidence', 'All evidence', 'Formula calculator', 'SAR evidence package']
  const [tab, setTab] = useState(criterionLink ? 'Criteria & evidence' : overviewChoice(views, 'Overview'))
  const [section, setSection] = useState(criterionLink ? requestedSection[1] : sections[0])
  const [subsection, setSubsection] = useState('')
  const [selected, setSelected] = useState('')
  const [editorRequest, setEditorRequest] = useState(0)
  const numeric = /^\d+$/.test(section)
  const groups = numeric ? criterionSections(catalog, section) : []
  const group = groups.find(itemGroup => itemGroup.code === subsection)
  const entries = group?.entries || catalog.filter(item => item.section === section)
  const item = entries.find(entry => criterionKey(entry) === selected)
  const heading = item || (group && { code: group.code, title: group.title, description: group.description }) ||
    catalog.find(entry => entry.section === section && entry.code === section) || entries[0]
  const criterion = item ? criterionKey(item) : ''
  const scoped = data.evidence.filter(record => isAdmin(account) || record.department === account.department)
  const [exportYear, setExportYear] = useState(defaultYear)
  const [exportDepartment, setExportDepartment] = useState('')
  const [working, setWorking] = useState('')
  const [exportError, setExportError] = useState('')
  const selectedDepartment = exportDepartment || (isAdmin(account) ? '' : account.department)
  const scope = { year: exportYear, department: selectedDepartment }
  const progress = buildSarProgress(catalog, scoped, scope)
  const entryKeys = new Set((item ? [item] : entries).map(criterionKey))
  const requirements = progress.sections.find(value => value.section === section).requirements.filter(value => entryKeys.has(value.key))
  const schedules = sarTables.filter(table => entryKeys.has(section + ':' + table.section))
  const { rows: packageRows, summary } = tab === 'SAR evidence package'
    ? buildSarPackage(catalog, scoped, scope) : { rows: [], summary: {} }
  const scopeControls = <>
    <Select label="Academic year" value={exportYear} onChange={setExportYear} choices={[[ '', 'All years' ], ...years]}/>
    {isAdmin(account) && <Select label="Department" value={exportDepartment} onChange={setExportDepartment} choices={[[ '', 'All departments' ], ...departmentNames]}/>}
  </>
  function openSection(value) {
    setSection(value)
    setSubsection('')
    setSelected('')
    setEditorRequest(0)
    setExportError('')
    setTab('Criteria & evidence')
  }
  function selectRequirement(value) {
    setSelected(value)
    setEditorRequest(0)
  }
  async function download(subcriterion) {
    setWorking(subcriterion || section)
    setExportError('')
    try {
      const report = buildCriterionReport(catalog, scoped, { ...scope, criterion: section, subcriterion })
      await exportCriterionPdf(report, sarTableRecords({ campus: data.campus, activities: data.registers[activityRegister] }, scope))
    }
    catch { setExportError('The PDF could not be created. Try the export again.') }
    finally { setWorking('') }
  }
  return <>
    <div className="workspace-controls academic-controls">
      <Select label="SAR workspace" value={tab} onChange={value => { setTab(value); setEditorRequest(0) }}
        choices={views}/>
      {tab === 'Overview' && scopeControls}
      {tab === 'Criteria & evidence' && <>
        <Select label="SAR section" value={section} onChange={openSection} choices={sections.map(value => [value, sectionLabel(value)])}/>
        {numeric && <Select label="Sub-criterion" value={subsection} onChange={value => { setSubsection(value); selectRequirement(''); setExportError('') }}
          choices={[[ '', 'All sub-criteria' ], ...groups.map(itemGroup => [itemGroup.code, itemGroup.code + ' · ' + itemGroup.title])]}/>}
        <Select label="Evidence requirement" value={criterion} onChange={selectRequirement}
          choices={[[ '', 'All requirements' ], ...entries.map(entry => [criterionKey(entry), entry.code + ' · ' + entry.title])]}/>
        {scopeControls}
      </>}
    </div>
    {tab === 'Overview' ? <SarProgressDashboard progress={progress} onOpenSection={openSection}/> :
      tab === 'Formula calculator' ? <Calculator/> : tab === 'SAR evidence package' ? <Panel title="SAR evidence package" subtitle="Complete Tier-I catalog, including criteria with missing evidence.">
      <div className="workspace-controls academic-controls">
        {scopeControls}
        <ExportButtons title="NBA Tier-I SAR evidence package" headers={sarHeaders}
          rows={packageRows} filters={[exportYear || 'All years', selectedDepartment || 'All departments',
            summary.covered + ' of ' + summary.requirements + ' requirements with evidence', summary.verified + ' with verified evidence']}/>
      </div>
      <p>{summary.requirements} requirements · {summary.covered} with evidence · {summary.verified} verified · {summary.missing} missing</p>
    </Panel> : <>
      {tab === 'Criteria & evidence' && <>
        <Panel title={numeric ? heading.code + ' · ' + heading.title : heading.title} subtitle={heading.description}>
        {numeric && <>
          <div className="campus-actions">
            <button className="button button-primary" type="button" onClick={() => download()} disabled={!!working}>
              <Download size={15}/> Export criterion {section} PDF
            </button>
            {group && <button className="button button-outline" type="button" onClick={() => download(group.code)} disabled={!!working}>
              <Download size={15}/> {group.code === section ? 'Export criterion-wide requirements PDF' : 'Export sub-criterion ' + group.code + ' PDF'}
            </button>}
          </div>
          <p className="academic-message">PDFs follow the Tier-I SAR layout with numbered sections, marks, and tables. Blank fields stay visible, and the appendix lists evidence and gaps.</p>
          {schedules.length > 0 && <details>
            <summary>Tables in this section ({schedules.length})</summary>
            <ul>{schedules.map(table => <li key={table.number}>Table {table.number} · {table.title}</li>)}</ul>
          </details>}
          {exportError && <p role="alert">{exportError}</p>}
        </>}
        </Panel>
        <SarRequirementChecklist key={JSON.stringify([section, subsection, criterion, scope])} requirements={requirements}
          onOpen={selectRequirement} onAdd={value => { setSelected(value); setEditorRequest(current => current + 1) }}/>
      </>}
      <Register key={JSON.stringify([tab, section, subsection, criterion, editorRequest])} module={evidenceModule}
        records={scoped} defaultYear={defaultYear} account={account} startNew={Boolean(editorRequest)}
        criterion={tab === 'Criteria & evidence' ? criterion : ''}
        criterionOptions={tab === 'Criteria & evidence' ? entries : undefined}
        scope={tab === 'Criteria & evidence' ? scope : undefined}
        setRecords={(apply, event) => update(previous => ({ ...previous, evidence: apply(previous.evidence),
          campus: { ...previous.campus, audit: [event, ...previous.campus.audit] },
        }))}/>
    </>}
  </>
}

const reportTypes = directoryReportTypes
const average = values => values.reduce((sum, value) => sum + Number(value), 0) / values.length
const round = number => Number(number.toFixed(2))

function makeReport(type, data, year, department, people) {
  const scope = record => (!year || record.year === year) && (!department || record.department === department)
  const register = name => (data.registers[modules.find(item => item.name === name).id] || []).filter(scope)
  if (type === 'Imported semester attendance') {
    const courses = new Map(data.campus.courses.map(item => [item.id, item]))
    const accounts = new Map(data.campus.accounts.map(item => [item.id, item]))
    return { headers: ['Student', 'Course', 'Semester', 'Workbook', 'Conducted', 'Attended', 'Attendance (%)'],
      rows: (data.campus.attendanceImports || []).filter(item => scope({ ...item, department: courses.get(item.courseId)?.department }))
        .map(item => [accounts.get(item.studentId)?.name || item.studentId, courses.get(item.courseId)?.title || item.courseId,
          item.semester, item.filename, item.conducted, item.attended, Math.round(item.attended * 10000 / item.conducted) / 100]),
      subtitle: 'Imported workbook totals. Session attendance is reported separately.' }
  }
  if (type === 'Activity delivery and spending') {
    const activities = (data.registers[activityRegister] || []).filter(scope).filter(item => item.date || item.completion)
    return { headers: ['Activity', 'Department', 'Approval', 'Delivery', 'Report', 'Expected', 'Actual', 'Budget (INR)', 'Actual spend (INR)'],
      rows: activities.map(item => [item.title, item.department, approvalState(item), deliveryState(item), item.completion?.status || 'Pending',
        item.expected ?? '—', item.completion?.actual ?? '—', item.budget ?? '—', item.completion?.spend ?? '—']),
      subtitle: 'Planned versus actual figures. Completion figures are labelled with the report status.' }
  }
  if (type === 'Activity PO / PSO coverage') {
    const counts = new Map()
    for (const item of (data.registers[activityRegister] || []).filter(scope)) {
      if (item.completion?.status !== 'Verified') continue
      for (const [outcome, level] of Object.entries(item.mappings || {})) {
        if (Number(level) > 0) counts.set(outcome, (counts.get(outcome) || 0) + 1)
      }
    }
    return { headers: ['Outcome', 'Verified activities'], rows: [...counts].sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true })) }
  }
  if (type === 'Attendance by department' || type === 'Assessment performance') {
    const attendance = type === 'Attendance by department'
    const archived = ['2024–25', '2023–24'].includes(year)
    const averages = new Map()
    if (archived) {
      for (const record of register(attendance ? 'Attendance records' : 'Assessment marks')) {
        if (!averages.has(record.department)) averages.set(record.department, [])
        averages.get(record.department).push(record.value)
      }
    }
    return { headers: ['Department', 'Entries', attendance ? 'Attendance (%)' : 'Average marks (%)'],
      rows: archived ? [...averages].map(([name, values]) => [name, values.length, round(average(values))])
        : teachingReport(data.campus, attendance ? 'attendance' : 'marks', year, department),
      subtitle: archived ? 'Archived fictional aggregate records.' : 'Calculated from saved course entries.' }
  }
  if (type === 'Course registration' && (!year || !['2024–25', '2023–24'].includes(year))) {
    const counts = new Map()
    for (const course of data.campus.courses) {
      if ((department && course.department !== department) || (year && (course.year || years[0]) !== year)) continue
      counts.set(course.department, (counts.get(course.department) || 0) + course.studentIds.length)
    }
    return { headers: ['Department', 'Registrations'], rows: Array.from(counts) }
  }
  if (type === 'Student–faculty ratio') {
    const rows = departments.filter(item => !department || item.name === department).map(item => {
      const sections = data.campus.courses.filter(course => course.department === item.name && (!year || (course.year || years[0]) === year))
      const students = new Set(sections.flatMap(course => course.studentIds)).size
      const faculty = new Set(sections.map(course => course.facultyId)).size
      return [item.name, students, faculty, faculty ? round(students / faculty) : '—']
    })
    return { headers: ['Department', 'Students', 'Faculty', 'Students per faculty'], rows, subtitle: 'Unique students and instructors in registered course sections. Use the NBA calculator for Criterion 5.1 adjustments.' }
  }
  if (type === 'Student financials') {
    const rows = data.operations.bills.filter(scope).map(bill => {
      const balance = billBalance(data.operations, bill)
      return [bill.id, bill.student, bill.department, bill.amount / 100, balance.collected / 100,
        balance.refunded / 100, balance.applied / 100, balance.outstanding / 100]
    })
    return { headers: ['Invoice', 'Student', 'Department', 'Billed (INR)', 'Net collected (INR)',
      'Refunded (INR)', 'Applied aid (INR)', 'Outstanding (INR)'], rows }
  }
  if (type === 'NBA evidence coverage') {
    const evidence = data.evidence.filter(scope)
    const rows = [...new Set(catalog.map(item => item.section))].map(section => {
      const criteria = catalog.filter(item => item.section === section)
      const records = evidence.filter(record => catalogByKey.get(record.criterion)?.section === section)
      return [sectionLabel(section), criteria.length, new Set(records.map(record => record.criterion)).size,
        records.length, records.filter(record => record.status === 'Verified').length]
    })
    return { headers: ['Section', 'Catalog entries', 'Entries with evidence', 'Evidence records', 'Verified'], rows }
  }
  const numericReports = {
    'Faculty workload': ['Workload & visiting faculty', 'Average hours per week'],
    'CO attainment': ['CO attainment', 'Average attainment (%)'],
    'PO attainment': ['PO attainment', 'Average attainment (%)'],
  }
  const numeric = numericReports[type]
  const groupByFaculty = type === 'Faculty workload' || type === 'Faculty research output'
  const groupByStatus = type === 'Activity approval status' || type === 'Academic audits'
  const measure = (numeric ? numeric[0] : {
    'Course registration': 'Course registration', 'Faculty research output': 'Research & publications',
    'Activity approval status': 'Activities & approvals', 'Academic audits': 'Academic audits',
  }[type])
  const groups = new Map()
  for (const record of register(measure)) {
    if (groupByFaculty && people.length && !people.includes(record.owner)) continue
    const key = groupByFaculty ? record.owner : groupByStatus ? record.status : record.department
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(record.value)
  }
  const rows = [...groups].map(([name, values]) => [name, values.length, ...(numeric ? [round(average(values))] : [])])
  return { headers: [groupByFaculty ? 'Faculty' : groupByStatus ? 'Status' : 'Department', 'Records', ...(numeric ? [numeric[1]] : [])], rows }
}

function Reports({ data, defaultYear, account }) {
  const [type, setType] = useState(() => overviewChoice(reportTypes, reportTypes[0]))
  const [year, setYear] = useState(defaultYear)
  const [department, setDepartment] = useState(isAdmin(account) ? '' : account.department)
  const [people, setPeople] = useState([])
  const compareFaculty = type === 'Faculty workload' || type === 'Faculty research output'
  const facultyRegister = modules.find(item => item.name === (type === 'Faculty workload' ? 'Workload & visiting faculty' : 'Research & publications'))
  const faculty = [...new Set((data.registers[facultyRegister.id] || [])
    .filter(record => (!department || record.department === department) && (!year || record.year === year))
    .map(record => record.owner))].sort()
  const { headers, rows, subtitle } = makeReport(type, data, year, department, people)
  const spending = type === 'Activity delivery and spending'
  const chartData = rows.map(row => ({ name: row[0], value: Number.isFinite(row.at(-1)) ? row.at(-1) : null,
    planned: spending && Number.isFinite(row.at(-2)) ? row.at(-2) : null }))
  return <>
    <div className="workspace-controls academic-controls">
      <Select label="Report" value={type} onChange={value => { setType(value); setPeople([]) }} choices={isAdmin(account) ? reportTypes : reportTypes.filter(report => report !== 'Student financials')}/>
      <Select label="Academic year" value={year} onChange={value => { setYear(value); setPeople([]) }} choices={[[ '', 'All years' ], ...years]}/>
      <Select label="Department" value={department} onChange={value => { setDepartment(value); setPeople([]) }}
        choices={isAdmin(account) ? [[ '', 'All departments' ], ...departmentNames] : [account.department]}/>
      <ExportButtons title={type} headers={headers} rows={rows}
        filters={[year || 'All years', department || 'All departments', compareFaculty && people.length ? people.join(', ') : ''].filter(Boolean)}/>
      {compareFaculty && faculty.length > 0 && <fieldset className="academic-faculty"><legend>Compare faculty · all when none selected</legend>
        {faculty.map(name => <label key={name}><input type="checkbox" checked={people.includes(name)} onChange={event => {
          const checked = event.target.checked
          setPeople(current => checked ? [...current, name] : current.filter(item => item !== name))
        }}/>{name}</label>)}
      </fieldset>}
    </div>
    <Panel title={type} subtitle={subtitle || 'Calculated from academic demo records for the selected filters.'}>
      {rows.length > 0 && <div className="academic-chart" role="img" aria-label={type + ' chart; values are also listed in the table'}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 12, right: 12, bottom: 8, left: 12 }}>
            <CartesianGrid stroke="#edf1f5" vertical={false}/><XAxis dataKey="name" tick={{ fontSize: 13, fill: '#233f60' }}/>
            <YAxis tick={{ fontSize: 13, fill: '#233f60' }}/><Tooltip/>
            {spending && <Bar dataKey="planned" name="Budget (INR)" fill="#267a68" maxBarSize={46}/>}
            <Bar dataKey="value" name={headers.at(-1)} fill="#1878d2" maxBarSize={46}/>
          </BarChart>
        </ResponsiveContainer>
      </div>}
    </Panel>
    <RecordsTable key={type} headers={headers} rows={rows.map((cells, index) => ({ id: type + index, cells }))}/>
  </>
}

export default function AcademicWorkspace({ active, data, update, account }) {
  const shared = { data, update, account, defaultYear: years[0] }
  return <div className={`workspace-content academic-workspace${active === 'Reports & analytics' ? ' academic-reports' : ''}`}>
    {active === 'Academic modules' ? <Modules {...shared}/> : active === 'NBA SAR Center'
      ? <Sar {...shared}/> : <Reports {...shared}/>}
  </div>
}
