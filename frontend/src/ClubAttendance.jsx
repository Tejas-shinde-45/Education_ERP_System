import { useState } from 'react'
import { Action, Field, OperationForm } from './OperationsUI'
import { exportReport } from './academicExports'
import { MaterialDialog } from './StudyMaterialDialogs'
import { service, upload } from './educationServices'
import { Feedback, useRecords } from './StudentServices'
import { WadiaSectionLoader } from './WadiaLoaders'

import { eventPath } from './ClubMedia'
const headers = ['PRN_Number', 'Student_Name', 'Division', 'Participation_Role', 'Status']
const roles = ['ATTENDEE', 'ORGANIZER', 'VOLUNTEER', 'WINNER']
const statuses = ['PRESENT', 'ABSENT']

export function AttendanceTemplate() {
  const [error, setError] = useState('')
  return (
    <div className="club-actions">
      {['Excel', 'CSV'].map((format) => (
        <Action
          key={format}
          onClick={() =>
            exportReport(format, 'Club attendance template', headers, [], []).catch((failure) =>
              setError(failure.message),
            )
          }
        >
          Download attendance template ({format === 'Excel' ? 'XLSX' : 'CSV'})
        </Action>
      ))}
      <Feedback message={error} />
    </div>
  )
}

async function readSpreadsheet(file) {
  if (!file || !/\.(csv|xlsx)$/i.test(file.name) || file.size > 5 * 1024 * 1024)
    throw new Error('Use a CSV or XLSX file up to 5 MB.')
  const XLSX = await import('xlsx')
  const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', raw: true })
  const sheet = workbook.Sheets[workbook.SheetNames[0]]
  const [head, ...rows] = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '', blankrows: false })
  const columns = headers.map((key) =>
    (head || []).findIndex((name) => String(name).trim().toLowerCase() === key.toLowerCase()),
  )
  if ([0, 3, 4].some((i) => columns[i] < 0))
    throw new Error('Use the template headers PRN_Number, Participation_Role, and Status.')
  return rows.map((row) =>
    Object.fromEntries(['prn', 'name', 'division', 'role', 'status'].map((key, i) => [key, row[columns[i]] || ''])),
  )
}

