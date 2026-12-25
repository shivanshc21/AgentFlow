'use client'

import { cn } from '@/lib/utils'
import type { Message } from '@/types'
import { User, Bot, ChevronDown, Copy, Check } from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { motion, AnimatePresence } from 'framer-motion'
import { useState } from 'react'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'

interface ChatMessageProps {
  message: Message
}

export function ChatMessage({ message }: ChatMessageProps) {
  const isUser = message.role === 'user'
  const [planOpen, setPlanOpen] = useState(false)
  const [critiqueOpen, setCritiqueOpen] = useState(false)
  const [copied, setCopied] = useState(false)

  // Skip rendering an empty placeholder bubble while waiting for the first stream token
  if (!isUser && !message.content && !message.plan && !message.critique) {
    return null
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.content)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      // Ignore clipboard errors
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className={cn('group flex gap-3.5 px-4 py-5', isUser ? 'flex-row-reverse' : 'flex-row')}
    >
      {/* Avatar */}
      <div
        className={cn(
          'flex-shrink-0 w-8 h-8 rounded-lg flex items-center justify-center mt-0.5',
          isUser
            ? 'bg-primary/20 text-primary'
            : 'bg-gradient-to-br from-primary to-accent text-primary-foreground'
        )}
      >
        {isUser ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
      </div>

      {/* Content */}
      <div className={cn('flex-1 min-w-0 max-w-3xl', isUser ? 'flex flex-col items-end' : 'text-left')}>
        {message.content && (
          <div
            className={cn(
              'rounded-2xl text-sm',
              isUser
                ? 'inline-block bg-primary text-primary-foreground rounded-tr-sm px-4 py-2.5 text-left'
                : 'w-full bg-card glass border border-border/70 rounded-tl-sm px-5 py-4'
            )}
          >
            <div className={cn(isUser ? 'user-markdown' : 'chat-markdown overflow-x-auto')}>
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{message.content}</ReactMarkdown>
            </div>
          </div>
        )}

        {/* Plan & Critique Sections */}
        {!isUser && (message.plan || message.critique) && (
          <div className="mt-2.5 flex flex-col gap-2">
            {message.plan && (
              <Collapsible open={planOpen} onOpenChange={setPlanOpen}>
                <CollapsibleTrigger className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors cursor-pointer">
                  <ChevronDown
                    className={cn('w-3.5 h-3.5 transition-transform', planOpen && 'rotate-180')}
                  />
                  <span>View Plan</span>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <div className="mt-2 p-3.5 rounded-xl bg-secondary/40 border border-border text-xs chat-markdown overflow-x-auto">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{message.plan}</ReactMarkdown>
                  </div>
                </CollapsibleContent>
              </Collapsible>
            )}

            {message.critique && (
              <Collapsible open={critiqueOpen} onOpenChange={setCritiqueOpen}>
                <CollapsibleTrigger className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors cursor-pointer">
                  <ChevronDown
                    className={cn('w-3.5 h-3.5 transition-transform', critiqueOpen && 'rotate-180')}
                  />
                  <span>View Critique</span>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <div className="mt-2 p-3.5 rounded-xl bg-secondary/40 border border-border text-xs chat-markdown overflow-x-auto">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{message.critique}</ReactMarkdown>
                  </div>
                </CollapsibleContent>
              </Collapsible>
            )}
          </div>
        )}

        {/* Timestamp + Copy Action */}
        <div
          className={cn(
            'mt-1.5 flex items-center gap-2 text-xs text-muted-foreground',
            isUser && 'justify-end'
          )}
        >
          <span>
            {new Date(message.timestamp).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </span>
          {!isUser && message.content && (
            <button
              type="button"
              onClick={handleCopy}
              title="Copy response"
              className="opacity-0 group-hover:opacity-100 inline-flex items-center gap-1 hover:text-foreground transition-all cursor-pointer"
            >
              {copied ? <Check className="w-3 h-3 text-accent" /> : <Copy className="w-3 h-3" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          )}
        </div>
      </div>
    </motion.div>
  )
}

export function TypingIndicator() {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="flex gap-3.5 px-4 py-5"
    >
      <div className="flex-shrink-0 w-8 h-8 rounded-lg bg-gradient-to-br from-primary to-accent flex items-center justify-center">
        <Bot className="w-4 h-4 text-primary-foreground" />
      </div>
      <div className="bg-card glass border border-border/70 rounded-2xl rounded-tl-sm px-4 py-3">
        <div className="flex gap-1.5">
          {[0, 1, 2].map((i) => (
            <motion.div
              key={i}
              className="w-2 h-2 rounded-full bg-primary"
              animate={{ y: [0, -6, 0] }}
              transition={{
                duration: 0.6,
                repeat: Infinity,
                delay: i * 0.15,
              }}
            />
          ))}
        </div>
      </div>
    </motion.div>
  )
}

export function ChatMessageSkeleton() {
  return (
    <div className="flex gap-4 px-4 py-6 animate-pulse">
      <div className="w-8 h-8 rounded-lg bg-muted" />
      <div className="flex-1 space-y-2">
        <div className="h-4 bg-muted rounded w-3/4" />
        <div className="h-4 bg-muted rounded w-1/2" />
      </div>
    </div>
  )
}

interface ChatMessagesProps {
  messages: Message[]
  isTyping?: boolean
}

export function ChatMessages({ messages, isTyping }: ChatMessagesProps) {
  return (
    <div className="flex-1 overflow-y-auto">
      <AnimatePresence mode="popLayout">
        {messages.map((message) => (
          <ChatMessage key={message.id} message={message} />
        ))}
        {isTyping && <TypingIndicator />}
      </AnimatePresence>
    </div>
  )
}
