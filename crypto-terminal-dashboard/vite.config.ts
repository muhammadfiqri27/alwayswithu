import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  // GitHub Pages serves a project site under /<repo>/, so the build needs that prefix
  // (set VITE_BASE_PATH=/alwayswithu/ in CI). Locally it stays "/".
  base: process.env.VITE_BASE_PATH || '/',
  plugins: [react()],
  // sockjs-client (used by the STOMP realtime client) assumes a Node-like
  // `global` object. Vite doesn't polyfill Node globals by default, so map it
  // to `globalThis` for the browser build.
  define: {
    global: 'globalThis',
  },
})
