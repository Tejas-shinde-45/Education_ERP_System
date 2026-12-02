const API_BASE = import.meta.env.VITE_API_BASE_URL

const routes = {
  'Students & Admissions': 'students/',
  'Faculty & HR': 'faculty/',
  Academics: 'class-sessions/',
  Finance: 'invoices/',
  Examinations: 'results/',
}

async function request(path, options = {}) {
  if (!API_BASE) throw new Error('The standalone demo uses mock data')
  const response = await fetch(`${API_BASE}/${path}`, {
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...options.headers },
    ...options,
  })
  if (!response.ok) throw new Error(`API request failed (${response.status})`)
  return response.json()
}

export async function getDashboardSummary() {
  return request('dashboard/summary/')
}

export async function getWorkspaceRecords(workspace) {
  const route = routes[workspace]
  if (!route) return []
  const payload = await request(route)
  return Array.isArray(payload) ? payload : payload.results || []
}
