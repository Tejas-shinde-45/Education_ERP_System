import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import { loadAcademicData, saveAcademicData } from './academicData'
import { upgradeEducation } from './educationMigration'
import { seedCampusScale } from './educationSeed'
import { openEducationSql } from './educationSql'
import './styles.css'
import './enhancements.css'
import './readability.css'
import './wadia.css'

const root = createRoot(document.getElementById('root'))
const localSql = (import.meta.env.VITE_EDUCATION_DATA_MODE || (import.meta.env.DEV ? 'sqlite' : 'mock')) === 'sqlite'
const migrate = seed => seedCampusScale(upgradeEducation(seed))

async function start() {
  root.render(<p role="status">Opening the Education ERP demo…</p>)
  try {
    const store = localSql ? await openEducationSql(loadAcademicData, migrate)
      : { initial: migrate(loadAcademicData()), save: saveAcademicData, label: 'Mock data' }
    root.render(<React.StrictMode><App store={store} /></React.StrictMode>)
  } catch (error) {
    root.render(<main className="page-content"><h1>Education ERP could not open</h1><p role="alert">{error.message}</p>
      <p>Reload the page to retry opening browser storage.</p></main>)
  }
}

start()
