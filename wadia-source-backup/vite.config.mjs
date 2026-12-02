import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import educationServices from './server/plugin.mjs'

export default defineConfig({
  base: '/education/erp/',
  plugins: [educationServices(), react(), tailwindcss()],
  build: { outDir: '../../dist/education/erp', emptyOutDir: false },
})
