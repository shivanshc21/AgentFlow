'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { ChatMessages, ChatMessageSkeleton } from './chat-message'
import { ChatInput } from './chat-input'
import { RetrievalPanel } from './retrieval-panel'
import { AgentExecutionPanel } from './agent-execution-panel'
import { useChatHistory } from '@/components/chat-history-provider'
import { queryAgent, uploadDocument, WebSocketClient } from '@/services/api'
import { loadSettings } from '@/lib/settings'
import type { Message, RetrievedChunk, AgentStage, WebSocketStatus } from '@/types'
import { useToast } from '@/hooks/use-toast'
import { motion } from 'framer-motion'
import { Sparkles, Wifi, WifiOff, PanelRightOpen } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'

const INITIAL_STAGES: AgentStage[] = [
  { name: 'Retriever', status: 'pending' },
  { name: 'Planner', status: 'pending' },
  { name: 'Writer', status: 'pending' },
  { name: 'Critic', status: 'pending' },
]

export function ChatInterface() {
  const {
    activeConversationId,
    activeConversation,
    resetNonce,
    isHydrated,
    persistConversationMessages,
  } = useChatHistory()

  const [messages, setMessages] = useState<Message[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [showWelcome, setShowWelcome] = useState(true)
  const [retrievedChunks, setRetrievedChunks] = useState<RetrievedChunk[]>([])
  const [showRetrieval, setShowRetrieval] = useState(false)
  const [wsStatus, setWsStatus] = useState<WebSocketStatus>('disconnected')
  const [agentStages, setAgentStages] = useState<AgentStage[]>(INITIAL_STAGES)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const wsRef = useRef<WebSocketClient | null>(null)
  const abortControllerRef = useRef<AbortController | null>(null)
  const currentConvIdRef = useRef<string | null>(null)
  const hasInitializedRef = useRef(false)
  const activeStreamConvIdRef = useRef<string | null>(null)
  const messagesRef = useRef<Message[]>([])
  const { toast } = useToast()

  useEffect(() => {
    messagesRef.current = messages
  }, [messages])

  const resetAgentStages = useCallback(() => {
    setAgentStages(INITIAL_STAGES.map((stage) => ({ ...stage })))
  }, [])

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [])

  useEffect(() => {
    scrollToBottom()
  }, [messages, scrollToBottom])

  const updateAgentStage = useCallback(
    (stageName: string, status: AgentStage['status'] = 'running', duration?: number) => {
      setAgentStages((prev) =>
        prev.map((stage) => {
          if (stage.name.toLowerCase() === stageName.toLowerCase()) {
            return {
              ...stage,
              status,
              duration: duration ?? stage.duration,
            }
          }
          return stage
        })
      )
    },
    []
  )

  const connectWebSocket = useCallback(() => {
    wsRef.current?.disconnect()

    const client = new WebSocketClient('/api/ws/chat')
    client.onStatusChange = (status) => {
      setWsStatus(status)
    }
    client.onMessage = (data) => {
      if (typeof data !== 'object' || data === null) return

      const wsData = data as {
        type?: string
        content?: string
        stage?: string
        status?: AgentStage['status']
        duration?: number
        chunks?: RetrievedChunk[]
      }

      const streamConvId = activeStreamConvIdRef.current
      if (!streamConvId || streamConvId !== currentConvIdRef.current) {
        return
      }

      if (wsData.type === 'stage' && wsData.stage) {
        updateAgentStage(wsData.stage, wsData.status ?? 'running', wsData.duration)
      } else if (wsData.type === 'chunks' && wsData.chunks) {
        setRetrievedChunks(wsData.chunks)
        if (wsData.chunks.length > 0) {
          setShowRetrieval(true)
        }
      } else if (wsData.type === 'plan' && wsData.content) {
        const prev = messagesRef.current
        const last = prev[prev.length - 1]
        if (last && last.role === 'assistant') {
          const next = [...prev.slice(0, -1), { ...last, plan: wsData.content }]
          messagesRef.current = next
          setMessages(next)
          persistConversationMessages(streamConvId, next)
        }
      } else if (wsData.type === 'critique' && wsData.content) {
        const prev = messagesRef.current
        const last = prev[prev.length - 1]
        if (last && last.role === 'assistant') {
          const next = [...prev.slice(0, -1), { ...last, critique: wsData.content }]
          messagesRef.current = next
          setMessages(next)
          persistConversationMessages(streamConvId, next)
        }
      } else if (wsData.type === 'stream' && wsData.content) {
        const prev = messagesRef.current
        const last = prev[prev.length - 1]
        let next: Message[]
        if (last && last.role === 'assistant') {
          next = [
            ...prev.slice(0, -1),
            { ...last, content: last.content + wsData.content },
          ]
        } else {
          next = [
            ...prev,
            {
              id: `${Date.now()}-assistant`,
              role: 'assistant',
              content: wsData.content ?? '',
              timestamp: new Date(),
            },
          ]
        }
        messagesRef.current = next
        setMessages(next)
        persistConversationMessages(streamConvId, next)
      } else if (wsData.type === 'error') {
        if (loadSettings().notifications) {
          toast({
            title: 'Streaming Error',
            description: wsData.content || 'Failed to generate response.',
            variant: 'destructive',
          })
        }
        activeStreamConvIdRef.current = null
        setIsLoading(false)
      } else if (wsData.type === 'end') {
        activeStreamConvIdRef.current = null
        setIsLoading(false)
      }
    }

    client.connect()
    wsRef.current = client
  }, [persistConversationMessages, toast, updateAgentStage])

  useEffect(() => {
    connectWebSocket()

    const onSettingsChange = () => {
      connectWebSocket()
    }
    window.addEventListener('agentflow-settings-changed', onSettingsChange)

    return () => {
      window.removeEventListener('agentflow-settings-changed', onSettingsChange)
      wsRef.current?.disconnect()
      abortControllerRef.current?.abort()
    }
  }, [connectWebSocket])

  // Load initial active conversation once hydrated, and reset whenever New Chat or another chat is clicked
  useEffect(() => {
    if (!isHydrated) return

    // Cancel any running HTTP request or WebSocket stream when switching/resetting chats
    if (hasInitializedRef.current) {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort()
        abortControllerRef.current = null
      }
      if (activeStreamConvIdRef.current) {
        activeStreamConvIdRef.current = null
        connectWebSocket()
      }
      setIsLoading(false)
      setRetrievedChunks([])
      setShowRetrieval(false)
      resetAgentStages()
    }

    hasInitializedRef.current = true
    currentConvIdRef.current = activeConversationId

    if (activeConversation && activeConversation.messages.length > 0) {
      messagesRef.current = activeConversation.messages
      setMessages(activeConversation.messages)
      setShowWelcome(false)
    } else {
      messagesRef.current = []
      setMessages([])
      setShowWelcome(true)
    }
    // Intentionally sync on hydration and explicit New Chat / chat selection changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHydrated, resetNonce])

  const handleStop = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort()
      abortControllerRef.current = null
    } else if (wsRef.current?.isOpen()) {
      activeStreamConvIdRef.current = null
      connectWebSocket()
    }
    setIsLoading(false)
  }

  const handleAttachFile = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      if (loadSettings().notifications) {
        toast({
          title: 'Invalid file type',
          description: 'Please attach a PDF file.',
          variant: 'destructive',
        })
      }
      return
    }

    try {
      await uploadDocument(file)
      if (loadSettings().notifications) {
        toast({
          title: 'Document uploaded',
          description: `${file.name} uploaded and queued for processing.`,
        })
      }
    } catch {
      if (loadSettings().notifications) {
        toast({
          title: 'Upload failed',
          description: `Could not upload ${file.name}.`,
          variant: 'destructive',
        })
      }
    }
  }

  const handleSend = async (content: string) => {
    setShowWelcome(false)
    resetAgentStages()
    setRetrievedChunks([])

    const userMessage: Message = {
      id: Date.now().toString(),
      role: 'user',
      content,
      timestamp: new Date(),
    }

    const baseMessages = [...messagesRef.current, userMessage]
    const convId = persistConversationMessages(currentConvIdRef.current, baseMessages)
    currentConvIdRef.current = convId

    messagesRef.current = baseMessages
    setMessages(baseMessages)
    setIsLoading(true)

    const settings = loadSettings()

    // Use WebSocket streaming when enabled and connected
    if (settings.streamResponses && wsRef.current?.isOpen()) {
      const assistantMessage: Message = {
        id: `${Date.now() + 1}`,
        role: 'assistant',
        content: '',
        timestamp: new Date(),
      }
      const withPlaceholder = [...baseMessages, assistantMessage]
      activeStreamConvIdRef.current = convId
      messagesRef.current = withPlaceholder
      setMessages(withPlaceholder)
      persistConversationMessages(convId, withPlaceholder)

      const sent = wsRef.current.send({ query: content })
      if (sent) {
        return
      }
      // Fall through to HTTP query if send failed
      activeStreamConvIdRef.current = null
      messagesRef.current = baseMessages
      setMessages(baseMessages)
      persistConversationMessages(convId, baseMessages)
    }

    const controller = new AbortController()
    abortControllerRef.current = controller

    try {
      const response = await queryAgent(content, controller.signal)

      if (currentConvIdRef.current !== convId) {
        return
      }

      const assistantMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: response.answer,
        timestamp: new Date(),
        plan: response.plan,
        critique: response.critique,
      }

      const updatedMessages = [...baseMessages, assistantMessage]
      setMessages(updatedMessages)
      persistConversationMessages(convId, updatedMessages)

      if (response.chunks && response.chunks.length > 0) {
        setRetrievedChunks(response.chunks)
        setShowRetrieval(true)
      }

      if (response.stages && response.stages.length > 0) {
        setAgentStages(response.stages)
      } else {
        setAgentStages((prev) =>
          prev.map((stage) => ({ ...stage, status: 'completed' }))
        )
      }
    } catch (error) {
      if ((error as { name?: string })?.name === 'CanceledError') {
        return
      }
      if (loadSettings().notifications) {
        toast({
          title: 'Error',
          description: 'Failed to get response. Please try again.',
          variant: 'destructive',
        })
      }
      console.error('Query error:', error)
    } finally {
      abortControllerRef.current = null
      if (currentConvIdRef.current === convId) {
        setIsLoading(false)
      }
    }
  }

  return (
    <div className="flex flex-1 h-screen overflow-hidden">
      {/* Main Chat Area */}
      <div className="flex flex-col flex-1 min-w-0">
        {/* Header */}
        <header className="flex items-center justify-between h-14 px-4 border-b border-border bg-background/50 backdrop-blur-sm">
          <h1 className="text-sm font-medium truncate pr-4">
            {activeConversation?.title || 'New Conversation'}
          </h1>
          <div className="flex items-center gap-2 flex-shrink-0">
            {retrievedChunks.length > 0 && !showRetrieval && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowRetrieval(true)}
                className="gap-1.5 text-xs"
              >
                <PanelRightOpen className="w-3.5 h-3.5" />
                Context ({retrievedChunks.length})
              </Button>
            )}
            <Badge
              variant={wsStatus === 'connected' ? 'default' : 'destructive'}
              className="gap-1.5"
            >
              {wsStatus === 'connected' ? (
                <Wifi className="w-3 h-3" />
              ) : (
                <WifiOff className="w-3 h-3" />
              )}
              {wsStatus}
            </Badge>
          </div>
        </header>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto">
          {showWelcome ? (
            <WelcomeScreen onSelectSuggestion={handleSend} />
          ) : messages.length === 0 ? (
            <div className="flex items-center justify-center h-full">
              <ChatMessageSkeleton />
            </div>
          ) : (
            <>
              <ChatMessages messages={messages} isTyping={isLoading} />
              <div ref={messagesEndRef} />
            </>
          )}
        </div>

        {/* Input */}
        <ChatInput
          onSend={handleSend}
          onAttachFile={handleAttachFile}
          onStop={handleStop}
          isLoading={isLoading}
        />
      </div>

      {/* Agent Execution Panel */}
      <AgentExecutionPanel stages={agentStages} isRunning={isLoading} />

      {/* Retrieval Panel */}
      {showRetrieval && (
        <RetrievalPanel
          chunks={retrievedChunks}
          onClose={() => setShowRetrieval(false)}
        />
      )}
    </div>
  )
}

function WelcomeScreen({ onSelectSuggestion }: { onSelectSuggestion: (text: string) => void }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex flex-col items-center justify-center h-full px-4"
    >
      <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-primary to-accent flex items-center justify-center mb-6 glow">
        <Sparkles className="w-8 h-8 text-primary-foreground" />
      </div>
      <h2 className="text-2xl font-semibold mb-2 text-balance text-center">
        Welcome to AgentFlow
      </h2>
      <p className="text-muted-foreground text-center max-w-md mb-8 text-pretty">
        Your AI-powered document assistant. Upload documents and ask questions to get intelligent answers with source citations.
      </p>
      <div className="grid gap-3 w-full max-w-md">
        {[
          'What are the key findings in my documents?',
          'Summarize the main topics discussed',
          'Find information about specific topics',
        ].map((suggestion, i) => (
          <motion.button
            key={i}
            type="button"
            onClick={() => onSelectSuggestion(suggestion)}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 * i }}
            className="p-3 text-sm text-left rounded-xl bg-card glass border border-border hover:border-primary/50 transition-colors cursor-pointer"
          >
            {suggestion}
          </motion.button>
        ))}
      </div>
    </motion.div>
  )
}
