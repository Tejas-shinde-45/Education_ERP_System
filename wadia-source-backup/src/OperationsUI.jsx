import { useState } from 'react'
import { Download } from 'lucide-react'
import { RecordsTable } from './AcademicWorkspace'
import { exportReport } from './academicExports'

export const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
export const dateTime = value => new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata',
}).format(new Date(value))

export function Field({ label, name, choices, required = true, ...input }) {
  return <label className="form-field"><span>{label}{required && <i> *</i>}</span>
    {choices
      ? <div className="form-select"><select name={name} required={required} {...input}>
        {choices.map(choice => {
          const [value, text] = Array.isArray(choice) ? choice : [choice, choice]
          return <option key={value} value={value}>{text}</option>
        })}
      </select></div>
      : <input name={name} required={required} {...input}/>}
  </label>
}

export function OperationForm({ children, onSave, close, submit = 'Save' }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  return <form className="academic-form" onSubmit={async event => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    const form = new FormData(event.currentTarget)
    try { await onSave(Object.fromEntries(form), form) }
    catch (failure) { setError(failure.message) }
    finally { setBusy(false) }
  }}>
    <div className="form-grid">{children}</div>
    {error && <p role="alert" className="operation-error">{error}</p>}
    <div className="form-actions">
      <button type="button" className="button button-outline" onClick={close} disabled={busy}>Cancel</button>
      <button className="button button-primary" type="submit" disabled={busy}>{busy ? 'Saving…' : submit}</button>
    </div>
  </form>
}

export function OperationTable({ title, headers, rows, actions, filters }) {
  const [error, setError] = useState('')
  async function download() {
    setError('')
    try { await exportReport('CSV', title, headers, rows.map(row => row.cells), filters || []) }
    catch { setError('Could not generate the CSV. Please try again.') }
  }
  return <>
    <div className="workspace-toolbar">
      <div><h2>{title}</h2><p>{rows.length} records</p></div>
      <button className="button button-outline" type="button" disabled={!rows.length} onClick={download}>
        <Download size={15}/> Export CSV
      </button>
    </div>
    {error && <p role="alert">{error}</p>}
    <RecordsTable headers={headers} rows={rows} actions={actions}/>
  </>
}

export function Action({ children, onClick }) {
  return <button className="button button-outline" type="button" onClick={onClick}>{children}</button>
}
