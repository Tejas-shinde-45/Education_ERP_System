import { cohorts } from './studentOperations.js'

export const normalizePrn = value => String(value || '').trim().replace(/\s+/g, '').toUpperCase()

const labels = ['Personal details', 'Guardians', 'Address', 'Previous education', 'Review']
export const enrollmentSteps = [
  [['name', 'Full name'], ['prn', 'Permanent registration number (PRN)'], ['rollNumber', 'Roll number'], ['cohort', 'Cohort'], ['dateOfBirth', 'Date of birth', 'date'], ['phone', 'Mobile number', 'tel'], ['email', 'Email', 'email']],
  [['guardianName', 'Guardian name'], ['guardianRelation', 'Relationship'], ['guardianPhone', 'Guardian mobile', 'tel']],
  [['address', 'Address'], ['city', 'City'], ['state', 'State'], ['pincode', 'PIN code']],
  [['qualification', 'Previous qualification'], ['institution', 'Previous institution'], ['passingYear', 'Passing year', 'number']],
].map((fields, index) => ({ title: labels[index], fields }))

export function validateEnrollment(fields, step, today) {
  const required = enrollmentSteps[step]?.fields || []
  for (const [field, label] of required) if (!String(fields[field] || '').trim()) throw new Error('Enter ' + label.toLowerCase() + '.')
  const mobile = value => /^(?:\+91\s?)?[6-9]\d{9}$/.test(value)
  if (step === 0 && (!/^[A-Z0-9-]{4,30}$/.test(normalizePrn(fields.prn)) || !cohorts.includes(fields.cohort) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(fields.dateOfBirth) || fields.dateOfBirth >= today ||
    !mobile(fields.phone.trim()) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email.trim()))) {
    throw new Error('Check the PRN, date of birth, Indian mobile number, and email address.')
  }
  if (step === 1 && !mobile(fields.guardianPhone.trim())) throw new Error('Enter a valid Indian guardian mobile number.')
  if (step === 2 && !/^[1-9]\d{5}$/.test(fields.pincode.trim())) throw new Error('Enter a valid six-digit PIN code.')
  if (step === 3 && (!/^\d{4}$/.test(fields.passingYear) || Number(fields.passingYear) < 1950 || Number(fields.passingYear) > Number(today.slice(0, 4)))) {
    throw new Error('Enter a valid previous passing year.')
  }
}

export function enrollApplicant(applicant, accounts, fields, today) {
  if (applicant.status !== 'Admitted' || applicant.studentId || accounts.some(person => person.applicantId === applicant.id)) {
    throw new Error('This application is not eligible for a new enrollment.')
  }
  enrollmentSteps.forEach((_, step) => validateEnrollment(fields, step, today))
  const prn = normalizePrn(fields.prn)
  if (accounts.some(person => [person.id, person.prn].some(value => normalizePrn(value) === prn))) throw new Error('This PRN is already registered.')
  if (accounts.some(person => person.role === 'Student' && person.department === applicant.department &&
    person.cohort === fields.cohort && normalizePrn(person.rollNumber) === normalizePrn(fields.rollNumber))) throw new Error('This roll number is already used in the department cohort.')
  const profile = Object.fromEntries(enrollmentSteps.flatMap(step => step.fields).map(([name]) => [name, String(fields[name]).trim()]))
  return { ...profile, id: crypto.randomUUID(), prn, applicantId: applicant.id, department: applicant.department,
    program: applicant.programme, year: fields.cohort.split(' · ')[0], intake: applicant.term, role: 'Student', active: true, addons: [] }
}
