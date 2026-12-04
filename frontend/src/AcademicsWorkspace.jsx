import { useMemo, useRef, useState } from 'react'
import { Download, Eye, Star, UploadCloud } from 'lucide-react'
import { Field, dateTime } from './OperationsUI'
import { Feedback, useRecords } from './StudentServices'
import { studentAttendanceBySubject } from './studentAttendanceData'
import { WadiaSectionLoader } from './WadiaLoaders'
import {
  categories,
  materialDetails,
  MaterialDialog,
  MaterialPreview,
  MetadataFields,
  units,
  UploadMaterials,
} from './StudyMaterialDialogs'
import { materialAction, readMaterial, subjectMaterialsPath } from './studyMaterialApi'
import './academics.css'
import { overviewChoice } from './moduleDirectory'

const courseType = { THEORY: 'Theory', LAB: 'Lab', ELECTIVE: 'Elective', AUDIT: 'Audit' }
const filters = [['all', 'All'], ...units.slice(1), ['ppt', 'PPTs'], ['pdf', 'PDFs'], ['lab', 'Lab manuals']]
const unitName = (unit) => units[unit][1]
const categoryName = Object.fromEntries(categories)
const displaySize = (size) =>
  size < 1024
    ? size + ' B'
    : size < 1024 ** 2
      ? (size / 1024).toFixed(1) + ' KB'
      : (size / 1024 ** 2).toFixed(1) + ' MB'

function SubjectSelector({ subjects, selected, select, student }) {
  const buttons = useRef([])
  return (
    <nav className="subject-selector" aria-label={student ? 'Enrolled subjects' : 'Assigned subjects'}>
      <h2>{student ? 'Enrolled subjects' : 'Subject workspace'}</h2>
      <label className="subject-mobile form-field">
        <span>Choose subject</span>
        <select value={selected.id} onChange={(event) => select(event.target.value)}>
          {subjects.map((subject) => (
            <option key={subject.id} value={subject.id}>
              {subject.code} · {subject.name}
            </option>
          ))}
        </select>
      </label>
      <div className="subject-buttons">
        {subjects.map((subject, index) => (
          <button
            key={subject.id}
            type="button"
            ref={(node) => {
              buttons.current[index] = node
            }}
            aria-current={selected.id === subject.id ? 'page' : undefined}
            onClick={() => select(subject.id)}
            onKeyDown={(event) => {
              if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return
              event.preventDefault()
              const next =
                event.key === 'Home'
                  ? 0
                  : event.key === 'End'
                    ? subjects.length - 1
                    : (index + (event.key === 'ArrowUp' ? -1 : 1) + subjects.length) % subjects.length
              buttons.current[next]?.focus()
            }}
          >
            <span className="subject-chips">
              <b>{subject.code}</b>
              <span>{courseType[subject.course_type]}</span>
            </span>
            <strong>{subject.name}</strong>
            <small>{(subject.faculty || []).join(', ') || 'Faculty assignment pending'}</small>
            <span className="subject-chips">
              {!student && (subject.divisions || []).length > 0 && <span>Div. {subject.divisions.join(', ')}</span>}
              <span>
                {subject.materialCount} {subject.materialCount === 1 ? 'resource' : 'resources'}
              </span>
            </span>
          </button>
        ))}
      </div>
    </nav>
  )
}

