'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { Conversation, Message } from '@/types'
import {
  createConversationId,
  generateConversationTitle,
  loadConversations,
  saveConversations,
} from '@/lib/conversations'
import { loadSettings } from '@/lib/settings'

interface ChatHistoryContextValue {
  conversations: Conversation[]
  activeConversationId: string | null
  activeConversation: Conversation | null
  /** Incremented whenever the user clicks New Chat or switches chats, even on `/`. */
  resetNonce: number
  isHydrated: boolean
  startNewChat: () => void
  selectConversation: (id: string) => void
  deleteConversation: (id: string) => void
  persistConversationMessages: (conversationId: string | null, messages: Message[]) => string
}

const ChatHistoryContext = createContext<ChatHistoryContextValue>({
  conversations: [],
  activeConversationId: null,
  activeConversation: null,
  resetNonce: 0,
  isHydrated: false,
  startNewChat: () => {},
  selectConversation: () => {},
  deleteConversation: () => {},
  persistConversationMessages: () => '',
})

export function ChatHistoryProvider({ children }: { children: ReactNode }) {
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null)
  const [resetNonce, setResetNonce] = useState(0)
  const [isHydrated, setIsHydrated] = useState(false)

  useEffect(() => {
    const loaded = loadConversations()
    setConversations(loaded)
    // Open the latest conversation on initial load if one exists
    if (loaded.length > 0 && loadSettings().autoSave) {
      setActiveConversationId(loaded[0].id)
    }
    setIsHydrated(true)
  }, [])

  const startNewChat = useCallback(() => {
    setActiveConversationId(null)
    setResetNonce((n) => n + 1)
  }, [])

  const selectConversation = useCallback((id: string) => {
    setActiveConversationId(id)
    setResetNonce((n) => n + 1)
  }, [])

  const deleteConversation = useCallback((id: string) => {
    setConversations((prev) => {
      const next = prev.filter((c) => c.id !== id)
      if (loadSettings().autoSave) {
        saveConversations(next)
      }
      return next
    })
    setActiveConversationId((prevId) => {
      if (prevId === id) {
        setResetNonce((n) => n + 1)
        return null
      }
      return prevId
    })
  }, [])

  const persistConversationMessages = useCallback(
    (conversationId: string | null, messages: Message[]): string => {
      if (messages.length === 0) {
        return conversationId ?? ''
      }

      const id = conversationId || createConversationId()
      const firstUser = messages.find((m) => m.role === 'user')
      const title = firstUser ? generateConversationTitle(firstUser.content) : 'New Chat'
      const now = new Date()

      setConversations((prev) => {
        const existingIndex = prev.findIndex((c) => c.id === id)
        let next: Conversation[]
        if (existingIndex >= 0) {
          const existing = prev[existingIndex]
          const updated: Conversation = {
            ...existing,
            title: existing.title === 'New Chat' ? title : existing.title,
            messages,
            updatedAt: now,
          }
          next = [updated, ...prev.filter((c) => c.id !== id)]
        } else {
          const created: Conversation = {
            id,
            title,
            messages,
            createdAt: now,
            updatedAt: now,
          }
          next = [created, ...prev]
        }

        if (loadSettings().autoSave) {
          saveConversations(next)
        }
        return next
      })

      setActiveConversationId(id)
      return id
    },
    []
  )

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) ?? null,
    [conversations, activeConversationId]
  )

  return (
    <ChatHistoryContext.Provider
      value={{
        conversations,
        activeConversationId,
        activeConversation,
        resetNonce,
        isHydrated,
        startNewChat,
        selectConversation,
        deleteConversation,
        persistConversationMessages,
      }}
    >
      {children}
    </ChatHistoryContext.Provider>
  )
}

export function useChatHistory() {
  return useContext(ChatHistoryContext)
}
