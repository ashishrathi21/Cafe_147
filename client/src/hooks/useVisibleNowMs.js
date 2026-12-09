import { useEffect, useState } from 'react'

export function useVisibleNowMs(intervalMs = 1000) {
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    const updateTime = () => {
      if (document.visibilityState === 'visible') setNowMs(Date.now())
    }
    const timer = setInterval(updateTime, intervalMs)
    document.addEventListener('visibilitychange', updateTime)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', updateTime)
    }
  }, [intervalMs])

  return nowMs
}
