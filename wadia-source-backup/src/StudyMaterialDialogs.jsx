import { useEffect, useRef, useState } from 'react'
import { X, UploadCloud } from 'lucide-react'
import { Field, dateTime } from './OperationsUI'
import { WadiaSectionLoader } from './WadiaLoaders'
import { readMaterial, uploadMaterial } from './studyMaterialApi'

export const categories = [
  ['LECTURE_NOTES', 'Lecture notes'],
  ['PPT_SLIDES', 'PPT slides'],
  ['LAB_MANUAL', 'Lab manual'],
  ['QUESTION_BANK', 'Question bank'],
  ['REFERENCE', 'Reference material'],
]
export const units = Array.from({ length: 7 }, (_, unit) => [
  String(unit),
  unit ? 'Unit ' + unit : 'General / Syllabus',
])
export const materialDetails = (row) => ({
  title: row.title,
  description: row.description || '',
  unit_number: row.unit_number,
  category: row.category,
  is_published: Boolean(row.is_published),
})

export function MaterialDialog({ title, close, children }) {
  const dialog = useRef(null)
  useEffect(() => {
    const element = dialog.current
    element.showModal()
    return () => {
      if (element.open) element.close()
    }
  }, [])
  return (
    <dialog
      className="material-dialog"
      ref={dialog}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
    >
      <header>
        <h2>{title}</h2>
        <button className="icon-button" aria-label="Close dialog" onClick={close}>
          <X size={20} />
        </button>
      </header>
      {children}
    </dialog>
  )
}

export function MetadataFields({ value, change }) {
  return (
    <>
      <Field
        label="Resource title"
        name="title"
        maxLength={160}
        value={value.title}
        onChange={(event) => change('title', event.target.value)}
      />
      <label className="form-field">
        <span>Description</span>
        <textarea
          maxLength={1500}
          rows={2}
          value={value.description}
          onChange={(event) => change('description', event.target.value)}
        />
      </label>
      <div className="material-fields">
        <Field
          label="Syllabus unit"
          name="unit"
          choices={units}
          value={value.unit_number}
          onChange={(event) => change('unit_number', Number(event.target.value))}
        />
        <Field
          label="Category"
          name="category"
          choices={categories}
          value={value.category}
          onChange={(event) => change('category', event.target.value)}
        />
      </div>
      <label className="material-check">
        <input
          type="checkbox"
          checked={value.is_published}
          onChange={(event) => change('is_published', event.target.checked)}
        />{' '}
        {value.is_published ? 'Publish immediately' : 'Save as draft'}
      </label>
    </>
  )
}

