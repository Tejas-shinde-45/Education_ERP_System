import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Download, Plus, Search } from 'lucide-react'
import { Field, OperationForm } from './OperationsUI'
import { moduleDirectory } from './moduleDirectory'
import { workspaceRequest } from './educationServices'
import { WadiaSectionLoader } from './WadiaLoaders'
import './completion-tracker.css'

export const completionsPath = '/completions'
const kinds = { gap: 'Gap', improvement: 'Improvement', idea: 'Idea' }
const statuses = {
  proposed: 'Proposed', planned: 'Planned', in_progress: 'In progress', blocked: 'Blocked',
  review: 'Ready to verify', done: 'Verified', deferred: 'Deferred',
}
const priorities = { high: 'High', medium: 'Medium', low: 'Low' }
const environments = { local: 'Local', staging: 'Staging', production: 'Production' }
const moduleChoices = moduleDirectory.map(item => item.name)
const noFilter = (label, choices) => [['', label], ...choices]
const emptyFilters = { module: '', kind: '', status: '', priority: '', environment: '', q: '' }
const emptyData = { items: [], modules: [], page: 1, pages: 1, total: 0 }

function filtersQuery(filters) {
  return new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== '')).toString()
}

function StatusPill({ status }) {
  return <span className="completion-pill" data-status={status}>{statuses[status]}</span>
}

function CompletionEditor({ item, initialModule, initialKind, close, onSave }) {
  const current = item || {}
  const [module, setModule] = useState(current.module || initialModule || moduleChoices[0])
  const [submodule, setSubmodule] = useState(current.submodule || '')
  const [steps, setSteps] = useState(() => (current.checklist || []).map((step, index) => ({ ...step, key: index })))
  const [nextKey, setNextKey] = useState(steps.length)
  useEffect(() => {
    const heading = document.getElementById('completion-editor-title')
    heading?.focus({ preventScroll: true })
    heading?.scrollIntoView({ block: 'start' })
  }, [])
  const sections = moduleDirectory.find(entry => entry.name === module)?.sections.map(entry => entry.name) || []
  if (submodule && !sections.includes(submodule)) sections.push(submodule)

  function setStep(key, change) {
    setSteps(current => current.map(step => step.key === key ? { ...step, ...change } : step))
  }

  return <section className="panel completion-editor" aria-labelledby="completion-editor-title">
    <h2 id="completion-editor-title" tabIndex={-1}>{item ? 'Edit work item' : 'New work item'}</h2>
    <OperationForm close={close} submit="Save work item" onSave={fields => onSave({
      ...fields, ...(item ? { id: item.id, revision: item.revision } : {}),
      checklist: steps.map(({ text, done }) => ({ text, done })),
    })}>
      <Field label="Module" name="module" choices={[...new Set([...moduleChoices, module])]} value={module}
        onChange={event => { setModule(event.target.value); setSubmodule('') }} />
      <Field label="Submodule" name="submodule" required={false} choices={noFilter('Whole module', sections)}
        value={submodule} onChange={event => setSubmodule(event.target.value)} />
      <Field label="Title" name="title" maxLength={160} defaultValue={current.title || ''} />
      <Field label="Type" name="kind" choices={Object.entries(kinds)} defaultValue={current.kind || initialKind || 'gap'} />
      <Field label="Status" name="status" choices={Object.entries(statuses)} defaultValue={current.status || (initialKind === 'idea' ? 'proposed' : 'planned')} />
      <Field label="Priority" name="priority" choices={Object.entries(priorities)} defaultValue={current.priority || 'medium'} />
      <Field label="Owner" name="owner" maxLength={120} defaultValue={current.owner || ''} required={false} />
      <Field label="Milestone" name="milestone" maxLength={100} defaultValue={current.milestone || ''} required={false} />
      <Field label="Target date" name="target_date" type="date" defaultValue={current.target_date || ''} required={false} />
      <Field label="Verified environment" name="environment" choices={noFilter('Unverified', Object.entries(environments))}
        defaultValue={current.environment || ''} required={false} />
      <label className="form-field completion-wide"><span>Requirement and expected behavior <i>*</i></span>
        <textarea name="description" maxLength={4000} rows={3} defaultValue={current.description || ''} required />
      </label>
      <label className="form-field completion-wide"><span>Blocker or dependency</span>
        <textarea name="dependency" maxLength={500} rows={2} defaultValue={current.dependency || ''} />
      </label>
      <fieldset className="completion-acceptance completion-wide">
        <legend>Acceptance checklist</legend>
        {steps.map((step, index) => <div className="completion-step" key={step.key}>
          <input type="checkbox" checked={step.done} aria-label={'Mark acceptance step ' + (index + 1) + ' complete'}
            onChange={event => setStep(step.key, { done: event.target.checked })} />
          <input type="text" value={step.text} required maxLength={300} aria-label={'Acceptance step ' + (index + 1)}
            onChange={event => setStep(step.key, { text: event.target.value })} />
          <button className="button button-outline" type="button" onClick={() => setSteps(steps.filter(row => row.key !== step.key))}
            aria-label={'Remove acceptance step ' + (index + 1)}>Remove</button>
        </div>)}
        <button className="button button-outline" type="button" disabled={steps.length >= 30} onClick={() => {
          setSteps([...steps, { key: nextKey, text: '', done: false }])
          setNextKey(nextKey + 1)
        }}><Plus size={15} /> Add check</button>
      </fieldset>
      <label className="form-field completion-wide"><span>Verification result or evidence link</span>
        <textarea name="verification" maxLength={2000} rows={2} defaultValue={current.verification || ''} />
        <small>To mark verified, complete the checklist and record where and how you verified the work.</small>
      </label>
    </OperationForm>
  </section>
}

