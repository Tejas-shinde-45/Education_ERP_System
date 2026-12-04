export const NAVIGATION_LABELS = [
  'Overview',
  'Manage notices',
  'Student profile',
  'Activities audit log',
  'Students & Admissions',
  'Admissions decisions',
  'Faculty & HR',
  'Academics',
  'Timetable',
  'Finance',
  'Examinations',
  'Mentoring & student support',
  'Activities & approvals',
  'Student clubs',
  'Academic modules',
  'NBA SAR Center',
  'Users & audit',
]

export const PAGE_CONTENT_LABELS = new Set([
  ...NAVIGATION_LABELS,
  'Reports & analytics',
  'Settings',
])

export const REPORTED_NAVIGATION_LABELS = [
  'Student profile',
  'Activities & approvals',
  'Activities audit log',
  'Academics',
]

export function navigationAllowed(label, account) {
  const admin = ['Super Admin', 'System Admin'].includes(account?.role)
  const addons = account?.addons || []
  const campusPages = ['Academics', 'Examinations', 'Mentoring & student support', 'Activities & approvals', 'Users & audit']
  return admin || label === 'Overview' || label === 'Academic modules' ||
    (label === 'Manage notices' && ['Super Admin', 'Faculty'].includes(account?.role)) ||
    (label === 'Student profile' && account?.role === 'Student') ||
    (campusPages.includes(label) && label !== 'Users & audit') ||
    (label === 'Timetable' && ['Student', 'Faculty'].includes(account?.role)) ||
    (label === 'Student clubs' && ['Student', 'Faculty'].includes(account?.role)) ||
    (addons.includes('HOD') && ['Timetable', 'NBA SAR Center', 'Reports & analytics'].includes(label))
}

export function missingPageLabels(labels = NAVIGATION_LABELS) {
  return labels.filter((label) => !PAGE_CONTENT_LABELS.has(label))
}
