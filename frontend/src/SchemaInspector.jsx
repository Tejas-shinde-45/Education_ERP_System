import { Component, useEffect, useMemo, useRef, useState } from 'react'
import { WadiaSectionLoader } from './WadiaLoaders'
import { domains, edgePath, exportGraph, graphLayout, saveDownload, toMermaid } from './schemaDiagram'
import './schema-inspector.css'

export const schemaPath = '/admin/settings/database-schema'
const number = new Intl.NumberFormat('en-IN')
const shorten = (text, limit) => text.length > limit ? text.slice(0, limit - 1) + '…' : text
const flags = column => [
  column.isPrimaryKey && 'PK', column.isForeignKey && 'FK', column.isUnique && 'UQ', column.hasIndex && 'IDX',
].filter(Boolean).join(' ')

class InspectorBoundary extends Component {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    if (this.state.failed) return <section className="panel" role="alert">
      <p>The schema diagram could not be displayed.</p>
      <button className="button button-outline" onClick={() => window.location.reload()}>Retry</button>
    </section>
    return this.props.children
  }
}

export default function SchemaInspector() {
  return <InspectorBoundary><SchemaLoader /></InspectorBoundary>
}

function SchemaLoader() {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort('timeout'), 10000)
    async function load() {
      try {
        const response = await fetch('/api/admin/system/schema', {
          cache: 'no-store', credentials: 'same-origin', signal: controller.signal,
          headers: { Accept: 'application/json' },
        })
        if (response.status === 403) throw new Error('Access is restricted to system administrators.')
        if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) {
          throw new Error('The database schema is unavailable. Check the backend connection.')
        }
        const schema = await response.json()
        setResult({ schema })
      } catch (failure) {
        if (!controller.signal.aborted || controller.signal.reason === 'timeout') {
          setResult({ error: controller.signal.reason === 'timeout' ? 'The schema request timed out.' : failure.message })
        }
      } finally { clearTimeout(timeout) }
    }
    load()
    return () => { controller.abort(); clearTimeout(timeout) }
  }, [attempt])
  if (!result) return <WadiaSectionLoader height="28rem" message="Reading database metadata" />
  const reload = () => { setResult(null); setAttempt(value => value + 1) }
  if (result.error) return <section className="panel" role="alert">
    <p>{result.error}</p><button className="button button-outline" onClick={reload}>Retry</button>
  </section>
  if (!result.schema.tables.length) return <section className="panel">
    <p>No tables are visible in the database search path.</p>
    <button className="button button-outline" onClick={reload}>Refresh schema</button>
  </section>
  return <Inspector schema={result.schema} reload={reload} />
}

