import axios from 'axios'

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
})

export function getErrorMessage(error) {
  return error.response?.data?.error || 'A network error occurred. Please try again.'
}
