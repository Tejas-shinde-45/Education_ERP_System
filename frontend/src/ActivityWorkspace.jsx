import { useState } from 'react'
import { overviewChoice } from './moduleDirectory'
import { ExportButtons, Panel, RecordsTable, Select } from './AcademicWorkspace'
import { Action, dateTime, Field, OperationForm } from './OperationsUI'
import { activityRegister, approvalOptions, has, isAdmin, reviewActivity } from './campusData'
import { activityConflicts, activitySchedule, activityTypes, approvalState, deliveryState, proposalFields } from './activityOperations'
import { cohorts, departments, terms } from './studentOperations'
import { Completion, CompletionSummary } from './ActivityCompletion'

const stateChoices = ['All statuses', 'Draft', 'Submitted', 'HOD approved', 'IQAC approved', 'Approved', 'Rejected', 'Postponed', 'Cancelled']
const isOwner = (item, account) => item.ownerId ? item.ownerId === account.id : item.owner === account.name
const canCoordinate = (item, account) => isAdmin(account) || isOwner(item, account) || item.coordinatorId === account.id

function Proposal({ current, account, campus, records, schedule, onSave, close, clubId }) {
  const defaultDepartment = current?.department || account.department || departments[0]
  const [department, setDepartment] = useState(defaultDepartment)
  const staff = campus.accounts.filter(person => person.active && person.role === 'Faculty' && person.department === department)
  const [target, setTarget] = useState(current?.cohorts || [])
  const [mapping, setMapping] = useState(current?.mappings || {})
  const clubs = (campus.clubs || []).filter(club => club.ownerId === account.id)
  const outcomes = [...Array.from({ length: 12 }, (_, index) => 'PO' + (index + 1)), 'PSO1', 'PSO2', 'PSO3']
  return <Panel title={current ? 'Edit activity proposal' : 'New activity proposal'} subtitle="Capture the plan and check the schedule before review.">
    <OperationForm onSave={fields => {
      const coordinator = staff.find(person => person.id === fields.coordinatorId)
      const linkedClub = account.role === 'Student' ? clubs.find(club => club.id === fields.clubId)?.id : current?.clubId
      if (account.role === 'Student' && !linkedClub) throw new Error('Choose a club you own.')
      const proposal = proposalFields({ ...fields, clubId: linkedClub, coordinator: coordinator?.name || '' }, target, mapping, account, current)
      const conflicts = activityConflicts(proposal, records, schedule)
      if (conflicts.length) throw new Error(conflictText(conflicts))
      return onSave(proposal)
    }} close={close} submit="Save proposal">
      <Field name="title" label="Activity title" defaultValue={current?.title} maxLength={120}/>
      {account.role === 'Student' && <Field name="clubId" label="Your club" choices={clubs.map(club => [club.id, club.name])}
        defaultValue={current?.clubId || clubId}/>}
      <Field name="type" label="Activity type" choices={activityTypes} defaultValue={current?.type}/>
      <Field name="department" label="Department" value={department} onChange={event => setDepartment(event.target.value)}
        choices={isAdmin(account) ? departments : [defaultDepartment]}/>
      <Field key={department} name="coordinatorId" label="Coordinator" choices={staff.map(person => [person.id, person.name])} defaultValue={current?.coordinatorId}/>
      <Field name="programme" label="Programme" defaultValue={current?.programme} maxLength={100}/>
      <Field name="term" label="Academic term" choices={terms} defaultValue={current?.term || terms[0]}/>
      <Field name="date" label="Date" type="date" defaultValue={current?.date}/>
      <Field name="venue" label="Venue or room" maxLength={100} defaultValue={current?.venue}/>
      <Field name="start" label="Starts at (IST)" type="time" defaultValue={current?.start}/>
      <Field name="end" label="Ends at (IST)" type="time" defaultValue={current?.end}/>
      <Field name="expected" label="Expected participants" type="number" min="1" defaultValue={current?.expected || 30}/>
      <Field name="budget" label="Planned budget (INR)" type="number" min="0" step="0.01" defaultValue={current?.budget ?? 0}/>
      <Field name="notes" label="Description" defaultValue={current?.notes} maxLength={500}/>
      <Field name="objectives" label="Learning objectives" defaultValue={current?.objectives} maxLength={500}/>
      <fieldset className="campus-addons"><legend>Target cohorts</legend>{cohorts.map(cohort => <label key={cohort}>
        <input type="checkbox" checked={target.includes(cohort)} onChange={event => setTarget(event.target.checked
          ? cohorts.filter(item => target.includes(item) || item === cohort) : target.filter(item => item !== cohort))}/>{cohort}
      </label>)}</fieldset>
      <details className="campus-addons"><summary>PO / PSO mapping</summary><div className="activity-mappings">{outcomes.map(outcome =>
        <Select key={outcome} label={outcome} value={mapping[outcome] || '0'} onChange={value => setMapping(previous => ({ ...previous, [outcome]: value }))}
          choices={[[ '0', 'None' ], ['1', '1 · Low'], ['2', '2 · Medium'], ['3', '3 · High']]}/>)}</div></details>
    </OperationForm>
  </Panel>
}

