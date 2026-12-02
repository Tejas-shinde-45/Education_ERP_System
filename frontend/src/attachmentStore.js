import { upload, workspaceRequest } from './educationServices'

export async function savePhotos(files) {
  if (files.length > 6 || files.some(file => !['image/jpeg', 'image/png'].includes(file.type) || file.size > 3 * 1024 * 1024)) {
    throw new Error('Choose up to six JPG or PNG images, 3 MB each.')
  }
  const attachments = []
  for (const file of files) attachments.push(await workspaceRequest('activity-photos', { file: await upload(file) }))
  return attachments
}

export const loadPhoto = id => workspaceRequest('activity-photos/' + encodeURIComponent(id))

export async function openPhoto(reference) {
  const blob = await loadPhoto(reference.id)
  if (!blob) throw new Error('This photo is unavailable.')
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = reference.name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
