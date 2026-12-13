import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import './index.css'
import App from './App.jsx'
import { queryClient } from './lib/queryClient'

if ('serviceWorker' in navigator) {
  window.addEventListener('load', async () => {
    if (import.meta.env.PROD) {
      // Offline support: cache the app shell so the UI still opens without a
      // network. Business data always comes from the API and is never cached.
      try {
        await navigator.serviceWorker.register('/sw.js')
      } catch {
        // Registration is best-effort; the app still works online.
      }
      return
    }

    // In development keep a clean slate so hot reloads are never served stale.
    const registrations = await navigator.serviceWorker.getRegistrations()
    if (registrations.length > 0) {
      await Promise.all(registrations.map((registration) => registration.unregister()))
      const cacheNames = await caches.keys()
      await Promise.all(cacheNames.map((cacheName) => caches.delete(cacheName)))
    }
  })
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
)
