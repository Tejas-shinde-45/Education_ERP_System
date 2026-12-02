export async function service(account, path, body) {
  const response = await fetch('/education/erp/services/' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', 'X-ERP-Demo': '1', 'X-Demo-Account': account.id },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw new Error('The Education ERP local service is unavailable.')
  const result = await response.json()
  if (!response.ok) throw new Error(result.error || 'Could not complete the request.')
  return result
}
export function bootstrap(data) {
  return service({ id: '' }, 'bootstrap', {
    accounts: data.campus.accounts,
    mentors: data.campus.mentors,
    courses: data.campus.courses,
    clubs: data.campus.clubs || [],
    events: data.registers['activities-approvals'] || [],
  })
}
export async function upload(file) {
  if (!file?.size) return undefined
  if (file.size > 3 * 1024 * 1024) throw new Error('Choose a file up to 3 MB.')
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Unable to read file.'))
    reader.onload = () => resolve({ name: file.name, base64: reader.result.split(',')[1] })
    reader.readAsDataURL(file)
  })
}
