export interface Message {
  id: string
  role: 'user' | 'assistant'
  content: string
  timestamp: Date
  plan?: string
  critique?: string
}

export interface Conversation {
  id: string
  title: string
  messages: Message[]
  createdAt: Date
  updatedAt: Date
}

export interface Document {
  id: string
  name: string
  size: number
  status: 'queued' | 'processing' | 'completed' | 'failed'
  uploadedAt: Date
  chunks?: number
}

export interface UploadResponse {
  id: string
  filename: string
  size: number
  message: string
  status: 'processing' | 'completed' | 'failed'
}

export interface AgentStage {
  name: string
  status: 'pending' | 'running' | 'completed' | 'error'
  duration?: number
  details?: string
}

export interface AgentRun {
  id: string
  query: string
  status: 'running' | 'completed' | 'failed'
  startedAt: Date
  duration?: number
  stages: AgentStage[]
}

export interface RetrievedChunk {
  id: string
  content: string
  score: number
  source: string
}

export interface QueryResponse {
  query?: string
  answer: string
  plan?: string
  critique?: string
  chunks?: RetrievedChunk[]
  stages?: AgentStage[]
  duration_ms?: number
}

export interface DashboardStats {
  total_documents: number
  total_chunks: number
  total_queries: number
  completed_queries: number
  avg_response_time_ms: number | null
  success_rate: number | null
  recent_documents: {
    filename: string
    uploaded_at: string | null
    status: string
  }[]
  recent_queries: {
    query: string
    started_at: string | null
    status: string
  }[]
}

export interface HealthResponse {
  status: 'healthy' | 'degraded' | 'unhealthy'
  database: 'connected' | 'disconnected'
  gemini: 'configured' | 'unconfigured' | 'connected' | 'disconnected'
}

export type WebSocketStatus = 'connecting' | 'connected' | 'disconnected' | 'error'
