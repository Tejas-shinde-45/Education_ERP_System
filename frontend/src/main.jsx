import React, { useEffect, useState } from 'react'
import { hydrateRoot } from 'react-dom/client'
import App from './App.jsx'
import { createFrontendPreviewWorkspace, openWorkspace, workspaceRequest } from './educationServices'
import { frontendPreview } from './previewConfig'
import { createSampleAcademicData } from './academicData'
import { upgradeEducation } from './educationMigration'
import { seedCampusScale } from './educationSeed'
import { WadiaPageLoader } from './WadiaLoaders'
import './styles.css'
import './enhancements.css'
import './readability.css'
import './wadia.css'
import './dark-theme.css'

async function workspaceForSession(session, options) {
  let { account, demoAccounts, canInspectSchema } = session
  if (session.demoMode && !demoAccounts.some(item => item.id === account?.id)) {
    const initial = demoAccounts.find(item => item.id === 'admin') || demoAccounts[0]
    if (!initial) throw new Error('No demo accounts are available. Initialize the test database.')
    const selected = await workspaceRequest('session', { demoAccount: initial.id }, options)
    account = selected.account
    demoAccounts = selected.demoAccounts
    canInspectSchema = selected.canInspectSchema
  }
  return account ? { ...await openWorkspace(account, options), demoAccounts, canInspectSchema } : null
}

function Startup() {
  const [store, setStore] = useState(null)
  const [ready, setReady] = useState(false)
  const [session, setSession] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    const startedAt = Date.now()
    let readyTimer
    const finishStartup = () => {
      const remaining = Math.max(0, 800 - (Date.now() - startedAt))
      readyTimer = window.setTimeout(() => {
        if (!cancelled) setReady(true)
      }, remaining)
    }
    if (frontendPreview) {
      createFrontendPreviewWorkspace()
        .then(setStore)
        .catch(failure => setError(failure.message))
        .finally(finishStartup)
      return () => { cancelled = true; window.clearTimeout(readyTimer) }
    }
    const options = { signal: AbortSignal.timeout(5000) }
    workspaceRequest('session', undefined, options)
      .then(async current => {
        if (!Array.isArray(current?.demoAccounts) || typeof current.demoMode !== 'boolean') {
          throw new Error('The ERP API did not return a valid session.')
        }
        setSession(current)
        setStore(await workspaceForSession(current, options))
      })
      .catch(() => {
        const initial = seedCampusScale(upgradeEducation(createSampleAcademicData()))
        setStore({ initial, account: initial.campus.accounts[0], label: 'Read-only preview', readOnly: true })
      })
      .finally(finishStartup)
    return () => { cancelled = true; window.clearTimeout(readyTimer) }
  }, [])

  if (!ready || busy) return <WadiaPageLoader />
  if (store) return <React.StrictMode><App store={store} /></React.StrictMode>
  return <main className="page-content">
    <section className="panel" style={{ width: 'min(100%, 28rem)', margin: '3rem auto', padding: '1.5rem' }}>
      <img src={import.meta.env.BASE_URL + 'images/wadia-logo.png'} width="64" height="64" alt="MES Wadia College crest" />
      <h1>MES Wadia College ERP</h1>
      {!session || session.demoMode ? <>
        {error && <p role="alert">{error}</p>}
        <button className="button button-outline" onClick={() => window.location.reload()}>Retry</button>
      </> : <form className="academic-form" onSubmit={async event => {
        event.preventDefault()
        const form = new FormData(event.currentTarget)
        setError('')
        setBusy(true)
        try {
          const current = await workspaceRequest('session', Object.fromEntries(form))
          setSession(current)
          setStore(await workspaceForSession(current))
        } catch (failure) { setError(failure.message) }
        finally { setBusy(false) }
      }}>
        <label className="form-field">Account ID<input name="username" required autoComplete="username" /></label>
        <label className="form-field">Password<input name="password" required type="password" autoComplete="current-password" /></label>
        {error && <p role="alert">{error}</p>}
        <button className="button button-primary">Sign in</button>
      </form>}
    </section>
  </main>
}

hydrateRoot(document.getElementById('root'), <Startup />)