export function UploadMaterials({ account, subject, close, changed }) {
  const [files, setFiles] = useState([])
  const [divisions, setDivisions] = useState(subject.uploadDivisions.length === 1 ? subject.uploadDivisions : [])
  const [busy, setBusy] = useState(false)
  const [dragging, setDragging] = useState(false)
  const update = (id, changes) =>
    setFiles((previous) => previous.map((row) => (row.id === id ? { ...row, ...changes } : row)))
  const addFiles = (incoming) => {
    setFiles((previous) => [
      ...previous,
      ...incoming.map((file) => ({
        id: crypto.randomUUID(),
        file,
        title: file.name.replace(/\.[^.]+$/, '').slice(0, 160),
        description: '',
        unit_number: 0,
        category: /\.pptx?$/i.test(file.name) ? 'PPT_SLIDES' : 'LECTURE_NOTES',
        is_published: true,
      })),
    ])
  }
  async function submit(event) {
    event.preventDefault()
    if (busy || !divisions.length) return
    setBusy(true)
    let saved = false
    try {
      for (const row of files.filter((item) => !item.done)) {
        update(row.id, { progress: 0, error: '' })
        try {
          await uploadMaterial(
            account,
            subject.id,
            row.file,
            { ...materialDetails(row), target_divisions: divisions },
            (progress) => update(row.id, { progress }),
          )
          update(row.id, { done: true })
          saved = true
        } catch (error) {
          update(row.id, { error: error.message, progress: undefined })
        }
      }
    } finally {
      setBusy(false)
      if (saved) changed()
    }
  }
  return (
    <MaterialDialog title="Upload study materials" close={busy ? () => {} : close}>
      <form className="material-dialog-body" onSubmit={submit}>
        <p>
          {subject.code} · {subject.name}
        </p>
        <label
          className={'material-dropzone' + (dragging ? ' dragging' : '')}
          onDragOver={(event) => {
            event.preventDefault()
            if (!busy) setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault()
            setDragging(false)
            if (!busy) addFiles(Array.from(event.dataTransfer.files))
          }}
        >
          <UploadCloud size={24} aria-hidden="true" />
          <strong>Drag files here or browse</strong>
          <span>PDF, PPT and PPTX · 25 MB per file</span>
          <input
            type="file"
            multiple
            accept=".pdf,.ppt,.pptx"
            disabled={busy}
            onChange={(event) => {
              addFiles(Array.from(event.target.files))
              event.target.value = ''
            }}
          />
        </label>
        <fieldset disabled={busy}>
          <legend>Target divisions</legend>
          {subject.uploadDivisions.map((division) => (
            <label key={division} className="material-check">
              <input
                type="checkbox"
                checked={divisions.includes(division)}
                onChange={(event) =>
                  setDivisions((current) =>
                    event.target.checked ? [...current, division] : current.filter((item) => item !== division),
                  )
                }
              />{' '}
              Division {division}
            </label>
          ))}
        </fieldset>
        {files.map((row) => (
          <fieldset className="material-upload-file" key={row.id} disabled={busy || row.done}>
            <legend>{row.file.name}</legend>
            {row.done ? (
              <p role="status">Uploaded</p>
            ) : (
              <>
                <MetadataFields value={row} change={(key, value) => update(row.id, { [key]: value })} />
                <button
                  className="button button-outline"
                  type="button"
                  onClick={() => setFiles((current) => current.filter((item) => item.id !== row.id))}
                >
                  Remove file
                </button>
              </>
            )}
            {row.progress !== undefined && (
              <progress value={row.progress} max="100" aria-label={'Uploading ' + row.file.name} />
            )}
            {row.error && (
              <p className="operation-error" role="alert">
                {row.error}
              </p>
            )}
          </fieldset>
        ))}
        <div className="material-actions">
          <button className="button button-outline" type="button" disabled={busy} onClick={close}>
            Close
          </button>
          <button
            className="button button-primary"
            disabled={busy || !divisions.length || !files.some((row) => !row.done)}
          >
            {busy ? 'Uploading…' : 'Upload files'}
          </button>
        </div>
      </form>
    </MaterialDialog>
  )
}

function pptxText(xml) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  return [...doc.getElementsByTagNameNS('*', 'p')]
    .map((p) => [...p.getElementsByTagNameNS('*', 't')].map((t) => t.textContent).join(''))
    .filter(Boolean)
}

export function MaterialPreview({ account, material, close, viewed }) {
  const [preview, setPreview] = useState(null)
  const [error, setError] = useState('')
  const onViewed = useRef(viewed)
  useEffect(() => {
    const controller = new AbortController()
    let url
    readMaterial(account, material.id, 'preview', controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return
        if (result instanceof Blob) {
          url = URL.createObjectURL(result)
          setPreview({ url })
        } else {
          const slides = result.type === 'PPTX' ? result.slides.map(pptxText) : result.slides
          setPreview({ slides })
        }
        onViewed.current()
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure.message)
      })
    return () => {
      controller.abort()
      if (url) URL.revokeObjectURL(url)
    }
  }, [account.id, material.id])
  return (
    <MaterialDialog title={material.title} close={close}>
      <div className="material-dialog-body">
        <p>
          {material.file_type} · {dateTime(material.created_at)}
        </p>
        {error && (
          <p className="operation-error" role="alert">
            {error}
          </p>
        )}
        {!preview && !error && (
          <WadiaSectionLoader height="min(52vh, 34rem)" message="Loading study material preview" />
        )}
        {preview?.url && (
          <iframe className="material-pdf" src={preview.url} title={'PDF preview of ' + material.title} />
        )}
        {preview?.slides && (
          <>
            <p>Slide text preview. Download the presentation for its original layout, diagrams and media.</p>
            {preview.slides.length ? (
              <ol className="material-slides">
                {preview.slides.map((lines, index) => (
                  <li key={index}>
                    <h3>Slide {index + 1}</h3>
                    {lines.length ? lines.map((line, i) => <p key={i}>{line}</p>) : <p>No readable slide text.</p>}
                  </li>
                ))}
              </ol>
            ) : (
              <p>No readable slides were found.</p>
            )}
          </>
        )}
      </div>
    </MaterialDialog>
  )
}
