import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'

process.env.VITE_FRONTEND_PREVIEW = 'true'
const stored = new Map()
globalThis.window = {
  localStorage: {
    getItem: key => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, value),
    removeItem: key => stored.delete(key),
  },
}
let backendRequests = 0
globalThis.fetch = async () => {
  backendRequests += 1
  throw new Error('Preview must not request the backend.')
}

const vite = await createServer({
  configFile: 'vite.config.mjs',
  appType: 'custom',
  server: { middlewareMode: true },
})
const { createFrontendPreviewWorkspace, workspaceRequest } = await vite.ssrLoadModule('/src/educationServices.js')

after(async () => {
  await vite.close()
  delete globalThis.window
  delete process.env.VITE_FRONTEND_PREVIEW
})

test('preview bootstraps the seeded ERP without calling Django', async () => {
  const store = await createFrontendPreviewWorkspace()
  assert.equal(store.preview, true)
  assert.equal(store.account.id, 'admin')
  assert.match(store.label, /saved in this browser/)
  assert.ok(store.initial.campus.accounts.length > 100)
  assert.ok(store.initial.campus.courses.length > 0)
  assert.ok(store.initial.operations.applicants.length > 0)
  assert.ok(store.initial.evidence.length > 0)

  const subjects = await workspaceRequest('academics/subjects')
  const notices = await workspaceRequest('notices')
  const clubs = await workspaceRequest('clubs/overview')
  assert.ok(subjects.subjects.length > 0)
  assert.ok(notices.length > 0)
  assert.ok(clubs.events.length > 0)
  assert.equal(backendRequests, 0)
})

test('preview workspace edits persist in local browser storage', async () => {
  const store = await createFrontendPreviewWorkspace()
  const notice = { id: 'test-local-notice', title: 'Local preview edit', body: 'Not sent to PostgreSQL.' }
  const next = {
    ...store.initial,
    campus: { ...store.initial.campus, notices: [notice, ...store.initial.campus.notices] },
  }
  await store.save(next)
  const state = await workspaceRequest('state')
  assert.equal(state.data.campus.notices[0].id, notice.id)
  assert.ok(stored.has('wadia-standalone-erp-v1'))
  assert.equal(backendRequests, 0)
})
