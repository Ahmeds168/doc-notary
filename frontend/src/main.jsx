import './visitAlert.js'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import { Analytics } from '@vercel/analytics/react'
import { applyNoTrackParam, skipIfNoTrack } from './lib/noTrack.js'

applyNoTrackParam()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
    <Analytics beforeSend={skipIfNoTrack} />
  </StrictMode>,
)
