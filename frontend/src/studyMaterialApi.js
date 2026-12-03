import { frontendPreview } from './previewConfig'
import { service, workspaceHeaders, workspaceRequest } from './educationServices'

const materialPath = (id) => 'academics/materials/' + encodeURIComponent(id)
export const subjectMaterialsPath = (id) => 'academics/subjects/' + encodeURIComponent(id) + '/materials'
export const materialAction = (account, id, action, body) => service(account, materialPath(id) + '/' + action, body)

const headers = workspaceHeaders

export async function readMaterial(account, id, action, signal) {
  if (frontendPreview) return workspaceRequest(materialPath(id) + '/' + action, undefined, { signal, account })
  const response = await fetch('/api/workspace/' + materialPath(id) + '/' + action, {
    headers: headers(account),
    signal,
  })
  const json = response.headers.get('Content-Type')?.includes('application/json')
  if (!response.ok) throw new Error(json ? (await response.json()).error : 'This file could not be opened.')
  return json ? response.json() : response.blob()
}

export async function uploadMaterial(account, subject, file, metadata, progress) {
  if (!/\.(pdf|ppt|pptx)$/i.test(file.name)) throw new Error('Choose a PDF, PPT or PPTX file.')
  if (!file.size || file.size > 25 * 1024 * 1024) throw new Error('Choose a non-empty file up to 25 MB.')
  const base64 = await new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Could not read this file.'))
    reader.onload = () => resolve(reader.result.split(',')[1])
    reader.readAsDataURL(file)
  })
  if (frontendPreview) {
    const result = await workspaceRequest(subjectMaterialsPath(subject), {
      ...metadata, file: { name: file.name, mime: file.type || 'application/octet-stream', base64 },
    }, { account })
    progress(100)
    return result
  }
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest()
    request.open('POST', '/api/workspace/' + subjectMaterialsPath(subject))
    request.setRequestHeader('Content-Type', 'application/json')
    for (const [key, value] of Object.entries(headers(account))) request.setRequestHeader(key, value)
    request.responseType = 'json'
    request.upload.onprogress = (e) => {
      if (e.lengthComputable) progress(Math.min(99, Math.round((e.loaded / e.total) * 100)))
    }
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) {
        progress(100)
        resolve(request.response)
      } else reject(new Error(request.response?.error || 'The upload could not be saved.'))
    }
    request.onerror = () => reject(new Error('The upload connection was interrupted.'))
    request.send(JSON.stringify({ ...metadata, file: { name: file.name, mime: file.type, base64 } }))
  })
}
