export interface AppSettings {
  apiUrl: string
  darkMode: boolean
  notifications: boolean
  autoSave: boolean
  streamResponses: boolean
}

const STORAGE_KEY = 'agentflow_settings'

const DEFAULT_API_URL = (
  process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000'
).replace(/\/+$/, '')

export const DEFAULT_SETTINGS: AppSettings = {
  apiUrl: DEFAULT_API_URL,
  darkMode: true,
  notifications: true,
  autoSave: true,
  streamResponses: true,
}

export function normalizeApiUrl(url: string): string {
  return url.trim().replace(/\/+$/, '') || DEFAULT_SETTINGS.apiUrl
}

export function loadSettings(): AppSettings {
  if (typeof window === 'undefined') {
    return DEFAULT_SETTINGS
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return DEFAULT_SETTINGS
    const parsed = JSON.parse(raw) as Partial<AppSettings>
    return {
      apiUrl: normalizeApiUrl(parsed.apiUrl ?? DEFAULT_SETTINGS.apiUrl),
      darkMode: parsed.darkMode ?? DEFAULT_SETTINGS.darkMode,
      notifications: parsed.notifications ?? DEFAULT_SETTINGS.notifications,
      autoSave: parsed.autoSave ?? DEFAULT_SETTINGS.autoSave,
      streamResponses: parsed.streamResponses ?? DEFAULT_SETTINGS.streamResponses,
    }
  } catch {
    return DEFAULT_SETTINGS
  }
}

export function saveSettings(settings: AppSettings): AppSettings {
  const normalized: AppSettings = {
    ...settings,
    apiUrl: normalizeApiUrl(settings.apiUrl),
  }

  if (typeof window !== 'undefined') {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized))
    applyTheme(normalized.darkMode)
    window.dispatchEvent(new CustomEvent('agentflow-settings-changed', { detail: normalized }))
  }

  return normalized
}

export function applyTheme(darkMode: boolean): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  if (darkMode) {
    root.classList.add('dark')
  } else {
    root.classList.remove('dark')
  }
}

export function getWsUrl(apiUrl: string, path: string = '/api/ws/chat'): string {
  const cleanBase = normalizeApiUrl(apiUrl)
  const wsBase = cleanBase
    .replace(/^https:\/\//i, 'wss://')
    .replace(/^http:\/\//i, 'ws://')
  return `${wsBase}${path.startsWith('/') ? path : `/${path}`}`
}
