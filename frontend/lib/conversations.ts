import type { Conversation, Message } from '@/types'

const CONVERSATIONS_STORAGE_KEY = 'agentflow_conversations'
const LEGACY_HISTORY_KEY = 'agentflow_chat_history'
const MAX_CONVERSATIONS = 50

interface StoredMessage extends Omit<Message, 'timestamp'> {
  timestamp: string
}

interface StoredConversation extends Omit<Conversation, 'messages' | 'createdAt' | 'updatedAt'> {
  messages: StoredMessage[]
  createdAt: string
  updatedAt: string
}

export function generateConversationTitle(text: string): string {
  const cleaned = text.replace(/\s+/g, ' ').trim()
  if (!cleaned) return 'New Chat'
  return cleaned.length > 42 ? `${cleaned.slice(0, 42).trimEnd()}…` : cleaned
}

export function createConversationId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `chat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function hydrateMessage(m: StoredMessage): Message {
  return {
    ...m,
    timestamp: new Date(m.timestamp),
  }
}

function hydrateConversation(c: StoredConversation): Conversation {
  return {
    ...c,
    messages: Array.isArray(c.messages) ? c.messages.map(hydrateMessage) : [],
    createdAt: new Date(c.createdAt),
    updatedAt: new Date(c.updatedAt),
  }
}

export function loadConversations(): Conversation[] {
  if (typeof window === 'undefined') return []

  try {
    const raw = window.localStorage.getItem(CONVERSATIONS_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as StoredConversation[]
      if (Array.isArray(parsed)) {
        return parsed
          .map(hydrateConversation)
          .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
      }
    }

    // One-time migration from legacy single-chat history key
    const legacyRaw = window.localStorage.getItem(LEGACY_HISTORY_KEY)
    if (legacyRaw) {
      const legacyMsgs = JSON.parse(legacyRaw) as StoredMessage[]
      if (Array.isArray(legacyMsgs) && legacyMsgs.length > 0) {
        const firstUser = legacyMsgs.find((m) => m.role === 'user')
        const firstTime = legacyMsgs[0]?.timestamp
          ? new Date(legacyMsgs[0].timestamp)
          : new Date()
        const lastTime = legacyMsgs[legacyMsgs.length - 1]?.timestamp
          ? new Date(legacyMsgs[legacyMsgs.length - 1].timestamp)
          : firstTime

        const migrated: Conversation = {
          id: createConversationId(),
          title: firstUser ? generateConversationTitle(firstUser.content) : 'Previous Chat',
          messages: legacyMsgs.map(hydrateMessage),
          createdAt: firstTime,
          updatedAt: lastTime,
        }
        saveConversations([migrated])
        window.localStorage.removeItem(LEGACY_HISTORY_KEY)
        return [migrated]
      }
    }
  } catch {
    // Ignore malformed stored history
  }

  return []
}

export function saveConversations(conversations: Conversation[]): void {
  if (typeof window === 'undefined') return

  try {
    const trimmed = [...conversations]
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
      .slice(0, MAX_CONVERSATIONS)
    window.localStorage.setItem(CONVERSATIONS_STORAGE_KEY, JSON.stringify(trimmed))
  } catch {
    // Ignore storage quota errors
  }
}
