import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

function workspacePages() {
  function mount(server) {
    server.middlewares.use((request, _response, next) => {
      const path = request.url?.split('?')[0].replace(/\/$/, '')
      if (['/admin/settings/database-schema', '/completions'].includes(path)) {
        request.url = server.config.base
      }
      next()
    })
  }
  return { name: 'erp-workspace-pages', configureServer: mount, configurePreviewServer: mount }
}

export default defineConfig({
  base: '/education/erp/',
  plugins: [workspacePages(), react(), tailwindcss()],
  server: { proxy: { '/api': { target: process.env.DJANGO_API_URL || 'http://127.0.0.1:8012' } } },
  preview: { proxy: { '/api': { target: process.env.DJANGO_API_URL || 'http://127.0.0.1:8012' } } },
})
