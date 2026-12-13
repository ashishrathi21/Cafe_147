import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, getErrorMessage } from './api'
import { AuthContext } from './AuthContext'

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const refreshUser = useCallback(async () => {
    const response = await api.get('/auth/me')
    setUser(response.data.user)
  }, [])

  useEffect(() => {
    let active = true
    api.get('/auth/me')
      .then(({ data }) => {
        if (active) setUser(data.user)
      })
      .catch((requestError) => {
        if (!active) return
        if (requestError.response?.status !== 401) {
          setError(getErrorMessage(requestError))
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  const login = useCallback(async (credentials) => {
    const { data } = await api.post('/auth/login', credentials)
    // Accounts with 2FA return a challenge instead of a session; the login
    // screen renders the code step and calls completeTwoFactorLogin.
    if (data.user) {
      setUser(data.user)
      setError('')
    }
    return data
  }, [])

  const completeTwoFactorLogin = useCallback(async ({ challengeToken, code }) => {
    const { data } = await api.post('/auth/login/2fa', { challengeToken, code })
    setUser(data.user)
    setError('')
    return data
  }, [])

  const logout = useCallback(async () => {
    await api.post('/auth/logout')
    setUser(null)
  }, [])

  // Drop back to the login screen when the session expires mid-use.
  useEffect(() => {
    const handleUnauthorized = () => setUser(null)
    window.addEventListener('cafe147:unauthorized', handleUnauthorized)
    return () => {
      window.removeEventListener('cafe147:unauthorized', handleUnauthorized)
    }
  }, [])

  const value = useMemo(
    () => ({ user, loading, error, login, completeTwoFactorLogin, logout, refreshUser }),
    [user, loading, error, login, completeTwoFactorLogin, logout, refreshUser],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
