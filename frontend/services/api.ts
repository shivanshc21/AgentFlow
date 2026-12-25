import axios from 'axios'
import type {
  AgentRun,
  DashboardStats,
  Document,
  HealthResponse,
  QueryResponse,
  UploadResponse,
} from '@/types'
import { getWsUrl, loadSettings } from '@/lib/settings'

function getApiBaseUrl(): string {
  return `${loadSettings().apiUrl}/api`
}

function createApiClient() {
  return axios.create({
    baseURL: getApiBaseUrl(),
  })
}

export async function checkHealth(): Promise<HealthResponse> {
  const response = await axios.get<HealthResponse>(`${loadSettings().apiUrl}/health`, {
    timeout: 5000,
  })
  return response.data
}

export async function queryAgent(
  query: string,
  signal?: AbortSignal
): Promise<QueryResponse> {
  const response = await createApiClient().get<QueryResponse>('/query', {
    params: { q: query },
    signal,
  })

  return response.data
}

interface RawDocument {
  id: string | number
  filename: string
  size?: number
  status?: Document['status']
  uploaded_at: string
  chunks?: number
}

export async function getDocuments(): Promise<Document[]> {
  const response = await createApiClient().get<RawDocument[]>('/documents')
  return response.data.map((doc) => ({
    id: String(doc.id),
    name: doc.filename,
    size: doc.size ?? 0,
    status: doc.status ?? 'completed',
    uploadedAt: new Date(doc.uploaded_at),
    chunks: doc.chunks ?? 0,
  }))
}

export async function uploadDocument(
  file: File,
  onProgress?: (progress: number) => void
): Promise<UploadResponse> {
  const formData = new FormData()
  formData.append('file', file)

  const response = await createApiClient().post<UploadResponse>('/upload', formData, {
    onUploadProgress: (progressEvent) => {
      if (progressEvent.total && onProgress) {
        const progress = Math.round(
          (progressEvent.loaded * 100) / progressEvent.total
        )
        onProgress(progress)
      }
    },
  })

  return response.data
}

export async function deleteDocument(id: string): Promise<void> {
  await createApiClient().delete(`/documents/${encodeURIComponent(id)}`)
}

export async function getDashboardStats(): Promise<DashboardStats> {
  const response = await createApiClient().get<DashboardStats>('/stats')
  return response.data
}

interface RawAgentRun {
  id: string | number
  query: string
  status: AgentRun['status']
  started_at: string | null
  duration_ms?: number | null
  stages?: AgentRun['stages']
}

export async function getAgentRuns(limit: number = 25): Promise<AgentRun[]> {
  const response = await createApiClient().get<RawAgentRun[]>('/runs', {
    params: { limit },
  })
  return response.data.map((run) => ({
    id: String(run.id),
    query: run.query,
    status: run.status,
    startedAt: run.started_at ? new Date(run.started_at) : new Date(),
    duration: run.duration_ms ?? undefined,
    stages: Array.isArray(run.stages) ? run.stages : [],
  }))
}

export class WebSocketClient {
  private ws: WebSocket | null = null
  private path: string
  private reconnectAttempts = 0
  private maxReconnectAttempts = 5
  private reconnectDelay = 1000
  private shouldReconnect = true
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null

  onMessage?: (data: unknown) => void
  onStatusChange?: (
    status: 'connecting' | 'connected' | 'disconnected' | 'error'
  ) => void

  constructor(path: string = '/api/ws/chat') {
    this.path = path
  }

  getUrl(): string {
    return getWsUrl(loadSettings().apiUrl, this.path)
  }

  connect() {
    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN ||
        this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return
    }

    this.shouldReconnect = true
    this.onStatusChange?.('connecting')

    try {
      this.ws = new WebSocket(this.getUrl())

      this.ws.onopen = () => {
        this.reconnectAttempts = 0
        this.onStatusChange?.('connected')
      }

      this.ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data)
          this.onMessage?.(data)
        } catch {
          this.onMessage?.(event.data)
        }
      }

      this.ws.onclose = () => {
        this.ws = null
        this.onStatusChange?.('disconnected')
        if (this.shouldReconnect) {
          this.attemptReconnect()
        }
      }

      this.ws.onerror = () => {
        this.onStatusChange?.('error')
      }
    } catch {
      this.onStatusChange?.('error')
    }
  }

  private attemptReconnect() {
    if (this.reconnectAttempts < this.maxReconnectAttempts) {
      this.reconnectAttempts++
      this.reconnectTimer = setTimeout(() => {
        if (this.shouldReconnect) {
          this.connect()
        }
      }, this.reconnectDelay * this.reconnectAttempts)
    }
  }

  isOpen(): boolean {
    return this.ws?.readyState === WebSocket.OPEN
  }

  send(data: unknown): boolean {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(data))
      return true
    }
    return false
  }

  disconnect() {
    this.shouldReconnect = false
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    this.ws?.close()
    this.ws = null
  }
}

export const websocketClient = new WebSocketClient()
