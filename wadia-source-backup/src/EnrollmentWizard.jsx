import { useState } from 'react'
import { Panel } from './AcademicWorkspace'
import { Action, Field, today } from './OperationsUI'
import { enrollmentSteps, validateEnrollment } from './studentEnrollment'
import { cohorts } from './studentOperations'

export default function EnrollmentWizard({ applicant, saveDraft, enroll, close }) {
  const [draft, setDraft] = useState(() => ({ name: applicant.name, ...applicant.onboarding?.draft }))
  const [step, setStep] = useState(() => Math.min(4, Math.max(0, applicant.onboarding?.step || 0)))
  const [message, setMessage] = useState('')
  const date = today()
  const save = (position, status) => {
    saveDraft(applicant, draft, position)
    setMessage(status)
  }
  return <Panel title="Student onboarding" subtitle={applicant.programme + ' · ' + applicant.term}>
    <ol className="enrollment-steps" aria-label="Enrollment progress">
      {[...enrollmentSteps.map(item => item.title), 'Review'].map((label, index) =>
        <li key={label} aria-current={index === step ? 'step' : undefined}>{index + 1}. {label}</li>)}
    </ol>
    <form className="academic-form" onSubmit={event => {
      event.preventDefault()
      try {
        if (step === 4) enroll(applicant, draft, date)
        else {
          validateEnrollment(draft, step, date)
          save(step + 1, '')
          setStep(step + 1)
        }
      } catch (error) { setMessage(error.message) }
    }}>
      {step < 4 ? <div className="form-grid">{enrollmentSteps[step].fields.map(([name, label, type]) =>
        <Field key={name} name={name} label={label} type={type} max={name === 'dateOfBirth' ? date : undefined}
          choices={name === 'cohort' ? [[ '', 'Choose cohort' ], ...cohorts] : undefined}
          value={draft[name] || ''} maxLength={name === 'address' ? 200 : 120}
          onChange={event => setDraft(previous => ({ ...previous, [name]: event.target.value }))}/>)}</div>
        : <dl className="enrollment-review">{enrollmentSteps.flatMap(item => item.fields).map(([name, label]) =>
          <div key={name}><dt>{label}</dt><dd>{draft[name] || '—'}</dd></div>)}</dl>}
      {message && <p role="status" className="academic-message">{message}</p>}
      <div className="form-actions campus-actions">
        <Action onClick={close}>Close</Action>
        {step > 0 && <Action onClick={() => { setStep(step - 1); setMessage('') }}>Back</Action>}
        <Action onClick={() => save(step, 'Draft saved. You can resume from Admissions decisions.')}>Save draft</Action>
        <button className="button button-primary" type="submit">{step === 4 ? 'Confirm enrollment' : 'Continue'}</button>
      </div>
    </form>
  </Panel>
}