export default function AcademicsWorkspace({ campus, account, attendancePanel }) {
  const { data, pending, error, reload } = useRecords(account, 'academics/subjects')
  const [subjectId, select] = useState('')
  const [view, setView] = useState(() => overviewChoice(['Subjects', 'Attendance register'], 'Subjects'))
  const student = account.role === 'Student'
  const subjects = Array.isArray(data?.subjects) ? data.subjects.map((subject) => ({
    ...subject, faculty: Array.isArray(subject.faculty) ? subject.faculty : [],
    divisions: Array.isArray(subject.divisions) ? subject.divisions : [],
    materials: Array.isArray(subject.materials) ? subject.materials : [],
  })) : []
  const selected = subjects.find((subject) => subject.id === subjectId) || subjects[0]
  return (
    <div className="academics-workspace">
      <div className="academics-tabs" aria-label="Academics views">
        {['Subjects', 'Attendance register'].map((tab) => (
          <button
            key={tab}
            type="button"
            aria-pressed={view === tab}
            className={'button button-' + (view === tab ? 'primary' : 'outline')}
            onClick={() => setView(tab)}
          >
            {tab}
          </button>
        ))}
        {view === 'Subjects' && data && (
          <small>
            {data.academicYear} · {data.semesterLabel}
          </small>
        )}
      </div>
      {view !== 'Subjects' ? (
        attendancePanel(selected?.id)
      ) : (
        <>
          <Feedback message={error} />
          {pending && (
            <section className="panel">
              <WadiaSectionLoader height="18rem" message="Loading subjects" />
            </section>
          )}
          {!pending && !error && !selected && (
            <section className="panel">
              <h2>No subjects available</h2>
              <p>
                {student
                  ? 'You have no active subject enrolments for this academic period.'
                  : 'No subjects are assigned to your account for this academic period.'}
              </p>
            </section>
          )}
          {selected && (
            <div className="subject-layout">
              <SubjectSelector student={student} subjects={subjects} selected={selected} select={select} />
              <section className="subject-main" aria-label={selected.name} key={selected.id}>
                <header className="subject-banner">
                  <div className="subject-chips">
                    <b>{selected.code}</b>
                    <span>{courseType[selected.course_type]}</span>
                    <span>Semester {selected.semester}</span>
                  </div>
                  <h2>{selected.name}</h2>
                  <p>{(selected.faculty || []).join(', ') || 'Faculty assignment pending'}</p>
                  <div className="subject-chips">
                    <span>
                      L–T–P{' '}
                      {[selected.lecture_hours, selected.tutorial_hours, selected.practical_hours]
                        .map((value) => value ?? '—')
                        .join('–')}
                    </span>
                    <span>Credits {selected.credits ?? '—'}</span>
                    {(selected.divisions || []).length > 0 && <span>Division {selected.divisions.join(', ')}</span>}
                  </div>
                </header>
                <Materials account={account} subject={selected} changed={reload} />
                <CompanionCards
                  student={student}
                  subject={selected}
                  campus={campus}
                  account={account}
                  year={data.academicYear}
                  openAttendance={() => setView('Attendance register')}
                />
              </section>
            </div>
          )}
        </>
      )}
    </div>
  )
}

