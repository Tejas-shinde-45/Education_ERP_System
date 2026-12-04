import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

process.env.VITE_FRONTEND_PREVIEW = 'true'
const stored = new Map()
globalThis.window = {
  location: { pathname: '/education/erp/', origin: 'http://localhost' },
  history: { pushState() {} },
  addEventListener() {},
  removeEventListener() {},
  localStorage: {
    getItem: key => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, value),
    removeItem: key => stored.delete(key),
  },
}
globalThis.localStorage = window.localStorage

const vite = await createServer({
  configFile: 'vite.config.mjs',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false },
})
const services = await vite.ssrLoadModule('/src/educationServices.js')
const { default: App, navItems, pageLabels, pageFromLocation, pageUrl } = await vite.ssrLoadModule('/src/App.jsx')
const { moduleDirectory, registerModules, parentTeacherPages, parentTeacherAssignmentPage } = await vite.ssrLoadModule('/src/moduleDirectory.js')
const { NoticeNotifications, StudentNotice } = await vite.ssrLoadModule('/src/StudentServices.jsx')
const store = await services.createFrontendPreviewWorkspace()

test('notice cards lighten when opened and remain on the dashboard while active', () => {
  const account = store.demoAccounts.find(person => person.role === 'Student')
  const feed = { data: [
    { id: 'regular', priority: 'Pinned', title: 'Regular notice', read: true },
    { id: 'urgent', priority: 'Urgent', title: 'Urgent notice', read: false },
  ] }
  const markup = renderToStaticMarkup(React.createElement(NoticeNotifications, { account, feed }))
  assert.match(markup, /1 unread notice/)
  assert.match(markup, /data-priority="urgent" data-opened="false".*Urgent notice.*data-priority="normal" data-opened="true".*Regular notice/)
  const dashboard = feed => renderToStaticMarkup(React.createElement(StudentNotice, { account, feed }))
  assert.match(dashboard(feed), /id="student-notices".*Urgent notice/)
  assert.doesNotMatch(dashboard(feed), /Regular notice|Updates &amp; notices/)
  assert.match(dashboard({ data: [feed.data[0]] }), /notice-tile-compact.*data-opened="true".*Regular notice/)
  assert.doesNotMatch(dashboard(feed), /Mark acknowledged/)
  assert.equal(dashboard({ data: [] }), '')
})

after(async () => {
  await vite.close()
  delete globalThis.window
  delete globalThis.localStorage
  delete process.env.VITE_FRONTEND_PREVIEW
})

test('preview sidebar contains the implemented ERP modules', () => {
  window.location.pathname = '/education/erp/'
  const markup = renderToStaticMarkup(React.createElement(App, { store }))
  for (const { label } of navItems.filter(item => item.label !== 'Profile change requests')) {
    assert.ok(markup.includes(label.replaceAll('&', '&amp;')), `Missing sidebar module: ${label}`)
  }
  assert.ok(!markup.includes('Profile change requests'))
  assert.ok(markup.includes('Reports &amp; analytics'))
  assert.ok(markup.includes('Settings'))
})

test('every implemented module has a direct route that resolves on refresh', () => {
  assert.equal(pageLabels.length, navItems.length + parentTeacherPages.length + 3)
  for (const label of pageLabels) {
    window.location.pathname = pageUrl(label)
    assert.equal(pageFromLocation(), label, `Route did not resolve for ${label}`)
    const markup = renderToStaticMarkup(React.createElement(App, { store }))
    assert.ok(markup.includes(`<b>${label.replaceAll('&', '&amp;')}</b>`), `Page did not render for ${label}`)
  }
})

test('Parent-Teacher groups the four workflows and keeps the profile request permission', () => {
  window.location.pathname = pageUrl('Parent-Teacher')
  const account = store.demoAccounts.find(person => person.role === 'Faculty' && person.addons.includes('Parent-Teacher'))
  assert.ok(account, 'Expected a Parent-Teacher demo account')
  const render = selected => renderToStaticMarkup(React.createElement(App, { store: { ...store, account: selected } }))
  const markup = render(account)
  const sidebar = markup.match(/aria-label="Primary navigation"[^>]*>(.*?)<\/nav>/)?.[1]
  const sections = markup.match(/aria-label="Parent-Teacher sections"[^>]*>(.*?)<\/nav>/)?.[1]
  for (const label of parentTeacherPages) {
    const escaped = label.replaceAll('&', '&amp;')
    assert.ok(!sidebar.includes(escaped))
    assert.equal(sections.includes(escaped), label !== parentTeacherAssignmentPage)
  }
  assert.match(sidebar, /Parent-Teacher/)
  assert.ok(!render(store.account).match(/aria-label="Parent-Teacher sections"[^>]*>(.*?)<\/nav>/)?.[1].includes('Profile change requests'))
  assert.match(render(store.account), /Parent-Teacher sections.*Assign Parent-Teachers/)
  window.location.pathname = pageUrl(parentTeacherAssignmentPage)
  assert.match(render(account), /This section is unavailable for your account/)
  assert.match(render(store.account), /Students to assign|Choose a Parent-Teacher/)
  window.location.pathname = '/education/erp/student-clubs/'
  assert.equal(pageFromLocation(), 'Student clubs')
})

test('My Profile is separate from scrollable navigation and preserves the old URL', () => {
  const account = store.demoAccounts.find(person => person.role === 'Student')
  window.location.pathname = '/education/erp/student-profile/'
  assert.equal(pageFromLocation(), 'My Profile')
  const markup = renderToStaticMarkup(React.createElement(App, { store: { ...store, account } }))
  assert.match(markup, /<\/nav><div class="sidebar-bottom">.*class="sidebar-profile"/)
  assert.match(markup, /<details class="floating-demo">/)
})

test('Settings inventory covers every workspace and academic register', () => {
  assert.deepEqual(moduleDirectory.map(item => item.name).sort(), [...pageLabels].sort())
  const registerSection = moduleDirectory.find(item => item.name === 'Academic modules')
  assert.deepEqual(registerSection.sections.map(item => item.target), registerModules.map(item => item.id))
  assert.ok(registerSection.sections.every(item => item.nba?.length), 'A register needs an NBA evidence mapping')
  window.location.pathname = pageUrl('Settings')
  const markup = renderToStaticMarkup(React.createElement(App, { store }))
  assert.match(markup, /ERP Module Overview/)
  assert.match(markup, /<details class="panel module-overview" id="module-overview" /)
  assert.match(markup, /Export module overview/)
  assert.match(markup, /href="\/completions"/)
  assert.ok(markup.includes('section=Semester%20results'))
})

test('completions is a separate Settings route', () => {
  window.location.pathname = '/completions'
  assert.equal(pageUrl('Module completions'), '/completions')
  assert.equal(pageFromLocation(), 'Module completions')
  const markup = renderToStaticMarkup(React.createElement(App, { store }))
  assert.match(markup, /Module checklist/)
  assert.match(markup, /Connect to the Django workspace/)
})
