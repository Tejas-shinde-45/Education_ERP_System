const api = '/api/workspace/'
let csrf = ''

export async function workspaceRequest(path, body, { signal } = {}) {
  const response = await fetch(api + path, {
    signal,
    credentials: 'same-origin',
    method: body === undefined ? 'GET' : 'POST',
    headers: { Accept: 'application/json', ...(body === undefined ? {} :
      { 'Content-Type': 'application/json', 'X-CSRFToken': csrf }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const json = response.headers.get('content-type')?.includes('application/json')
  if (!response.ok) {
    const payload = json ? await response.json().catch(() => null) : null
    const message = [payload?.error?.message, payload?.error, payload?.detail, payload?.message]
      .find(value => typeof value === 'string' && value.trim())
    throw new Error(message || 'The ERP API returned HTTP ' + response.status + '.')
  }
  if (path === 'session' && !json) throw new Error('The ERP API did not return a session.')
  if (!json) return response.blob()
  const data = await response.json()
  if (data.csrf) csrf = data.csrf
  return data
}

export const workspaceHeaders = () => ({ 'X-CSRFToken': csrf })
export const service = (_account, path, body) => workspaceRequest(path, body)
export const bootstrap = () => workspaceRequest('bootstrap')

export async function openWorkspace(account, options) {
  const { data, revision } = await workspaceRequest('state', undefined, options)
  if (!data?.campus || !data?.operations || !data?.registers || !Array.isArray(data.evidence)) {
    throw new Error('The ERP API did not return workspace records.')
  }
  let currentRevision = revision
  let scheduled = data
  let queue = Promise.resolve()
  function arrays(snapshot) {
    return new Map([
      ['evidence', snapshot.evidence],
      ...Object.entries(snapshot.campus).map(([key, value]) => ['campus/' + key, value]),
      ...Object.entries(snapshot.operations).map(([key, value]) => ['operations/' + key, value]),
      ...Object.entries(snapshot.registers).map(([key, value]) => ['register/' + key, value]),
    ])
  }
  return {
    initial: data, account, label: 'Django · PostgreSQL',
    save(snapshot) {
      const prior = arrays(scheduled)
      const changes = Object.fromEntries([...arrays(snapshot)].filter(([key, value]) =>
        key !== 'campus/audit' && key !== 'register/activities-approvals' && prior.get(key) !== value))
      if (!Object.keys(changes).length) return queue
      scheduled = snapshot
      queue = queue.then(async () => {
        const result = await workspaceRequest('state', { revision: currentRevision, changes })
        currentRevision = result.revision
      })
      return queue
    },
  }
}

export async function upload(file) {
  if (!file?.size) return undefined
  if (file.size > 3 * 1024 * 1024) throw new Error('Choose a file up to 3 MB.')
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Unable to read file.'))
    reader.onload = () => resolve({ name: file.name, base64: reader.result.split(',')[1] })
    reader.readAsDataURL(file)
  })
}
