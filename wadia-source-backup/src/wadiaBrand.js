export const wadiaCrest = typeof window === 'undefined'
  ? new URL('./wadia-crest.png', import.meta.url)
  : new URL(import.meta.env.BASE_URL + 'images/wadia-logo.png', window.location.origin)
export const wadiaCollege = 'Wadia College of Engineering'
export const wadiaName = [
  'Modern Education Society’s',
  'Wadia College of Engineering, Pune.',
]
export const wadiaAccreditation = 'Accredited by NBA and NAAC with “A++” grade · Affiliated to SPPU, Pune · Approved by AICTE'
