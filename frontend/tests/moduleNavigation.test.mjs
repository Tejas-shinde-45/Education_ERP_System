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
const { moduleDirectory, registerModules } = await vite.ssrLoadModule('/src/moduleDirectory.js')
const store = await services.createFrontendPreviewWorkspace()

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
  assert.equal(pageLabels.length, navItems.length + 3)
  for (const label of pageLabels) {
    window.location.pathname = pageUrl(label)
    assert.equal(pageFromLocation(), label, `Route did not resolve for ${label}`)
    const markup = renderToStaticMarkup(React.createElement(App, { store }))
    assert.ok(markup.includes(`<b>${label.replaceAll('&', '&amp;')}</b>`), `Page did not render for ${label}`)
  }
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