export function conflictText(conflicts) {
  return conflicts.map(({ item, reasons }) => item.source + ': ' + item.course + ' (' + reasons.join(', ') + ', ' + item.start + '–' + item.end + ')').join(' · ')
}

function Calendar({ records, open }) {
  const [month, setMonth] = useState(() => records.find(item => item.date)?.date.slice(0, 7) || new Date().toISOString().slice(0, 7))
  const [year, number] = month.split('-').map(Number)
  const offset = (new Date(Date.UTC(year, number - 1, 1)).getUTCDay() + 6) % 7
  const days = new Date(Date.UTC(year, number, 0)).getUTCDate()
  return <Panel title="Activity calendar" subtitle="Scheduled proposals and approved activities · IST">
    <Field label="Calendar month" name="month" type="month" value={month} onChange={event => event.target.value && setMonth(event.target.value)}/>
    <div className="activity-calendar" role="group" aria-label="Monthly activity calendar">
      {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(day => <strong key={day}>{day}</strong>)}
      {Array.from({ length: offset }, (_, i) => <span key={'pad-' + i}/>)}
      {Array.from({ length: days }, (_, i) => {
        const day = month + '-' + String(i + 1).padStart(2, '0')
        return <div className="activity-day" key={day}><b>{i + 1}</b>
          {records.filter(item => item.date === day && activitySchedule(item) === 'Scheduled').sort((a, b) => a.start.localeCompare(b.start)).map(item =>
            <button key={item.id} className="button button-outline" onClick={() => open(item.id)}>{item.start} · {item.title}</button>)}
        </div>
      })}
    </div>
  </Panel>
}

import { EventAllocations } from './ActivityAudit'

