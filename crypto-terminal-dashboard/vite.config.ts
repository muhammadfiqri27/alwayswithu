import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  // GitHub Pages serves a project site under /<repo>/, so the build needs that prefix
  // (set VITE_BASE_PATH=/alwayswithu/ in CI). Locally it stays "/".
  base: process.env.VITE_BASE_PATH || '/',
  plugins: [react()],
})
