const raw = process.env.ERP_DJANGO_ORIGIN?.trim()
let apiRewrite = []
if (raw) {
  const backend = new URL(raw)
  if (backend.protocol !== 'https:' || backend.username || backend.password ||
      backend.pathname !== '/' || backend.search || backend.hash) {
    throw new Error('ERP_DJANGO_ORIGIN must be the HTTPS origin of the hosted Django service.')
  }
  apiRewrite = [
    { source: '/api/workspace/:path*', destination: backend.origin + '/api/workspace/:path*' },
    { source: '/api/admin/system/schema', destination: backend.origin + '/api/admin/system/schema' },
  ]
}
export const config = {
  installCommand: 'cd frontend && npm ci',
  buildCommand: 'cd frontend && node ./node_modules/vite/bin/vite.js build --outDir ../dist/education/erp',
  outputDirectory: 'dist',
  redirects: [{ source: '/', destination: '/education/erp/', permanent: false }],
  rewrites: [...apiRewrite,
    { source: '/completions', destination: '/education/erp/index.html' },
    { source: '/admin/settings/database-schema', destination: '/education/erp/index.html' },
    { source: '/education/erp/(.*)', destination: '/education/erp/index.html' }],
}
