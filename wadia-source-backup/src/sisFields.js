export const identityFields = [
  'Full name',
  'Roll number',
  'PRN',
  'University eligibility number',
  'ABC ID',
  'Institutional email',
  'Personal email',
  'Mobile number',
  'Program / branch',
  'Department',
  'Admission year',
  'Current year',
  'Semester',
  'Division',
  'Lab sub-batch',
  'Admission quota',
  'Residential status',
]
export const contactFields = ['Personal email', 'Mobile number']
export const familyFields = [
  ...['Father', 'Mother', 'Local guardian'].flatMap((who) =>
    ['name', 'occupation', 'mobile', 'email'].map((key) => who + ' ' + key),
  ),
  'Permanent address',
  'Correspondence address',
  'Emergency contact priority',
]
export const healthFields = [
  'Blood group',
  'Height (cm)',
  'Weight (kg)',
  'Known allergies',
  'Chronic conditions',
  'Regular medications',
  'PwD status',
  'Health insurance policy',
  'Emergency medical notes',
]
export const careerFields = ['GitHub', 'LinkedIn', 'Portfolio', 'LeetCode', 'Codeforces', 'Career pathway']
export const achievementFields = ['Title', 'Category', 'Level', 'Date', 'Rank / position', 'Issuing authority']
export const choices = {
  'Current year': ['FE', 'SE', 'TE', 'BE'],
  Semester: ['1', '2', '3', '4', '5', '6', '7', '8'],
  'Admission quota': ['CAP', 'Management', 'EWS', 'TFWS', 'Lateral Entry', 'Other'],
  'Residential status': ['Day Scholar', 'Hosteller'],
  'Emergency contact priority': ['Father', 'Mother', 'Local guardian'],
  'PwD status': ['Yes', 'No', 'Prefer not to disclose'],
  'Career pathway': ['Higher Studies', 'Placement', 'Entrepreneurship'],
  'Blood group': ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'],
  Category: [
    'Hackathon',
    'Coding contest',
    'Sports',
    'Cultural award',
    'Research publication',
    'Patent',
    'NPTEL',
    'Coursera',
    'Cloud certification',
    'Other certification',
  ],
  Level: ['College', 'State', 'National', 'International'],
}
export function baseIdentity(p) {
  const year = p.year || p.cohort?.split(' · ')[0] || ''
  return {
    'Full name': p.name,
    'Roll number': p.rollNumber,
    PRN: p.prn,
    'Institutional email': p.institutionalEmail,
    'Personal email': p.email,
    'Mobile number': p.phone,
    'Program / branch': p.program,
    Department: p.department,
    'Current year': { 'Year 1': 'FE', 'Year 2': 'SE', 'Year 3': 'TE', 'Year 4': 'BE' }[year] || year,
    Division: p.division || p.cohort?.split(' · ')[1],
    'Lab sub-batch': p.batch,
  }
}
