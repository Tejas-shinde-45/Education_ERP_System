import React, { useEffect, useState } from 'react'
import { hydrateRoot } from 'react-dom/client'
import App from './App.jsx'
import { bootstrap } from './educationServices'
import { loadAcademicData, saveAcademicData } from './academicData'
import { upgradeEducation } from './educationMigration'
import { seedCampusScale } from './educationSeed'
import { openEducationSql } from './educationSql'
import { WadiaPageLoader } from './WadiaLoaders'
import './styles.css'
import './enhancements.css'
import './readability.css'
import './wadia.css'

const localSql = (import.meta.env.VITE_EDUCATION_DATA_MODE || (import.meta.env.DEV ? 'sqlite' : 'mock')) === 'sqlite'
const migrate = (seed) => seedCampusScale(upgradeEducation(seed))

async function openWorkspace() {
  const store = localSql
    ? await openEducationSql(loadAcademicData, migrate)
    : { initial: migrate(loadAcademicData()), save: saveAcademicData, label: 'Mock data' }
  try {
    const snapshot = await bootstrap(store.initial)
    store.initial = {
      ...store.initial,
      registers: { ...store.initial.registers, 'activities-approvals': snapshot.events },
    }
  } catch (failure) {
    store.serviceError = failure.message
  }
  return store
}

function Startup() {
  const [store, setStore] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    openWorkspace().then(setStore, setError)
  }, [])

  if (error)
    return (
      <main className="page-content">
        <h1>Education ERP could not open</h1>
        <p role="alert">{error.message}</p>
        <button className="button button-primary" onClick={() => window.location.reload()}>
          Retry
        </button>
      </main>
    )
  if (!store) return <WadiaPageLoader />
  return (
    <React.StrictMode>
      <App store={store} />
    </React.StrictMode>
  )
}

hydrateRoot(document.getElementById('root'), <Startup />)
