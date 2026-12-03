const campusDate = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
})

export function campusDateInput(now = new Date()) {
  const parts = Object.fromEntries(campusDate.formatToParts(now).map(({ type, value }) => [type, value]))
  return [parts.year, parts.month, parts.day].join('-')
}

export function noticeExpiryTime(expiresOn) {
  if (!expiresOn) return Infinity
  // The selected calendar day is inclusive in the campus time zone.
  return Date.parse(expiresOn + 'T00:00:00+05:30') + 24 * 60 * 60 * 1000
}

export function validNoticeExpiry(expiresOn, today = campusDateInput()) {
  if (!expiresOn) return true
  const expiry = noticeExpiryTime(expiresOn)
  return Number.isFinite(expiry) && expiresOn >= today && campusDateInput(new Date(expiry - 1)) === expiresOn
}
