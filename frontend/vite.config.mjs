import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

function schemaPage() {
  function mount(server) {
    server.middlewares.use((request, _response, next) => {
      if (request.url?.split('?')[0] === '/admin/settings/database-schema') {
        request.url = server.config.base
      }
      next()
    })
  }
  return { name: 'erp-schema-page', configureServer: mount, configurePreviewServer: mount }
}

export default defineConfig({
  base: '/education/erp/',
  plugins: [schemaPage(), react(), tailwindcss()],
  server: { proxy: { '/api': { target: process.env.DJANGO_API_URL || 'http://127.0.0.1:8012' } } },
  preview: { proxy: { '/api': { target: process.env.DJANGO_API_URL || 'http://127.0.0.1:8012' } } },
})
