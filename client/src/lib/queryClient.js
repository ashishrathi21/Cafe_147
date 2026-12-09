import { QueryClient } from '@tanstack/react-query'

const API_QUERY_KEY = ['api-response']
let apiDataRevision = 0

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

export function advanceApiDataRevision(clearCache = false) {
  apiDataRevision += 1
  if (clearCache) queryClient.clear()
}