function Inspector({ schema, reload }) {
  const [query, setQuery] = useState('')
  const [selectedDomains, setSelectedDomains] = useState([])
  const [detailed, setDetailed] = useState(false)
  const [selected, setSelected] = useState('')
  const [hovered, setHovered] = useState('')
  const [miniMap, setMiniMap] = useState(true)
  const [diagnostics, setDiagnostics] = useState(false)
  const [viewport, setViewport] = useState(null)
  const [feedback, setFeedback] = useState('')
  const [pendingFocus, setPendingFocus] = useState('')
  const graph = useRef(null)
  const drag = useRef(null)
  const details = useRef(null)

  const term = query.trim().toLowerCase()
  const visible = useMemo(() => schema.tables.filter(table =>
    (!selectedDomains.length || selectedDomains.includes(table.domain)) &&
    (!term || table.name.toLowerCase().includes(term) || table.columns.some(column => column.name.toLowerCase().includes(term))),
  ), [schema.tables, selectedDomains, term])
  const visibleNames = useMemo(() => new Set(visible.map(table => table.name)), [visible])
  const edges = useMemo(() => schema.relationships.filter(edge =>
    !edge.throughTable && visibleNames.has(edge.sourceTable) && visibleNames.has(edge.targetTable)), [schema.relationships, visibleNames])
  const layout = useMemo(() => graphLayout(visible, edges, detailed), [visible, edges, detailed])
  const all = { x: 0, y: 0, width: layout.width, height: layout.height }
  const view = viewport || all
  const active = hovered || selected
  const related = new Set([active])
  for (const edge of edges) {
    if (edge.sourceTable === active) related.add(edge.targetTable)
    if (edge.targetTable === active) related.add(edge.sourceTable)
  }
  const inspected = schema.tables.find(table => table.name === selected)
  const fit = () => setViewport(null)
  useEffect(() => {
    const node = layout.nodes.get(pendingFocus)
    if (!node) return
    setViewport(centerOn(node, layout))
    setPendingFocus('')
  }, [layout, pendingFocus])

  function zoom(multiplier) {
    const scale = Math.max(0.12, Math.min(3, view.width * multiplier / all.width))
    const width = all.width * scale
    const height = all.height * scale
    setViewport({ x: view.x + (view.width - width) / 2, y: view.y + (view.height - height) / 2, width, height })
  }

  function focusTable(name) {
    if (!visibleNames.has(name)) {
      setQuery('')
      setSelectedDomains([])
      setPendingFocus(name)
    } else {
      setViewport(centerOn(layout.nodes.get(name), view))
    }
    setHovered('')
    setSelected(name)
    requestAnimationFrame(() => details.current?.focus())
  }

  function pointerDown(event) {
    if (event.button !== 0) return
    const matrix = graph.current.getScreenCTM()
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, view: { ...view }, scale: matrix.a }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function pointerMove(event) {
    const origin = drag.current
    if (!origin || origin.id !== event.pointerId) return
    setViewport({ ...origin.view,
      x: origin.view.x - (event.clientX - origin.x) / origin.scale,
      y: origin.view.y - (event.clientY - origin.y) / origin.scale,
    })
  }

  function toggleDomain(domain) {
    fit()
    setSelectedDomains(current => current.includes(domain) ? current.filter(item => item !== domain) : [...current, domain])
  }

  async function downloadDiagram(format) {
    setFeedback('')
    try { await exportGraph(graph.current, layout, format) }
    catch (error) { setFeedback(error.message || 'Diagram export failed.') }
  }

  return <section className="panel schema-inspector" aria-labelledby="schema-title">
    <header className="schema-toolbar">
      <div>
        <h2 id="schema-title">Database Schema &amp; ER Diagram</h2>
        <p>{number.format(schema.tables.length)} tables · {number.format(schema.relationships.filter(edge => !edge.throughTable).length)} foreign key constraints · PostgreSQL metadata</p>
      </div>
      <button type="button" className="button button-outline schema-health" aria-expanded={diagnostics}
        onClick={() => setDiagnostics(value => !value)}>
        Schema health {schema.healthReport.score}/100 · {schema.healthReport.warnings.length} warnings
      </button>
    </header>

    {diagnostics && <aside className="schema-diagnostics" aria-label="Architecture diagnostics">
      <h3>Architecture diagnostics</h3>
      <p>Each warning deducts 3 points. Row counts are PostgreSQL estimates.</p>
      {!schema.healthReport.warnings.length && <p>No warnings found.</p>}
      <ul>{schema.healthReport.warnings.map(warning => <li key={JSON.stringify(warning)}>
        <button className="panel-link" onClick={() => focusTable(warning.table)}>{warning.table}</button>
        <strong>{warning.type}</strong><span>{warning.message}</span>
      </li>)}</ul>
    </aside>}

    <div className="schema-toolbar schema-filters">
      <label className="form-field">Find a table or column
        <input type="search" value={query} placeholder="Search names"
          onChange={event => { setQuery(event.target.value); fit() }} />
      </label>
      <label className="form-field">View mode
        <select value={detailed ? 'detailed' : 'compact'} onChange={event => { setDetailed(event.target.value === 'detailed'); fit() }}>
          <option value="compact">Compact Mode</option><option value="detailed">Detailed Mode</option>
        </select>
      </label>
      <button className="button button-outline" onClick={reload}>Refresh schema</button>
    </div>

    <div className="schema-domain-filters" aria-label="Filter by domain">
      <button aria-pressed={!selectedDomains.length} onClick={() => { setSelectedDomains([]); fit() }}>All</button>
      {Object.entries(domains).map(([domain, [background, foreground]]) =>
        <button key={domain} aria-pressed={selectedDomains.includes(domain)}
          style={{ '--domain-background': background, '--domain-text': foreground }}
          onClick={() => toggleDomain(domain)}>{domain}</button>)}
    </div>

    <div className="schema-toolbar" aria-label="Diagram controls">
      <button className="button button-outline" onClick={() => { setSelected(''); setHovered(''); fit() }}>Auto-arrange layout</button>
      <button className="button button-outline" onClick={fit}>Zoom to fit</button>
      <button className="button button-outline" aria-label="Zoom in" onClick={() => zoom(0.77)}>+</button>
      <button className="button button-outline" aria-label="Zoom out" onClick={() => zoom(1.3)}>−</button>
      <button className="button button-outline" aria-pressed={miniMap} onClick={() => setMiniMap(value => !value)}>Mini-map</button>
      <span role="status">{visible.length} visible</span>
    </div>

    <div className="schema-canvas">
      {!visible.length ? <p>No tables match these filters.</p> : <>
        <svg ref={graph} className="schema-graph" viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`}
          role="group" aria-label="Database entity relationship diagram" fontFamily="system-ui, sans-serif"
          onPointerMove={pointerMove} onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}>
          <defs><marker id="schema-edge-arrow" markerWidth="10" markerHeight="10" refX="8" refY="4" orient="auto">
            <path d="M0,0 L8,4 L0,8 z" fill="#45668a" />
          </marker></defs>
          <rect width={layout.width} height={layout.height} fill="#f3f7fc" onPointerDown={pointerDown} />
          {edges.flatMap(edge => edge.sourceColumns.map((column, index) => {
            const geometry = edgePath({ ...edge, sourceColumn: column, targetColumn: edge.targetColumns[index] }, layout.nodes)
            const focused = !active || edge.sourceTable === active || edge.targetTable === active
            const label = `${edge.cardinality} · ${edge.onDelete}`
            return <g key={`${edge.id}:${column}`} opacity={focused ? 1 : 0.2} pointerEvents="none">
              <title>{edge.sourceTable}.{column} → {edge.targetTable}.{edge.targetColumns[index]} · ON DELETE {edge.onDelete} · ON UPDATE {edge.onUpdate}</title>
              <path d={geometry.path} fill="none" stroke="#45668a" strokeWidth={active && focused ? 2.8 : 1.5} markerEnd="url(#schema-edge-arrow)" />
              {index === 0 && <text x={geometry.x} y={geometry.y - 5} fill="#28486c" stroke="#f3f7fc" strokeWidth="4"
                paintOrder="stroke" fontSize="11" textAnchor="middle">{label}</text>}
            </g>
          }))}
          {[...layout.nodes.values()].map(node => {
            const [background, foreground] = domains[node.domain] || domains.Uncategorized
            return <g key={node.name} role="button" tabIndex={0} className="schema-node"
              aria-label={`Inspect ${node.name}`} aria-pressed={selected === node.name}
              transform={`translate(${node.x} ${node.y})`} opacity={!active || related.has(node.name) ? 1 : 0.2}
              onPointerEnter={() => setHovered(node.name)} onPointerLeave={() => setHovered('')}
              onClick={() => focusTable(node.name)} onKeyDown={event => {
                if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); focusTable(node.name) }
              }}>
              <rect width={node.width} height={node.height} rx="9" fill="#fff"
                stroke={active === node.name ? '#1c5995' : '#acc0d6'} strokeWidth={active === node.name ? '3' : '1.5'} />
              <title>{node.name} · {node.domain} · estimated {node.rowCount} rows</title>
              <text x="12" y="24" fill="#132d4b" fontSize="14" fontWeight="700" fontFamily="monospace">{shorten(node.name, 35)}</text>
              <rect x="12" y="34" width="164" height="19" rx="9" fill={background} />
              <text x="21" y="47" fill={foreground} fontSize="11" fontWeight="600">{node.domain}</text>
              <text x={node.width - 12} y="47" fill="#36506b" textAnchor="end" fontSize="11">~{number.format(node.rowCount)} rows</text>
              <path d={`M 0 58 H ${node.width}`} stroke="#dbe5ef" />
              {node.rows.map((column, index) => <g key={column.name} transform={`translate(0 ${62 + index * 24})`}>
                <title>{column.name} · {column.type} · {column.isNullable ? 'NULL' : 'NOT NULL'} · {flags(column)}</title>
                <rect x="1" width={node.width - 2} height="24" fill={term && column.name.toLowerCase().includes(term) ? '#fff3c4' : index % 2 ? '#f4f7fb' : '#fff'} />
                {(column.isForeignKey || column.isPrimaryKey || edges.some(edge => edge.targetTable === node.name && edge.targetColumns.includes(column.name))) && <>
                  <circle cx="2" cy="12" r="3" fill={foreground} /><circle cx={node.width - 2} cy="12" r="3" fill={foreground} />
                </>}
                <text x="10" y="16" fill={foreground} fontSize="10" fontWeight="700">{flags(column)}</text>
                <text x="79" y="16" fill="#132d4b" fontSize="12" fontFamily="monospace">{shorten(column.name, detailed ? 16 : 32)}</text>
                {detailed && <><text x="201" y="16" fill="#355472" fontSize="10">{shorten(column.type, 15)}</text>
                  <text x="320" y="16" fill="#355472" fontSize="9" textAnchor="end">{column.isNullable ? 'NULL' : 'NOT NULL'}</text></>}
              </g>)}
              {!node.rows.length && <text x="12" y="79" fill="#36506b" fontSize="12">No key columns</text>}
            </g>
          })}
        </svg>
        {miniMap && <svg viewBox={`0 0 ${layout.width} ${layout.height}`} className="schema-minimap"
          aria-label="Mini-map" role="img" onClick={event => {
            const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(event.currentTarget.getScreenCTM().inverse())
            setViewport({ ...view, x: point.x - view.width / 2, y: point.y - view.height / 2 })
          }}>
          {[...layout.nodes.values()].map(node => <rect key={node.name} x={node.x} y={node.y} width={node.width} height={node.height}
            fill={node.name === selected ? '#154783' : '#829bb9'} />)}
          <rect x={view.x} y={view.y} width={view.width} height={view.height} fill="#4083cc18" stroke="#23588d" vectorEffect="non-scaling-stroke" />
        </svg>}
      </>}
      {inspected && <TableDrawer key={inspected.name} table={inspected} schema={schema} drawer={details}
        close={() => { setSelected(''); setHovered('') }} focusTable={focusTable} />}
    </div>

    <div className="schema-toolbar" aria-label="Export schema">
      <button className="button button-outline" onClick={() => saveDownload('erp-schema.mmd', toMermaid(schema), 'text/plain')}>Export Mermaid</button>
      <button className="button button-outline" onClick={() => saveDownload('erp-schema.json', JSON.stringify(schema, null, 2), 'application/json')}>Export Schema JSON</button>
      <button className="button button-outline" disabled={!visible.length} onClick={() => downloadDiagram('svg')}>Export SVG</button>
      <button className="button button-outline" disabled={!visible.length} onClick={() => downloadDiagram('png')}>Export PNG</button>
      {feedback && <span role="alert">{feedback}</span>}
    </div>
  </section>
}

function TableDrawer({ table, schema, drawer, close, focusTable }) {
  const [tab, setTab] = useState('Columns & Constraints')
  const [copied, setCopied] = useState('')
  const outbound = schema.relationships.filter(item => !item.throughTable && item.sourceTable === table.name)
  const inbound = schema.relationships.filter(item => !item.throughTable && item.targetTable === table.name)
  const manyToMany = schema.relationships.filter(item => item.throughTable &&
    (item.sourceTable === table.name || item.targetTable === table.name))
  return <aside className="schema-drawer" aria-label="Table inspector" tabIndex={-1} ref={drawer}
    onKeyDown={event => { if (event.key === 'Escape') close() }}>
    <header className="schema-toolbar"><div><h3><code>{table.name}</code></h3><p>{table.domain} · ~{number.format(table.rowCount)} rows</p></div>
      <button className="button button-outline" onClick={close}>Close</button>
    </header>
    <nav className="schema-toolbar" aria-label="Table detail views">
      {['Columns & Constraints', 'Relations', 'DDL / Schema Snippet'].map(name => <button key={name}
        className={`button button-${tab === name ? 'primary' : 'outline'}`} aria-pressed={tab === name}
        onClick={() => setTab(name)}>{name}</button>)}
    </nav>
    {tab === 'Columns & Constraints' && <>
      <div className="table-wrap"><table><thead><tr><th>Column</th><th>Type</th><th>Keys</th><th>Nullable</th><th>Default</th></tr></thead>
        <tbody>{table.columns.map(column => <tr key={column.name}><td><code>{column.name}</code></td><td>{column.type}</td>
          <td>{flags(column) || '—'}</td><td>{column.isNullable ? 'Yes' : 'No'}</td>
          <td><code>{column.defaultValue ?? (column.identity ? 'Identity' : '—')}</code></td></tr>)}</tbody></table></div>
      <h4>Indexes</h4>
      {table.indexes.length ? <ul>{table.indexes.map(index => <li key={index.name}>
        <code>{index.name}</code> ({index.columns.join(', ')}){index.isUnique && ' · Unique'}{index.isPartial && ' · Partial'}
      </li>)}</ul> : <p>No indexes.</p>}
      <h4>Constraints</h4>
      {table.constraints.length ? <ul>{table.constraints.map(constraint => <li key={constraint.name}>
        <code>{constraint.name}</code> · {constraint.definition}
      </li>)}</ul> : <p>No constraints.</p>}
    </>}
    {tab === 'Relations' && <>
      {[['References', outbound, true], ['Referenced by', inbound, false]].map(([title, relations, toParent]) => <section key={title}>
        <h4>{title}</h4>
        {relations.length ? <ul>{relations.map(edge => <li key={edge.id}>
          <button className="panel-link" onClick={() => focusTable(toParent ? edge.targetTable : edge.sourceTable)}>
            {toParent ? edge.targetTable : edge.sourceTable}
          </button>
          <div>{edge.sourceColumns.join(', ')} → {edge.targetColumns.join(', ')}</div>
          <small>{edge.cardinality} · ON DELETE {edge.onDelete} · ON UPDATE {edge.onUpdate}</small>
        </li>)}</ul> : <p>None.</p>}
      </section>)}
      {manyToMany.length > 0 && <section><h4>Many-to-many</h4><ul>
        {manyToMany.map(edge => <li key={edge.id}>
          <button className="panel-link" onClick={() => focusTable(edge.sourceTable === table.name ? edge.targetTable : edge.sourceTable)}>
            {edge.sourceTable === table.name ? edge.targetTable : edge.sourceTable}
          </button>
          {' through '}
          <button className="panel-link" onClick={() => focusTable(edge.throughTable)}>{edge.throughTable}</button>
        </li>)}
      </ul></section>}
    </>}
    {tab === 'DDL / Schema Snippet' && <>
      <button className="button button-outline" onClick={async () => {
        try { await navigator.clipboard.writeText(table.ddl); setCopied('Copied.') }
        catch { setCopied('Clipboard unavailable. Select and copy the SQL below.') }
      }}>Copy SQL</button>
      <span role="status">{copied}</span>
      <pre tabIndex={0}><code>{table.ddl}</code></pre>
    </>}
  </aside>
}

function centerOn(node, view) {
  const width = Math.min(view.width, Math.max(800, node.width * 2.8))
  const height = view.height * width / view.width
  return { x: node.x + (node.width - width) / 2, y: node.y + (node.height - height) / 2, width, height }
}
