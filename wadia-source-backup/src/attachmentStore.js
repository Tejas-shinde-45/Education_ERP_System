function openAttachments() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('askshree-education-attachments', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('files')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function useAttachments(mode, run) {
  const db = await openAttachments()
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction('files', mode)
      const result = run(transaction.objectStore('files'))
      transaction.oncomplete = () => resolve(result?.result)
      transaction.onerror = () => reject(transaction.error)
      transaction.onabort = () => reject(transaction.error)
    })
  } finally {
    db.close()
  }
}

export async function savePhotos(files) {
  if (files.length > 6 || files.some(file => !['image/jpeg', 'image/png'].includes(file.type) || file.size > 3 * 1024 * 1024)) {
    throw new Error('Choose up to six JPG or PNG images, 3 MB each.')
  }
  const references = files.map(file => ({ id: crypto.randomUUID(), name: file.name, type: file.type }))
  if (references.length) await useAttachments('readwrite', store => files.forEach((file, index) => store.put(file, references[index].id)))
  return references
}

export const loadPhoto = id => useAttachments('readonly', store => store.get(id))

export async function openPhoto(reference) {
  const blob = await loadPhoto(reference.id)
  if (!blob) throw new Error('This photo is unavailable in this browser.')
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = reference.name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
