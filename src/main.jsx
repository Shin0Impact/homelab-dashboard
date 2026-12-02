import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { Provider } from 'react-redux'
import { store } from './store'
import '@fontsource/barlow/400.css'
import '@fontsource/barlow/500.css'
import '@fontsource/barlow/600.css'
import '@fontsource/barlow-condensed/500.css'
import '@fontsource/barlow-condensed/600.css'
import './index.css'
import App from './App.jsx'
import { ErrorBoundary, reloadOnce } from './components/ErrorBoundary.jsx'

// Vite fires this when a lazy page chunk from an older build is gone after an update.
window.addEventListener('vite:preloadError', (e) => { e.preventDefault(); reloadOnce() })

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Provider store={store}>
      <BrowserRouter>
        <ErrorBoundary full>
          <App />
        </ErrorBoundary>
      </BrowserRouter>
    </Provider>
  </StrictMode>,
)
// Lets the app be installed and receive push notifications. Only works on
// https (or localhost); on plain http this is skipped.
if ("serviceWorker" in navigator && window.isSecureContext && import.meta.env.VITE_DEMO_MODE !== "true") {
  window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}))
}
