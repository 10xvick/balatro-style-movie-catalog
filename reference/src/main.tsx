import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { initDeviceClasses } from './services/nativeBridge'
import { fetchRemoteServerConfigs } from './api/servers'

initDeviceClasses()
fetchRemoteServerConfigs().catch(() => {})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
