import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { Soundboard } from './sound/Soundboard'
import { installDebug } from './debug'

installDebug()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {new URLSearchParams(location.search).has('soundboard') ? <Soundboard /> : <App />}
  </StrictMode>,
)
