import { useState } from 'react'
import { Download } from 'lucide-react'
import { exportReport } from './academicExports'
import { criteriaTitles, moduleDirectory } from './moduleDirectory'
import './module-overview.css'

const moduleCount = moduleDirectory.length
const submoduleCount = moduleDirectory.reduce((sum, item) => sum + item.sections.length, 0)
const criterionText = numbers => numbers.map(number => 'Criterion ' + number + ' · ' + criteriaTitles.get(number))
const moduleFor = (item, entry) => entry?.page || (['Database Schema', 'Module completions'].includes(entry?.target) ? entry.target
  : item.name === 'Faculty & HR' && entry?.connected?.includes('Academic modules') ? 'Academic modules' : item.name)

function targetUrl(pageUrl, item, entry) {
  const page = moduleFor(item, entry)
  const base = pageUrl(page)
  if (!entry?.target || ['Database Schema', 'Module completions'].includes(page)) return base
  if (entry.target.startsWith('#')) return base + entry.target
  if (page === 'Settings') return base + '#' + entry.target
  return base + '?section=' + encodeURIComponent(entry.target)
}

function TitleLink({ page, href, canOpen, children }) {
  return canOpen(page) ? <a className="panel-link" href={href}>{children}</a> : <span>{children}</span>
}

function ModuleFacts({ item, pageUrl, canOpen, inherited }) {
  const connected = item.connected || inherited?.connected || []
  const nba = item.nba || inherited?.nba || []
  return <ul className="module-overview-facts">
    <li><strong>What it does</strong> {item.description}</li>
    <li><strong>Connected to</strong> {connected.map((page, index) =>
      <span key={page}>{index > 0 && ', '}<TitleLink page={page} canOpen={canOpen} href={pageUrl(page)}>{page}</TitleLink></span>)}</li>
    <li><strong>NBA evidence supported</strong> {nba.length ? criterionText(nba).join(', ') : 'ERP administration'}</li>
  </ul>
}

export default function ModuleOverview({ pageUrl, canOpen, canOpenRegister }) {
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const term = query.trim().toLowerCase()
  const rows = moduleDirectory.filter(item =>
    [item.name, item.description, ...item.sections.flatMap(entry => [entry.name, entry.description])]
      .some(value => value.toLowerCase().includes(term)))

  async function download() {
    setError('')
    try {
      const columns = ['Module', 'Submodule', 'What it does', 'Connected to', 'NBA evidence supported', 'ERP link', 'Module count', 'Submodule count']
      const records = moduleDirectory.flatMap(item => [null, ...item.sections].map(entry => [
        item.name, entry?.name || '', entry?.description || item.description, (entry?.connected || item.connected).join(', '),
        criterionText(entry?.nba || item.nba).join(', '), new URL(targetUrl(pageUrl, item, entry), window.location.origin).href,
        entry ? '' : 1, entry ? '' : item.sections.length,
      ]))
      records.unshift(['ERP inventory total', '', '', '', '', '', moduleCount, submoduleCount])
      await exportReport('CSV', 'ERP module overview', columns, records, [])
    } catch (error) {
      setError(error.message || 'Could not export the module overview.')
    }
  }

  return <details className="panel module-overview" id="module-overview" aria-labelledby="module-overview-title">
    <summary className="module-overview-toggle">
      <strong id="module-overview-title">ERP Module Overview</strong>
      <small>{moduleCount} modules · {submoduleCount} submodules</small>
    </summary>
    <header className="module-overview-header">
      <p>Student Information System (SIS), Faculty Information System and connected campus tools.</p>
      <button type="button" className="button button-outline" onClick={download}><Download size={16}/> Export module overview</button>
    </header>
    {error && <p role="alert">{error}</p>}
    <label className="form-field module-overview-search">
      <span>Find a module or submodule</span>
      <input type="search" value={query} onChange={event => setQuery(event.target.value)} />
    </label>
    {!rows.length && <p>No modules match this search.</p>}
    <div className="module-overview-list">
      {rows.map(item => <details key={item.name} className="module-overview-item">
        <summary><strong>{item.name}</strong><small>{item.sections.length} submodules</small></summary>
        <div className="module-overview-content">
          <TitleLink page={item.name} href={pageUrl(item.name)} canOpen={canOpen}>Open {item.name}</TitleLink>
          <ModuleFacts item={item} pageUrl={pageUrl} canOpen={canOpen}/>
          {item.sections.length > 0 && <ul className="module-overview-submodules">
            {item.sections.map(entry => {
              const page = moduleFor(item, entry)
              const access = target => canOpen(target) && (page !== 'Academic modules' || canOpenRegister(entry.target))
              return <li key={entry.name}>
                <details>
                  <summary>{entry.name}{entry.group && <small>{entry.group}</small>}</summary>
                  <div className="module-overview-content">
                    <TitleLink page={page} href={targetUrl(pageUrl, item, entry)} canOpen={access}>
                      Open {entry.target || entry.page ? entry.name : item.name}
                    </TitleLink>
                    <ModuleFacts item={entry} inherited={item} pageUrl={pageUrl} canOpen={canOpen}/>
                  </div>
                </details>
              </li>
            })}
          </ul>}
        </div>
      </details>)}
    </div>
  </details>
}