function ModuleChecklist({ counts, connected, canOpen, pageUrl, selectModule }) {
  return <div className="table-wrap completion-table">
    <table>
      <thead><tr><th scope="col">Module</th><th scope="col">Submodules</th><th scope="col">Remaining</th>
        <th scope="col">Blocked</th><th scope="col">Verified</th><th scope="col">Ideas</th><th scope="col">Awaiting triage</th>
        <th scope="col">Delivery progress</th><th scope="col">Work items</th></tr></thead>
      <tbody>{moduleDirectory.map(item => {
        const count = counts.get(item.name)
        const committed = (count?.verified || 0) + (count?.remaining || 0)
        const verified = count?.verified || 0
        return <tr key={item.name}>
          <th scope="row">{canOpen(item.name) ? <a href={pageUrl(item.name)}>{item.name}</a> : item.name}</th>
          <td>{item.sections.length}</td>
          <td>{connected ? count?.remaining || 0 : '—'}</td><td>{connected ? count?.blocked || 0 : '—'}</td>
          <td>{connected ? verified : '—'}</td><td>{connected ? count?.ideas || 0 : '—'}</td><td>{connected ? count?.proposed || 0 : '—'}</td>
          <td>{committed ? <div className="completion-progress">
            <progress value={verified} max={committed} aria-label={item.name + ' verified work'} />
            <span>{verified}/{committed}</span>
          </div> : connected ? 'No committed work' : '—'}</td>
          <td>{connected && <button type="button" className="button button-outline" onClick={() => selectModule(item.name)}>View work</button>}</td>
        </tr>
      })}</tbody>
    </table>
  </div>
}

function WorkTable({ data, edit, setPage }) {
  return <>
    <div className="table-wrap completion-table">
      <table>
        <thead><tr><th scope="col">Work item</th><th scope="col">Type</th><th scope="col">Status</th><th scope="col">Priority</th>
          <th scope="col">Owner and milestone</th><th scope="col">Checklist</th><th scope="col">Verified in</th><th scope="col">Action</th></tr></thead>
        <tbody>{data.items.map(item => {
          const complete = item.checklist.filter(step => step.done).length
          return <tr key={item.id}>
            <th scope="row"><button type="button" className="panel-link" onClick={() => edit(item)}>{item.title}</button>
              <small>{[item.module, item.submodule].filter(Boolean).join(' · ')}</small>
              {item.status === 'blocked' && <small className="completion-blocker">{item.dependency}</small>}
            </th>
            <td>{kinds[item.kind]}</td><td><StatusPill status={item.status} /></td><td>{priorities[item.priority]}</td>
            <td>{item.owner || 'Unassigned'}{item.milestone && <small>{item.milestone}</small>}
              {item.target_date && <small>Due {item.target_date}</small>}</td>
            <td>{item.checklist.length ? <div className="completion-progress">
              <progress value={complete} max={item.checklist.length} aria-label={item.title + ' acceptance checks'} />
              <span>{complete}/{item.checklist.length}</span>
            </div> : '—'}</td>
            <td>{environments[item.environment] || '—'}</td>
            <td><button type="button" className="button button-outline" onClick={() => edit(item)} aria-label={'Edit ' + item.title}>Edit</button></td>
          </tr>
        })}</tbody>
      </table>
    </div>
    {!data.total && <p className="completion-empty">No work items match these filters.</p>}
    {data.total > 0 && <div className="completion-pagination">
      <span>{data.total} results · Page {data.page} of {data.pages}</span>
      <button type="button" className="icon-button" aria-label="Previous page" disabled={data.page <= 1}
        onClick={() => setPage(data.page - 1)}><ChevronLeft size={18} /></button>
      <button type="button" className="icon-button" aria-label="Next page" disabled={data.page >= data.pages}
        onClick={() => setPage(data.page + 1)}><ChevronRight size={18} /></button>
    </div>}
  </>
}