export default function ClubAttendance({ account, event, close }) {
  const path = eventPath(event.id)
  const { data = [], error, pending, reload } = useRecords(account, path + 'attendance')
  const [rows, setRows] = useState([])
  const [preview, setPreview] = useState([])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [removal, remove] = useState(null)
  async function validate(items, append = false) {
    const entries = append ? [...rows, ...items] : items
    const reviewed = await service(account, path + 'attendance-preview', { rows: entries })
    setRows(entries)
    setPreview(reviewed)
  }
  async function parse(file) {
    setBusy(true)
    setMessage('')
    setRows([])
    setPreview([])
    try {
      await validate(await readSpreadsheet(file))
    } catch (error) {
      setMessage(error.message)
    } finally {
      setBusy(false)
    }
  }
  async function confirm() {
    if (busy) return
    setBusy(true)
    setMessage('')
    try {
      const result = await service(account, path + 'attendance', { rows })
      setRows([])
      setPreview([])
      setMessage(result.count + ' PRN records saved.')
      reload()
    } catch (error) {
      setMessage(error.message)
    } finally {
      setBusy(false)
    }
  }
  const present = data.filter((row) => row.attendance_status === 'PRESENT')
  return (
    <MaterialDialog title="Attendance & certificates" close={close}>
      <div className="material-dialog-body">
        <h3>{event.title}</h3>
        <AttendanceTemplate />
        <Field
          label="Upload filled attendance template"
          name="attendance"
          type="file"
          accept=".csv,.xlsx"
          required={false}
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files[0]
            e.target.value = ''
            if (file) parse(file)
          }}
        />
        <details>
          <summary>Quick PRN entry</summary>
          <OperationForm
            submit="Check PRN"
            close={() => {
              setRows([])
              setPreview([])
            }}
            onSave={async (values) => {
              if (!busy) await validate([values], true)
            }}
          >
            <Field label="Student PRN" name="prn" />
            <Field label="Division (optional)" name="division" required={false} />
            <Field label="Participation role" name="role" choices={roles} />
            <Field label="Attendance status" name="status" choices={statuses} />
          </OperationForm>
        </details>
        <Feedback message={message || error} />
        {busy && <WadiaSectionLoader height="7rem" message="Processing attendance" />}
        {preview.length > 0 && (
          <>
            <h4>Review attendance rows</h4>
            <div className="sis-scroll">
              <table>
                <thead>
                  <tr>
                    {['Row', 'PRN', 'Student', 'Division', 'Role', 'Status', 'Validation'].map((x) => (
                      <th key={x}>{x}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {preview.map((row) => (
                    <tr key={row.line}>
                      <td>{row.line}</td>
                      <td>{row.prn}</td>
                      <td>{row.name}</td>
                      <td>{row.division}</td>
                      <td>{row.role}</td>
                      <td>{row.status}</td>
                      <td className={row.issue ? 'operation-error' : ''}>{row.issue || 'Valid'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button
              className="button button-primary"
              disabled={busy || preview.some((row) => row.issue)}
              onClick={confirm}
            >
              Confirm attendance
            </button>
          </>
        )}
        <h4>Saved attendance</h4>
        {pending && <WadiaSectionLoader height="7rem" message="Loading saved attendance" />}
        {!pending && !data.length && <p>No verified attendance yet.</p>}
        {data.length > 0 && (
          <div className="sis-scroll">
            <table>
              <thead>
                <tr>
                  {['PRN', 'Role', 'Status', 'Certificate', ''].map((v, i) => (
                    <th key={i}>{v}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.map((row) => (
                  <tr key={row.id}>
                    <td>{row.student_prn}</td>
                    <td>{row.participation_role}</td>
                    <td>{row.attendance_status}</td>
                    <td>{row.certificate_issued_at ? 'Attached' : '—'}</td>
                    <td>
                      <Action onClick={() => remove(row)}>Remove</Action>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {removal && (
          <OperationForm
            close={() => remove(null)}
            submit="Confirm removal"
            onSave={async (fields) => {
              await service(account, path + 'attendance-delete', { id: removal.id, reason: fields.reason })
              remove(null)
              reload()
            }}
          >
            <Field label={'Reason for removing ' + removal.student_prn} name="reason" />
          </OperationForm>
        )}
        {present.length > 0 && (
          <details>
            <summary>Attach certificates</summary>
            <OperationForm
              submit="Attach certificate"
              close={() => setMessage('')}
              onSave={async (fields, form) => {
                await service(account, path + 'certificates', {
                  items: [{ prn: fields.prn, url: fields.url, file: await upload(form.get('pdf')) }],
                })
                setMessage('Certificate attached.')
                reload()
              }}
            >
              <Field label="Verified PRN" name="prn" choices={present.map((row) => row.student_prn)} />
              <Field label="Certificate PDF" name="pdf" type="file" accept=".pdf" required={false} />
              <Field label="Or HTTPS certificate link" name="url" type="url" required={false} />
            </OperationForm>
            <OperationForm
              submit="Attach bulk PDFs"
              close={() => setMessage('')}
              onSave={async (_, form) => {
                const files = form.getAll('files').filter((file) => file.size)
                if (!files.length) throw new Error('Choose certificate PDFs named by PRN.')
                const applied = [],
                  failures = []
                for (const file of files) {
                  const prn = file.name.replace(/\.pdf$/i, '')
                  try {
                    await service(account, path + 'certificates', { items: [{ prn, file: await upload(file) }] })
                    applied.push(prn)
                  } catch (error) {
                    failures.push(prn + ': ' + error.message)
                  }
                }
                if (applied.length) {
                  reload()
                  setMessage(applied.length + ' certificates attached.')
                }
                if (failures.length) throw new Error(failures.join(' · '))
              }}
            >
              <Field label="Bulk PDFs named PRN_Number.pdf" name="files" type="file" accept=".pdf" multiple />
            </OperationForm>
            <OperationForm
              submit="Attach bulk links"
              close={() => setMessage('')}
              onSave={async (_, form) => {
                const file = form.get('links')
                if (!file?.size || file.size > 5 * 1024 * 1024 || !/\.(csv|xlsx)$/i.test(file.name))
                  throw new Error('Use a CSV or XLSX file up to 5 MB.')
                const XLSX = await import('xlsx'),
                  workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', raw: true })
                const rows = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { raw: false })
                const result = await service(account, path + 'certificates', {
                  items: rows.map((row) => ({ prn: row.PRN_Number, url: row.Certificate_URL })),
                })
                setMessage(result.count + ' certificate links attached.')
                reload()
              }}
            >
              <Field
                label="Bulk links sheet with PRN_Number and Certificate_URL columns"
                name="links"
                type="file"
                accept=".csv,.xlsx"
              />
            </OperationForm>
          </details>
        )}
      </div>
    </MaterialDialog>
  )
}