function Materials({ account, subject, changed }) {
  const { data = [], error, pending, reload } = useRecords(account, subjectMaterialsPath(subject.id))
  const [filter, setFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [dialog, setDialog] = useState(null)
  const [busyId, setBusyId] = useState('')
  const [feedback, setFeedback] = useState('')
  const student = account.role === 'Student'
  const visible = data.filter((row) => {
    if (!row.title.toLowerCase().includes(search.toLowerCase().trim())) return false
    switch (filter) {
      case 'all':
        return true
      case 'ppt':
        return row.file_type !== 'PDF'
      case 'pdf':
        return row.file_type === 'PDF'
      case 'lab':
        return row.category === 'LAB_MANUAL'
      case 'bookmarked':
        return Boolean(row.is_bookmarked)
      default:
        return row.unit_number === Number(filter)
    }
  })
  const grouped = new Map()
  for (const row of visible) {
    if (!grouped.has(row.unit_number)) grouped.set(row.unit_number, [])
    grouped.get(row.unit_number).push(row)
  }
  const refresh = () => {
    reload()
    changed()
  }
  async function work(row, action) {
    setBusyId(row.id)
    setFeedback('')
    try {
      await action()
    } catch (failure) {
      setFeedback(failure.message)
    } finally {
      setBusyId('')
    }
  }
  async function download(row) {
    await work(row, async () => {
      const blob = await readMaterial(account, row.id, 'download')
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = row.original_file_name
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      reload()
    })
  }
  return (
    <section className="panel materials-panel" aria-labelledby="materials-heading">
      <header className="materials-heading">
        <div>
          <h2 id="materials-heading">Study material</h2>
          <p>Notes, slides, lab manuals and references</p>
        </div>
        {subject.uploadDivisions.length > 0 && (
          <button className="button button-primary" onClick={() => setDialog({ type: 'upload' })}>
            <UploadCloud size={16} aria-hidden="true" /> Upload materials
          </button>
        )}
      </header>
      <Field
        label="Search by title"
        name="material-search"
        type="search"
        required={false}
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      <div className="material-filters" aria-label="Material filters">
        {[...filters, ...(student ? [['bookmarked', 'Bookmarked']] : [])].map(([id, title]) => (
          <button
            key={id}
            className="button button-outline"
            aria-pressed={filter === id}
            onClick={() => setFilter(id)}
          >
            {title}
          </button>
        ))}
      </div>
      <Feedback message={feedback || error} />
      <div className="materials-body">
        {pending && <WadiaSectionLoader height="16rem" message="Loading study materials" />}
        {!pending && !error && !visible.length && (
          <p>
            {data.length
              ? 'No materials match these filters.'
              : student
                ? 'No study materials have been published for your division yet.'
                : 'No study materials are available for this subject yet.'}
          </p>
        )}
        {[...grouped].map(([unit, rows]) => (
          <details key={unit} open className="material-group">
            <summary>
              {unitName(unit)} <span>{rows.length}</span>
            </summary>
            <ul>
              {rows.map((row) => (
                <MaterialRow
                  key={row.id}
                  row={row}
                  student={student}
                  busy={busyId === row.id}
                  preview={() => setDialog({ type: 'preview', row })}
                  download={() => download(row)}
                  edit={() => setDialog({ type: 'edit', row })}
                  remove={() => setDialog({ type: 'delete', row })}
                  bookmark={() =>
                    work(row, async () => {
                      await materialAction(account, row.id, 'bookmark', { bookmark: !row.is_bookmarked })
                      reload()
                    })
                  }
                  publish={() =>
                    work(row, async () => {
                      await materialAction(account, row.id, 'edit', {
                        ...materialDetails(row),
                        is_published: !row.is_published,
                      })
                      refresh()
                    })
                  }
                />
              ))}
            </ul>
          </details>
        ))}
      </div>
      {dialog?.type === 'upload' && (
        <UploadMaterials account={account} subject={subject} close={() => setDialog(null)} changed={refresh} />
      )}
      {dialog?.type === 'preview' && (
        <MaterialPreview account={account} material={dialog.row} close={() => setDialog(null)} viewed={reload} />
      )}
      {['edit', 'delete'].includes(dialog?.type) && (
        <ManageMaterial account={account} dialog={dialog} close={() => setDialog(null)} changed={refresh} />
      )}
    </section>
  )
}

function MaterialRow({ row, student, busy, preview, download, edit, remove, bookmark, publish }) {
  const recent = Date.now() - Date.parse(row.created_at) < 7 * 86400000
  return (
    <li className="material-row">
      <span className={'file-badge ' + (row.file_type === 'PDF' ? 'file-pdf' : 'file-ppt')}>{row.file_type}</span>
      <div className="material-row-text">
        <h4>{row.title}</h4>
        {row.description && <p>{row.description}</p>}
        <small>
          {unitName(row.unit_number)} · {categoryName[row.category]} · {displaySize(row.file_size_bytes)} ·{' '}
          {dateTime(row.created_at)}
        </small>
        <div className="subject-chips">
          {recent && <span>NEW</span>}
          {student && Boolean(row.is_viewed) && <span>Viewed</span>}
          {row.uploaded_by_name && <span>{row.uploaded_by_name}</span>}
          {!student && (
            <>
              {row.target_divisions.map((division) => (
                <span key={division}>Division {division}</span>
              ))}
              <span>{row.is_published ? 'Published' : 'Draft'}</span>
              <span>
                {row.view_count} views · {row.download_count} downloads
              </span>
            </>
          )}
        </div>
      </div>
      <div className="material-actions">
        {student && (
          <button
            className="button button-outline"
            disabled={busy}
            aria-pressed={Boolean(row.is_bookmarked)}
            aria-label={(row.is_bookmarked ? 'Remove bookmark for ' : 'Bookmark ') + row.title}
            onClick={bookmark}
          >
            <Star size={16} fill={row.is_bookmarked ? 'currentColor' : 'none'} aria-hidden="true" />
          </button>
        )}
        <button className="button button-outline" onClick={preview}>
          <Eye size={15} aria-hidden="true" /> Preview
        </button>
        <button className="button button-outline" disabled={busy} onClick={download}>
          <Download size={15} aria-hidden="true" /> Download
        </button>
        {row.can_manage && (
          <>
            <button className="button button-outline" disabled={busy} onClick={publish}>
              {row.is_published ? 'Unpublish' : 'Publish'}
            </button>
            <button className="button button-outline" onClick={edit}>
              Edit
            </button>
            <button className="button button-outline material-danger" onClick={remove}>
              Delete
            </button>
          </>
        )}
      </div>
    </li>
  )
}

function ManageMaterial({ account, dialog, changed, close }) {
  const [value, setValue] = useState(() => materialDetails(dialog.row))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const deleting = dialog.type === 'delete'
  return (
    <MaterialDialog
      title={deleting ? 'Delete study material' : 'Edit study material'}
      close={busy ? () => {} : close}
    >
      <form
        className="material-dialog-body"
        onSubmit={async (event) => {
          event.preventDefault()
          if (busy) return
          setError('')
          setBusy(true)
          try {
            await materialAction(account, dialog.row.id, dialog.type, deleting ? {} : value)
            changed()
            close()
          } catch (failure) {
            setError(failure.message)
          } finally {
            setBusy(false)
          }
        }}
      >
        {deleting ? (
          <p>
            Delete <strong>{dialog.row.title}</strong> from the study material list?
          </p>
        ) : (
          <MetadataFields
            value={value}
            change={(key, next) => setValue((current) => ({ ...current, [key]: next }))}
          />
        )}
        <Feedback message={error} />
        <div className="material-actions">
          <button type="button" className="button button-outline" disabled={busy} onClick={close}>
            Cancel
          </button>
          <button
            className={'button ' + (deleting ? 'button-outline material-danger' : 'button-primary')}
            disabled={busy}
          >
            {deleting ? 'Delete material' : 'Save changes'}
          </button>
        </div>
      </form>
    </MaterialDialog>
  )
}

function CompanionCards({ student, subject, campus, account, year, openAttendance }) {
  const attendance = useMemo(
    () =>
      student
        ? studentAttendanceBySubject(
            campus.courses.filter((course) => course.id === subject.id),
            campus,
            account.id,
            year,
          )[0]
        : null,
    [student, subject.id, campus, account.id, year],
  )
  const sessions = attendance ? attendance.attended + attendance.absent : 0
  return (
    <div className="subject-companions">
      <section className="panel">
        <h3>Syllabus & course outcomes</h3>
        <p>Curriculum and outcome mapping will appear when linked to this subject.</p>
      </section>
      <section className="panel">
        <h3>Assignments & lab submissions</h3>
        <p>Assignment and submission records will appear when direct assessment is linked.</p>
      </section>
      <section className="panel">
        <h3>Subject attendance</h3>
        <p>
          {student
            ? sessions
              ? Math.round((attendance.attended / sessions) * 100) +
                '% · ' +
                attendance.attended +
                ' of ' +
                sessions +
                ' counted sessions attended'
              : 'No attendance recorded for this subject.'
            : 'View and manage existing attendance records.'}
        </p>
        <button className="button button-outline" onClick={openAttendance}>
          Open attendance register
        </button>
      </section>
    </div>
  )
}