export default function CompletionTracker({ connected, canOpen, pageUrl }) {
  const [view, setView] = useState('modules')
  const [filters, setFilters] = useState(emptyFilters)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [version, setVersion] = useState(0)
  const [editing, setEditing] = useState(null)
  const [state, setState] = useState({ data: emptyData })
  const query = filtersQuery(filters)
  const requestKey = query + '|' + page + '|' + version
  const pending = connected && state.key !== requestKey
  const { data, error } = state

  useEffect(() => {
    if (!connected) return
    const controller = new AbortController()
    workspaceRequest('completions?' + [query, 'page=' + page].filter(Boolean).join('&'), undefined, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setState({ key: requestKey, data }) })
      .catch(error => { if (!controller.signal.aborted) setState(current => ({ ...current, key: requestKey, error: error.message })) })
    return () => controller.abort()
  }, [connected, page, query, requestKey])

  function changeFilters(change) {
    setPage(1)
    setFilters(current => ({ ...current, ...change }))
  }

  function selectModule(module) {
    setSearch('')
    setFilters({ ...emptyFilters, module })
    setPage(1)
    setView('items')
  }

  const counts = new Map(data.modules.map(item => [item.module, item]))
  const total = data.modules.reduce((sum, row) => ({
    remaining: sum.remaining + row.remaining,
    blocked: sum.blocked + row.blocked,
    verified: sum.verified + row.verified,
    ideas: sum.ideas + row.ideas,
  }), { remaining: 0, blocked: 0, verified: 0, ideas: 0 })
  const ideasView = view === 'items' && filters.kind === 'idea'
  const displayView = ideasView ? 'ideas' : view

  function showView(next) {
    setView(next === 'ideas' ? 'items' : next)
    if (next === 'ideas') changeFilters({ kind: 'idea' })
    if (next === 'items' && ideasView) changeFilters({ kind: '' })
  }

  return <div className="campus-stack completion-tracker">
    {!connected && <p className="panel" role="status">Connect to the Django workspace to view or update shared work items.</p>}
    <section className="completion-metrics" aria-label="Work summary">
      {[
        ['Remaining', total.remaining, 'Planned, in progress, blocked or ready to verify'],
        ['Blocked', total.blocked, 'A subset of remaining work'],
        ['Verified', total.verified, 'Acceptance checks recorded'],
        ['Proposed ideas', total.ideas, 'Awaiting a decision'],
      ].map(([label, count, note]) => <article className="panel" key={label}>
        <span>{label}</span><strong>{connected && state.key && !error ? count : '—'}</strong><small>{note}</small>
      </article>)}
    </section>

    <section className="panel">
      <div className="completion-toolbar">
        <div className="campus-actions" role="group" aria-label="Completion view">
          {(connected ? [['modules', 'Module checklist'], ['items', 'Work items'], ['ideas', 'Ideas backlog']]
            : [['modules', 'Module checklist']]).map(([key, label]) =>
            <button type="button" key={key} className={'button button-' + (displayView === key ? 'primary' : 'outline')}
              aria-pressed={displayView === key} onClick={() => showView(key)}>{label}</button>)}
        </div>
        {connected && <div className="campus-actions">
          <a className="button button-outline" href={'/api/workspace/completions/export' + (view === 'items' && query ? '?' + query : '')}>
            <Download size={15} /> Export CSV
          </a>
          <button className="button button-primary" type="button" onClick={() => setEditing({})}><Plus size={16} /> Add work item</button>
        </div>}
      </div>

      {view === 'items' && <div className="completion-filters">
        <form onSubmit={event => { event.preventDefault(); changeFilters({ q: search.trim() }) }}>
          <label className="form-field"><span>Search work items</span>
            <input type="search" value={search} onChange={event => setSearch(event.target.value)} maxLength={160} />
          </label>
          <button type="submit" className="button button-outline" aria-label="Search"><Search size={16} /></button>
        </form>
        {[
          ['module', 'Module', moduleChoices], ['kind', 'Type', Object.entries(kinds)], ['status', 'Status', Object.entries(statuses)],
          ['priority', 'Priority', Object.entries(priorities)], ['environment', 'Verified in', Object.entries(environments)],
        ].map(([name, label, choices]) => <Field key={name} name={name} label={label} choices={noFilter('All', choices)}
          required={false} value={filters[name]} onChange={event => changeFilters({ [name]: event.target.value })} />)}
        <button className="button button-outline" type="button" onClick={() => { setSearch(''); setFilters(emptyFilters); setPage(1) }}>Clear filters</button>
      </div>}
      {pending && <WadiaSectionLoader message="Loading completion data" />}
      {!pending && error && <div role="alert" className="completion-empty">
        <p>{error}</p><button className="button button-outline" type="button" onClick={() => setVersion(current => current + 1)}>Retry</button>
      </div>}
      {!pending && !error && view === 'modules' && <ModuleChecklist counts={counts} connected={connected}
        canOpen={canOpen} pageUrl={pageUrl} selectModule={selectModule} />}
      {!pending && !error && view === 'items' && connected && <WorkTable data={data} edit={setEditing} setPage={setPage} />}
    </section>
    {editing && connected && <CompletionEditor key={editing.id || 'new'} item={editing.id ? editing : null}
      initialModule={filters.module} initialKind={filters.kind} close={() => setEditing(null)}
      onSave={async item => {
        await workspaceRequest('completions', item)
        setEditing(null)
        setVersion(current => current + 1)
        if (view === 'modules') selectModule(item.module)
      }} />}
  </div>
}
