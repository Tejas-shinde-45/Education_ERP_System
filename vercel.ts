const preview = process.env.VITE_FRONTEND_PREVIEW === 'true'
const rawBackendOrigin = process.env.ERP_DJANGO_ORIGIN?.trim()
let apiRewrites = []

if (!preview && rawBackendOrigin) {
  const backend = new URL(rawBackendOrigin)
  if (backend.protocol !== 'https:' || backend.username || backend.password ||
      backend.pathname !== '/' || backend.search || backend.hash) {
    throw new Error('ERP_DJANGO_ORIGIN must be the HTTPS origin of the hosted Django service.')
  }
  apiRewrites = [{ source: '/api/workspace/:path*', destination: backend.origin + '/api/workspace/:path*' }]
}

export const config = {
  installCommand: 'cd frontend && npm ci',
  buildCommand: 'cd frontend && npm run build -- --outDir ../dist/education/erp',
  outputDirectory: 'dist',
  redirects: [{ source: '/', destination: '/education/erp/', permanent: false }],
  rewrites: [...apiRewrites, { source: '/education/erp/:path*', destination: '/education/erp/index.html' }],
}
