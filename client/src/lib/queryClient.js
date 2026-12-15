import { QueryClient } from '@tanstack/react-query'

const API_QUERY_KEY = ['api-response']
let apiDataRevision = 0
const revisionListeners = new Set()

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5_000,
      gcTime: 60_000,
      retry: 0,
      refetchOnWindowFocus: false,
      structuralSharing: false,
    },
  },
})

export function getApiQueryKey(url, config = {}) {
  return [
    ...API_QUERY_KEY,
    apiDataRevision,
    url,
    config.params ?? null,
    config.responseType ?? 'json',
  ]
}

// Components subscribe here so they refresh the moment data changes — whether
// the change came from this client (local mutation) or another client (socket
// echo). Without this, the mutating screen would only refresh on its next poll.
export function subscribeApiDataRevision(listener) {
  revisionListeners.add(listener)
  return () => {
    revisionListeners.delete(listener)
  }
}

export function advanceApiDataRevision(clearCache = false) {
  apiDataRevision += 1
  if (clearCache) queryClient.clear()
  for (const listener of revisionListeners) {
    try {
      listener()
    } catch {
      // A single failing listener must not block the others.
    }
  }
}
