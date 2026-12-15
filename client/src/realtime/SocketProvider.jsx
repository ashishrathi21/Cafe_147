import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { io } from 'socket.io-client'
import { toast } from '../lib/toast'
import { useAuth } from '../features/auth/AuthContext'
import { advanceApiDataRevision, subscribeApiDataRevision } from '../lib/queryClient'
import { formatCurrency } from '../lib/format'

const SocketContext = createContext({ revision: 0, socket: null })

// eslint-disable-next-line react-refresh/only-export-components
export function useRealtime() {
  return useContext(SocketContext)
}

const API_URL = import.meta.env.VITE_API_URL
const SOCKET_URL =
  import.meta.env.VITE_SOCKET_URL ||
  (API_URL && /^https?:\/\//.test(API_URL)
    ? API_URL.replace(/\/api\/?$/, '')
    : undefined)

const STATUS_LABELS = {
  PENDING: 'New order',
  PREPARING: 'Preparing',
  READY: 'Ready to serve',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
}

export function SocketProvider({ children }) {
  const { user } = useAuth()
  const [revision, setRevision] = useState(0)
  const [socket, setSocket] = useState(null)
  const socketRef = useRef(null)

  // Every advanceApiDataRevision() — from a local mutation or a socket echo —
  // bumps this counter so mounted screens refetch immediately.
  useEffect(() => subscribeApiDataRevision(() => {
    setRevision((value) => value + 1)
  }), [])

  useEffect(() => {
    let active = true
    if (!user) {
      if (socketRef.current) {
        socketRef.current.disconnect()
        socketRef.current = null
        Promise.resolve().then(() => {
          if (active) setSocket(null)
        })
      }
      return undefined
    }

    const connection = io(SOCKET_URL, {
      withCredentials: true,
      path: '/socket.io',
    })
    socketRef.current = connection
    Promise.resolve().then(() => {
      if (active) setSocket(connection)
    })

    // Server-side changes arrive here; advanceApiDataRevision() fans the
    // refresh out to every subscribed screen via the listener above.
    function bump() {
      advanceApiDataRevision()
    }

    connection.on('data:changed', bump)

    connection.on('order:new', (payload = {}) => {
      bump()
      toast.success(`New order • ${payload.tableName || 'Table'}`, {
        description: `${payload.itemCount || 0} item(s) • ${formatCurrency(payload.total || 0)}`,
      })
    })

    connection.on('order:status', (payload = {}) => {
      bump()
      toast.info(`${STATUS_LABELS[payload.status] || 'Order updated'} • ${payload.tableName || 'Table'}`, {
        description: `Order ${payload.orderNumber || ''}`.trim(),
      })
    })

    return () => {
      active = false
      connection.disconnect()
      socketRef.current = null
      setSocket(null)
    }
  }, [user])

  const value = useMemo(() => ({ revision, socket }), [revision, socket])

  return (
    <SocketContext.Provider value={value}>{children}</SocketContext.Provider>
  )
}
