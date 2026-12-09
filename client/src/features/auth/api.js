import axios from 'axios'
import { advanceApiDataRevision, getApiQueryKey, queryClient } from '../../lib/queryClient'

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
})

const axiosGet = api.get.bind(api)
api.get = (url, config = {}) => {
  const requestConfig = config || {}
  if (requestConfig.responseType && requestConfig.responseType !== 'json') {
    return axiosGet(url, requestConfig)
  }

  return queryClient.fetchQuery({
    queryKey: getApiQueryKey(url, requestConfig),
    queryFn: ({ signal }) => axiosGet(url, { ...requestConfig, signal }),
    staleTime: 5_000,
    gcTime: 60_000,
    retry: 0,
    structuralSharing: false,
  })
}

for (const method of ['post', 'put', 'patch', 'delete']) {
  const axiosRequest = api[method].bind(api)
  api[method] = (...args) => axiosRequest(...args).then((response) => {
    const url = args[0]?.split('?')[0]
    advanceApiDataRevision(url === '/auth/login' || url === '/auth/logout')
    return response
  })
}

export function getErrorMessage(error) {
  return error.response?.data?.error || 'A network error occurred. Please try again.'
}
