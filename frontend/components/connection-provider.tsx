'use client'

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { checkHealth } from '@/services/api'
import { applyTheme, loadSettings } from '@/lib/settings'
import type { HealthResponse } from '@/types'

interface ConnectionContextValue {
  backendOnline: boolean
  health: HealthResponse | null
  refresh: () => Promise<void>
}

const ConnectionContext = createContext<ConnectionContextValue>({
  backendOnline: false,
  health: null,
  refresh: async () => {},
})

export function ConnectionProvider({ children }: { children: ReactNode }) {
  const [backendOnline, setBackendOnline] = useState(false)
  const [health, setHealth] = useState<HealthResponse | null>(null)

  const refresh = useCallback(async () => {
    try {
      const data = await checkHealth()
      setHealth(data)
      setBackendOnline(data.status === 'healthy')
    } catch {
      setHealth(null)
      setBackendOnline(false)
    }
  }, [])

  useEffect(() => {
    applyTheme(loadSettings().darkMode)
    refresh()

    const interval = setInterval(refresh, 15000)
    const onSettingsChange = () => {
      applyTheme(loadSettings().darkMode)
      refresh()
    }
    window.addEventListener('agentflow-settings-changed', onSettingsChange)

    return () => {
      clearInterval(interval)
      window.removeEventListener('agentflow-settings-changed', onSettingsChange)
    }
  }, [refresh])

  return (
    <ConnectionContext.Provider value={{ backendOnline, health, refresh }}>
      {children}
    </ConnectionContext.Provider>
  )
}

export function useConnection() {
  return useContext(ConnectionContext)
}