export default function Activities({ data, account, save, saveCompletion, focus }) {
  const [view, setView] = useState(() => overviewChoice(['Register', 'Calendar', 'Review queue'], 'Register'))
  const [selected, setSelected] = useState(focus?.activityId || '')
  const [editor, setEditor] = useState(focus?.create ? 'new' : '')
  const [filter, setFilter] = useState('All statuses')
  const [search, setSearch] = useState('')
  const [notice, setNotice] = useState('')
  const records = data.registers[activityRegister] || []
  const canPropose = isAdmin(account) || account.role === 'Faculty'
  const visible = records.filter(item => !item.clubId && (canCoordinate(item, account) || (has(account, 'HOD') && account.department === item.department) ||
    (approvalState(item) === 'Approved' && activitySchedule(item) === 'Scheduled' && (account.role !== 'Student' || item.department === account.department))))
  const current = visible.find(item => item.id === selected)
  const stage = current && approvalOptions(current, account)
  const schedule = data.operations.schedule
  const shown = visible.filter(item => (view !== 'Review queue' || activitySchedule(item) === 'Scheduled' && approvalOptions(item, account)) &&
    (filter === 'All statuses' || [approvalState(item), activitySchedule(item)].includes(filter)) &&
    [item.title, item.department, item.venue].some(value => value?.toLowerCase().includes(search.trim().toLowerCase())))
  const headers = ['Activity', 'Coordinator', 'Department', 'Date', 'Venue', 'Approval', 'Delivery', 'Report']
  const rows = shown.map(item => ({ id: item.id, cells: [item.title, item.coordinator || item.owner, item.department, item.date || '—',
    item.venue || '—', approvalState(item), deliveryState(item), item.completion?.status || '—'] }))
  async function persist(next, action) {
    const prior = records.find(item => item.id === next.id)
    const changes = prior ? records.map(item => item.id === next.id ? next : item) : [...records, next]
    await save(activityRegister, changes, action, next.id, prior, next)
    setSelected(next.id)
    setEditor('')
    setNotice(action)
  }
  function check(item) {
    const hits = activityConflicts(item, records, schedule)
    if (hits.length) throw new Error(conflictText(hits))
  }
  async function submit() {
    try {
      if (!current.date || !current.venue || !current.cohorts?.length) throw new Error('Complete the proposal details before submission.')
      check(current)
      await persist({ ...current, status: 'Submitted' }, 'Submitted to HOD')
    } catch (error) { setNotice(error.message) }
  }
  const owner = current && canCoordinate(current, account)
  const open = id => { setSelected(id); setEditor(''); setNotice('') }
  return <div className="academic-workspace campus-stack">
    <div className="workspace-controls academic-controls">
      <Select label="Activity workspace" value={view} onChange={next => { setView(next); setFilter('All statuses'); open('') }} choices={['Register', 'Calendar', 'Review queue']}/>
      <Select label="Status" value={filter} onChange={setFilter} choices={stateChoices}/>
      <Field name="search" label="Find activity" value={search} onChange={event => setSearch(event.target.value)} required={false}/>
      {canPropose && <Action onClick={() => { open(''); setEditor('new') }}>Propose activity</Action>}
    </div>
    {notice && <p role="status" className="academic-message">{notice}</p>}
    {editor === 'new' || editor === 'proposal' ? <Proposal key={current?.id || 'new'} current={current} account={account}
      campus={data.campus} records={records} schedule={schedule} close={() => setEditor('')} clubId={focus?.clubId}
      onSave={proposal => persist(proposal, current ? 'Updated proposal' : 'Created proposal')}/> : null}
    {current && editor !== 'proposal' && <Panel title={current.title} subtitle={[approvalState(current), deliveryState(current), current.department].join(' · ')}>
      <p>{current.notes}</p>
      {current.date && <p>{current.date} · {current.start}–{current.end} IST · {current.venue} · {current.programme}</p>}
      {current.cohorts?.length > 0 && <p>Target cohorts {current.cohorts.join(', ')} · {current.expected} expected · ₹{current.budget.toLocaleString('en-IN')} planned</p>}
      {current.objectives && <p>{current.objectives}</p>}
      <div className="campus-actions">
        {owner && !current.completion && !['Cancelled', 'Delivered', 'In progress', 'Awaiting completion report'].includes(deliveryState(current)) &&
          !['Submitted', 'HOD approved', 'IQAC approved'].includes(current.status) &&
          <Action onClick={() => setEditor('proposal')}>{activitySchedule(current) === 'Postponed' ? 'Reschedule' : 'Edit proposal'}</Action>}
        {owner && current.status === 'Draft' && activitySchedule(current) === 'Scheduled' && <Action onClick={submit}>Submit to HOD</Action>}
        {owner && current.date && activitySchedule(current) === 'Scheduled' && !current.completion &&
          ['Submitted', 'HOD approved', 'IQAC approved', 'Approved'].includes(current.status) && <>
            <Action onClick={() => setEditor('Postponed')}>Postpone</Action>
            <Action onClick={() => setEditor('Cancelled')}>Cancel event</Action>
          </>}
        {owner && deliveryState(current) === 'Awaiting completion report' && current.completion?.status !== 'Submitted' &&
          <Action onClick={() => setEditor('completion')}>Complete activity report</Action>}
      </div>
      {['Postponed', 'Cancelled'].includes(editor) && <OperationForm key={editor} close={() => setEditor('')} submit={'Record ' + editor.toLowerCase()}
        onSave={({ reason }) => {
          if (!reason.trim()) throw new Error('Enter a reason.')
          return persist({ ...current, scheduleState: editor, reviews: [...(current.reviews || []), {
            stage: 'Delivery', decision: editor, reason: reason.trim(), actor: account.name, date: new Date().toISOString(),
          }] }, editor)
        }}>
        <Field name="reason" label="Reason" maxLength={300}/>
      </OperationForm>}
      {editor === 'completion' && <Completion activity={current} campus={data.campus} close={() => setEditor('')}
        submit={completion => persist({ ...current, completion }, 'Submitted completion report')}/>}
      {current.completion && <CompletionSummary key={current.id} activity={current} account={account} campus={data.campus}
        review={async (completion, evidence) => { await saveCompletion(current, completion, evidence); setNotice('Completion review saved') }}/>}
      {stage && activitySchedule(current) === 'Scheduled' && <OperationForm key={current.id + current.status} submit={'Record ' + stage + ' decision'}
        onSave={({ decision, reason }) => {
          if (decision === 'Approve') check(current)
          return persist(reviewActivity(current, account, decision, reason), stage + ' · ' + decision)
        }} close={() => open('')}>
        <Field name="decision" label="Decision" choices={['Approve', 'Return', 'Reject']}/>
        <Field name="reason" label="Review comment" maxLength={300}/>
      </OperationForm>}
      {(isAdmin(account) || account.role === 'Faculty' && (owner || has(account,'HOD') && current.department === account.department)) && <EventAllocations key={current.id} account={account} event={current} campus={data.campus} onDelete={async reason=>{
        await save(activityRegister, [], 'Deleted event', current.id, current, null, reason)
        open(''); setNotice('Event deleted')
      }}/>}
      {Boolean(current.reviews?.length) && <ul className="operation-history">{current.reviews.map((review, index) =>
        <li key={index}><b>{review.stage} · {review.decision}</b> · {review.reason}<small>{review.actor} · {dateTime(review.date)}</small></li>)}</ul>}
    </Panel>}
    {view === 'Calendar' ? <Calendar records={shown} open={open}/> : <Panel title={view === 'Review queue' ? 'Awaiting your review' : 'Activity register'} subtitle={rows.length + ' records'}>
      <ExportButtons title={view === 'Review queue' ? 'Activity review queue' : 'Activity register'} headers={headers} rows={rows.map(row => row.cells)}/>
      <RecordsTable headers={headers} rows={rows} actions={id => <Action onClick={() => open(id)}>Open</Action>}/>
    </Panel>}
  </div>
}
