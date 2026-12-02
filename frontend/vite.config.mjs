import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  base: '/education/erp/',
  plugins: [react(), tailwindcss()],
  server: { proxy: { '/api': { target: process.env.DJANGO_API_URL || 'http://127.0.0.1:8012' } } },
  preview: { proxy: { '/api': { target: process.env.DJANGO_API_URL || 'http://127.0.0.1:8012' } } },
})
