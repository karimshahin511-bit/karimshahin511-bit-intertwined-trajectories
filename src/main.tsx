import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter-tight'
import './index.css'
import App from './App.tsx'
import { Soundboard } from './sound/Soundboard'
import { installDebug } from './debug'

installDebug()

// Installable app: offline cache for the built site. Not in development, and not under automated tests (the
// cache would serve tests an earlier build).
if (import.meta.env.PROD && 'serviceWorker' in navigator && !navigator.webdriver) {
  addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {})
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {new URLSearchParams(location.search).has('soundboard') ? <Soundboard /> : <App />}
  </StrictMode>,
)
