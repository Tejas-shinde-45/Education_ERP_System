import React, { useEffect, useState } from 'react'
import { hydrateRoot } from 'react-dom/client'
import App from './App.jsx'
import { openWorkspace, workspaceRequest } from './educationServices'
import { WadiaPageLoader } from './WadiaLoaders'
import './styles.css'
import './enhancements.css'
import './readability.css'
import './wadia.css'

function Startup() {
  const [store, setStore] = useState(null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    workspaceRequest('session')
      .then(async data => { if (data.account) setStore(await openWorkspace(data.account)) })
      .catch(failure => setError(failure.message))
      .finally(() => setReady(true))
  }, [])

  if (!ready || busy) return <WadiaPageLoader message={ready ? 'Verifying credentials' : 'Opening College ERP'} />
  if (store) return <React.StrictMode><App store={store} /></React.StrictMode>
  return <main className="page-content">
    <section className="panel" style={{ width: 'min(100%, 28rem)', margin: '3rem auto', padding: '1.5rem' }}>
      <img src={import.meta.env.BASE_URL + 'images/wadia-logo.png'} width="64" height="64" alt="MES Wadia College crest" />
      <h1>MES Wadia College ERP</h1>
      <form className="academic-form" onSubmit={async event => {
        event.preventDefault()
        const form = new FormData(event.currentTarget)
        setError('')
        setBusy(true)
        try {
          const { account } = await workspaceRequest('session', Object.fromEntries(form))
          setStore(await openWorkspace(account))
        } catch (failure) { setError(failure.message) }
        finally { setBusy(false) }
      }}>
        <label className="form-field">Account ID<input name="username" required autoComplete="username" /></label>
        <label className="form-field">Password<input name="password" required type="password" autoComplete="current-password" /></label>
        {error && <p role="alert">{error}</p>}
        <button className="button button-primary">Sign in</button>
      </form>
    </section>
  </main>
}

hydrateRoot(document.getElementById('root'), <Startup />)
