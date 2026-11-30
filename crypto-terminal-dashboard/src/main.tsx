import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { watchForNewBuild } from './utils/updateCheck'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// PWA: the service worker (public/sw.js) only caches the app shell, never API data or the login
// token. Registration is best-effort: the dashboard works the same without it.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {
      /* unsupported or blocked: no install prompt, nothing else changes */
    })
    watchForNewBuild(import.meta.env.BASE_URL)
  })
}
