import { modules } from './academicData.js'
import { seedCampus } from './campusData.js'
import { upgradeEducation } from './educationMigration.js'
import { seedCampusScale } from './educationSeed.js'

const api = '/api/workspace/'
const storageKey = 'wadia-standalone-erp-v1'
const accountKey = 'wadia-standalone-account-v1'
let csrf = ''
let standalone = false
let standaloneData = null
let standaloneRevision = 1

function loadStandaloneData() {
  if (standaloneData) return standaloneData
  try {
    const saved = window.localStorage.getItem(storageKey)
    if (saved) {
      standaloneData = JSON.parse(saved)
      return standaloneData
    }
  } catch { /* ignore storage errors */ }
  const base = {
    version: 0,
    evidence: [],
    campus: seedCampus(),
    operations: { applicants: [], schedule: [], bills: [], payments: [], refunds: [], awards: [], timetables: [] },
    registers: Object.fromEntries(modules.map(module => [module.id, []])),
  }
  standaloneData = seedCampusScale(upgradeEducation(base))
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(standaloneData))
  } catch { /* ignore storage errors */ }
  return standaloneData
}

function saveStandaloneData(next) {
  standaloneData = next
  standaloneRevision += 1
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(next))
  } catch { /* ignore storage errors */ }
}

function standaloneAccounts(data) {
  return (data.campus?.accounts || []).filter(item => item.active !== false)
}

function standaloneAccount(data, requestedId) {
  const accounts = standaloneAccounts(data)
  let id = requestedId
  if (!id) {
    try { id = window.localStorage.getItem(accountKey) } catch { /* ignore */ }
  }
  const selected = accounts.find(item => item.id === id) || accounts.find(item => item.id === 'admin') || accounts[0] || null
  if (selected && requestedId) {
    try { window.localStorage.setItem(accountKey, selected.id) } catch { /* ignore */ }
  }
  return selected
}

function applyStandaloneChanges(data, changes) {
  const next = {
    ...data,
    campus: { ...data.campus },
    operations: { ...data.operations },
    registers: { ...data.registers },
  }
  for (const [key, value] of Object.entries(changes || {})) {
    if (key === 'evidence') next.evidence = value
    else if (key.startsWith('campus/')) next.campus[key.slice(7)] = value
    else if (key.startsWith('operations/')) next.operations[key.slice(11)] = value
    else if (key.startsWith('register/')) next.registers[key.slice(9)] = value
  }
  saveStandaloneData(next)
  return { revision: standaloneRevision }
}

function standaloneResponse(path, body) {
  const data = loadStandaloneData()
  if (path === 'session') {
    if (body?.logout) {
      try { window.localStorage.removeItem(accountKey) } catch { /* ignore */ }
    }
    const demoAccounts = standaloneAccounts(data)
    const account = body?.logout ? null : standaloneAccount(data, body?.demoAccount || body?.username)
    return { account, csrf: 'standalone', demoMode: true, demoAccounts }
  }
  if (path === 'state') {
    if (body && body.changes) return applyStandaloneChanges(data, body.changes)
    return { data, revision: standaloneRevision }
  }
  if (path === 'bootstrap') {
    return { events: data.registers?.['activities-approvals'] || [] }
  }
  if (path === 'academics/subjects') {
    return {
      subjects: (data.campus?.courses || []).map(course => ({
        id: course.id,
        title: course.title,
        department: course.department,
        materials: [],
      })),
    }
  }
  if (path === 'audit') return data.campus?.audit || []
  if (path === 'notices' || path === 'notifications' || path === 'cohort-summary') return []
  if (path.startsWith('clubs/')) return []
  return {}
}

<<<<<<< HEAD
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
=======
export async function workspaceRequest(path, body) {
  if (standalone) return standaloneResponse(path, body)
  let response
  try {
    response = await fetch(api + path, {
      credentials: 'same-origin',
      method: body === undefined ? 'GET' : 'POST',
      headers: { Accept: 'application/json', ...(body === undefined ? {} :
        { 'Content-Type': 'application/json', 'X-CSRFToken': csrf }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    if (path === 'session') {
      standalone = true
      return standaloneResponse(path, body)
    }
    throw new Error('The Django backend is unavailable. Check the ERP connection.')
  }
  const json = response.headers.get('content-type')?.includes('application/json')
  if (path === 'session' && !json) {
    standalone = true
    return standaloneResponse(path, body)
  }
  if (!response.ok) {
    const payload = json ? await response.json().catch(() => null) : null
    const rawError = payload?.error
    const message = typeof rawError === 'string'
      ? rawError
      : rawError?.message || payload?.message || (rawError ? JSON.stringify(rawError) : null)
    throw new Error(message || 'The Django service returned HTTP ' + response.status + '.')
>>>>>>> 00229e12 (Add workspace audit migration and local setup scripts)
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
    initial: data, account, label: standalone ? 'Standalone Demo · Browser' : 'Django · PostgreSQL',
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
