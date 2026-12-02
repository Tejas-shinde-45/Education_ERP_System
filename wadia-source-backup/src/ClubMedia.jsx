import { useEffect, useState } from 'react'
import { Action } from './OperationsUI'

export const eventPath = (id) => 'clubs/events/' + encodeURIComponent(id) + '/'
export async function eventFile(account, path, signal) {
  const response = await fetch('/education/erp/services/' + path, {
    headers: { 'X-ERP-Demo': '1', 'X-Demo-Account': account.id },
    signal,
  })
  if (!response.ok) throw new Error('This event file is unavailable.')
  return response.blob()
}

export function ClubPoster({ account, id, title, thumbnail, className = '' }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    if (!thumbnail) return
    const controller = new AbortController()
    let object
    eventFile(account, eventPath(id) + 'poster', controller.signal)
      .then((blob) => {
        if (controller.signal.aborted) return
        object = URL.createObjectURL(blob)
        setUrl(object)
      })
      .catch(() => {})
    return () => {
      controller.abort()
      if (object) URL.revokeObjectURL(object)
    }
  }, [account.id, id, thumbnail])
  return url && thumbnail ? (
    <img className={'club-poster ' + className} src={url} alt={title + ' poster'} />
  ) : (
    <span className={'club-poster club-poster-empty ' + className} aria-hidden="true">
      <span>{title}</span>
    </span>
  )
}

export function CertificateDownload({ account, eventId, studentId, url }) {
  const [problem, setProblem] = useState('')
  if (url)
    return (
      <a className="button button-outline" href={url} target="_blank" rel="noreferrer">
        Download certificate
      </a>
    )
  return (
    <>
      <Action
        onClick={async () => {
          try {
            const blob = await eventFile(
              account,
              eventPath(eventId) + 'certificate-file/' + encodeURIComponent(studentId),
            )
            const src = URL.createObjectURL(blob),
              link = document.createElement('a')
            link.href = src
            link.download = 'Event certificate.pdf'
            link.click()
            setTimeout(() => URL.revokeObjectURL(src), 1000)
          } catch (e) {
            setProblem(e.message)
          }
        }}
      >
        Download certificate
      </Action>
      {problem && <p role="alert">{problem}</p>}
    </>
  )
}
