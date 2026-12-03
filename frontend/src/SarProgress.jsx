import { useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { sectionLabel, summarizeSarProgress } from './sarPackage'

const percent = (count, total) => total ? Math.floor(count * 1000 / total) / 10 : 0

function ProgressBar({ summary }) {
  const uploaded = percent(summary.uploaded, summary.required)
  const complete = percent(summary.complete, summary.required)
  return <div className="sar-progress-track" role="img" aria-label={`${uploaded}% uploaded or submitted, ${complete}% verified`}>
    <span className="sar-progress-uploaded" style={{ width: uploaded + '%' }} />
    <span className="sar-progress-complete" style={{ width: complete + '%' }} />
  </div>
}

export function SarProgressDashboard({ progress, onOpenSection }) {
  const { summary, sections } = progress
  return <section className="panel sar-progress" aria-labelledby="sar-progress-title">
    <div className="panel-header"><div>
      <h2 id="sar-progress-title">Accreditation progress</h2>
      <p>Each SAR requirement counts once. Uploaded includes attached, linked, or submitted evidence. Complete means at least one evidence record has been verified.</p>
    </div></div>
    <div className="sar-progress-metrics">
      <div><span>Uploaded or submitted</span><strong>{percent(summary.uploaded, summary.required)}%</strong><small>{summary.uploaded} of {summary.required} requirements · {summary.uploads} evidence records</small></div>
      <div><span>Overall completion</span><strong>{percent(summary.complete, summary.required)}%</strong><small>{summary.complete} of {summary.required} requirements verified</small></div>
      <div><span>Needs evidence</span><strong>{summary.awaitingEvidence}</strong><small>{summary.missing} with no records · {summary.draftOnly} draft only</small></div>
      <div><span>Remaining to complete</span><strong>{summary.remaining}</strong><small>{summary.uploaded - summary.complete} uploaded and still incomplete</small></div>
    </div>
    <div className="sar-progress-overall"><ProgressBar summary={summary}/></div>
    <h3>Progress by criterion and SAR section</h3>
    <div className="table-wrap sar-progress-table">
      <table>
        <thead><tr><th scope="col">Section</th><th scope="col">Uploaded</th><th scope="col">Complete</th><th scope="col">Left</th><th scope="col">Coverage</th></tr></thead>
        <tbody>{sections.map(({ section, requirements, summary: item }) => {
          const title = (requirements.find(requirement => requirement.entry.code === section) || requirements[0]).entry.title
          return <tr key={section}>
            <th scope="row"><button type="button" className="panel-link" onClick={() => onOpenSection(section)}>
              {sectionLabel(section)} <ChevronRight size={15}/>
            </button><small>{title}</small></th>
            <td>{item.uploaded}/{item.required} <small>{percent(item.uploaded, item.required)}%</small></td>
            <td>{item.complete}/{item.required} <small>{percent(item.complete, item.required)}%</small></td>
            <td>{item.remaining}</td>
            <td><ProgressBar summary={item}/></td>
          </tr>
        })}</tbody>
      </table>
    </div>
  </section>
}

const filters = [
  ['all', 'All requirements', () => true],
  ['needs-evidence', 'Needs evidence', item => item.uploads.length === 0],
  ['remaining', 'Incomplete', item => !item.complete],
  ['uploaded', 'Uploaded', item => item.uploads.length > 0],
  ['complete', 'Complete', item => item.complete],
]
const pageSize = 10

export function SarRequirementChecklist({ requirements, onOpen, onAdd }) {
  const [filter, setFilter] = useState('all')
  const [page, setPage] = useState(0)
  const summary = summarizeSarProgress(requirements)
  const visible = requirements.filter(filters.find(([key]) => key === filter)[2])
  const lastPage = Math.max(0, Math.ceil(visible.length / pageSize) - 1)
  const current = Math.min(page, lastPage)
  return <section className="panel sar-progress sar-requirements" aria-labelledby="sar-checklist-title">
    <div className="panel-header"><div>
      <h2 id="sar-checklist-title">Evidence checklist</h2>
      <p>{summary.required} required · {summary.uploaded} uploaded · {summary.complete} verified · {summary.remaining} left to complete</p>
    </div></div>
    <ProgressBar summary={summary}/>
    {requirements.length > 1 && <div className="campus-actions sar-checklist-filters" aria-label="Requirement status">
      {filters.map(([key, label]) => <button type="button" key={key} aria-pressed={filter === key}
        className={'button button-' + (filter === key ? 'primary' : 'outline')}
        onClick={() => { setFilter(key); setPage(0) }}>{label}</button>)}
    </div>}
    <ul className="sar-checklist">
      {visible.slice(current * pageSize, (current + 1) * pageSize).map(item => <li key={item.key}>
        <details open={requirements.length === 1 || undefined}>
          <summary><span><strong>{item.entry.code}</strong> {item.entry.title}</span>
            <span className="sar-requirement-state" data-complete={item.complete}>{item.state}</span></summary>
          <div className="sar-requirement-details">
            <p>{item.entry.description}</p>
            <p>{item.records.length} recorded · {item.uploads.length} uploaded · {item.records.filter(record => record.status === 'Verified').length} verified</p>
            {item.records.length ? <ul className="sar-existing-evidence">{item.records.map(record => <li key={record.id}>
              {/^(https?):\/\//i.test(record.link || '') ? <a href={record.link} target="_blank" rel="noreferrer">{record.title}</a> : <span>{record.title}</span>}
              <small>{record.status} · {record.year} · {record.department}</small>
            </li>)}</ul> : <p>No evidence has been recorded in this scope.</p>}
            <div className="campus-actions">
              {requirements.length > 1 && <button type="button" className="button button-outline" onClick={() => onOpen(item.key)}>Open requirement</button>}
              <button type="button" className="button button-outline" onClick={() => onAdd(item.key)}>Add evidence</button>
            </div>
          </div>
        </details>
      </li>)}
    </ul>
    {!visible.length && <p>No requirements match this filter.</p>}
    {lastPage > 0 && <div className="table-pagination">
      <span>Showing {current * pageSize + 1}–{Math.min((current + 1) * pageSize, visible.length)} of {visible.length}</span>
      <div>
        <button type="button" className="button button-outline" disabled={!current} onClick={() => setPage(current - 1)}>Previous</button>
        <button type="button" className="button button-outline" disabled={current === lastPage} onClick={() => setPage(current + 1)}>Next</button>
      </div>
    </div>}
  </section>
}
