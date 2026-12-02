import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  base: '/education/erp/',
  plugins: [react(), tailwindcss()],
  build: { outDir: '../../dist/education/erp', emptyOutDir: false },
})
