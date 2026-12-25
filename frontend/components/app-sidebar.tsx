'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { cn } from '@/lib/utils'
import {
  FileText,
  LayoutDashboard,
  Settings,
  PlusCircle,
  Workflow,
  ChevronLeft,
  ChevronRight,
  MessageSquare,
  Trash2,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { useConnection } from '@/components/connection-provider'
import { useChatHistory } from '@/components/chat-history-provider'
import { useState } from 'react'

const navigation = [
  { name: 'New Chat', href: '/', icon: PlusCircle },
  { name: 'Documents', href: '/documents', icon: FileText },
  { name: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
  { name: 'Agent Runs', href: '/runs', icon: Workflow },
  { name: 'Settings', href: '/settings', icon: Settings },
]

function formatChatTime(date: Date): string {
  const diffMs = Date.now() - date.getTime()
  const mins = Math.floor(diffMs / 60000)
  if (mins < 1) return 'Just now'
  if (mins < 60) return `${mins}m ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days}d ago`
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' })
}

export function AppSidebar() {
  const pathname = usePathname()
  const router = useRouter()
  const [collapsed, setCollapsed] = useState(false)
  const { backendOnline } = useConnection()
  const {
    conversations,
    activeConversationId,
    startNewChat,
    selectConversation,
    deleteConversation,
  } = useChatHistory()

  const handleNewChat = () => {
    startNewChat()
    if (pathname !== '/') {
      router.push('/')
    }
  }

  const handleSelectConversation = (id: string) => {
    selectConversation(id)
    if (pathname !== '/') {
      router.push('/')
    }
  }

  return (
    <TooltipProvider delayDuration={0}>
      <aside
        className={cn(
          'flex flex-col h-screen bg-sidebar border-r border-sidebar-border transition-all duration-300',
          collapsed ? 'w-16' : 'w-64'
        )}
      >
        {/* Logo */}
        <div className="flex items-center h-16 px-4 border-b border-sidebar-border flex-shrink-0">
          <Link href="/" onClick={handleNewChat} className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-primary to-accent flex items-center justify-center">
              <Workflow className="w-5 h-5 text-primary-foreground" />
            </div>
            {!collapsed && (
              <span className="text-lg font-semibold gradient-text">AgentFlow</span>
            )}
          </Link>
        </div>

        {/* Navigation */}
        <nav className="px-2 py-4 space-y-1 flex-shrink-0">
          {navigation.map((item) => {
            const isNewChat = item.href === '/'
            const isActive = isNewChat
              ? pathname === '/' && activeConversationId === null
              : pathname === item.href
            const Icon = item.icon

            const sharedClass = cn(
              'w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-200 text-left',
              isActive
                ? 'bg-sidebar-accent text-sidebar-primary glow'
                : 'text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground'
            )

            const itemElement = isNewChat ? (
              <button
                key={item.name}
                type="button"
                onClick={handleNewChat}
                className={cn(sharedClass, 'cursor-pointer')}
              >
                <Icon className={cn('w-5 h-5 flex-shrink-0', isActive && 'text-sidebar-primary')} />
                {!collapsed && <span>{item.name}</span>}
              </button>
            ) : (
              <Link key={item.name} href={item.href} className={sharedClass}>
                <Icon className={cn('w-5 h-5 flex-shrink-0', isActive && 'text-sidebar-primary')} />
                {!collapsed && <span>{item.name}</span>}
              </Link>
            )

            if (collapsed) {
              return (
                <Tooltip key={item.name}>
                  <TooltipTrigger asChild>{itemElement}</TooltipTrigger>
                  <TooltipContent side="right">{item.name}</TooltipContent>
                </Tooltip>
              )
            }

            return itemElement
          })}
        </nav>

        {/* Chat History (lower left section) */}
        <div className="flex-1 min-h-0 flex flex-col border-t border-sidebar-border">
          {!collapsed && (
            <>
              <div className="px-4 pt-3 pb-1.5 flex items-center justify-between flex-shrink-0">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Chat History
                </span>
                {conversations.length > 0 && (
                  <span className="text-[11px] text-muted-foreground/70">
                    {conversations.length}
                  </span>
                )}
              </div>

              <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-1">
                {conversations.length === 0 ? (
                  <p className="px-2 py-3 text-xs text-muted-foreground/70">
                    No conversations yet
                  </p>
                ) : (
                  conversations.map((conv) => {
                    const isSelected = pathname === '/' && conv.id === activeConversationId
                    return (
                      <div
                        key={conv.id}
                        className={cn(
                          'group relative flex items-center rounded-lg transition-colors',
                          isSelected
                            ? 'bg-sidebar-accent text-sidebar-foreground'
                            : 'text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground'
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => handleSelectConversation(conv.id)}
                          title={`${conv.title} • ${formatChatTime(conv.updatedAt)}`}
                          className="flex-1 min-w-0 flex items-center gap-2.5 px-2.5 py-2 pr-8 text-left cursor-pointer"
                        >
                          <MessageSquare
                            className={cn(
                              'w-3.5 h-3.5 flex-shrink-0',
                              isSelected ? 'text-sidebar-primary' : 'text-muted-foreground'
                            )}
                          />
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-medium truncate">{conv.title}</p>
                            <p className="text-[10px] text-muted-foreground/80">
                              {formatChatTime(conv.updatedAt)}
                            </p>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            deleteConversation(conv.id)
                          }}
                          aria-label={`Delete conversation ${conv.title}`}
                          title="Delete chat"
                          className="absolute right-1.5 p-1 rounded-md opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-all cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )
                  })
                )}
              </div>
            </>
          )}
        </div>

        {/* Backend Status */}
        <div className="px-4 py-3 border-t border-sidebar-border flex-shrink-0">
          <div className="flex items-center gap-2">
            <div
              className={cn(
                'w-2 h-2 rounded-full',
                backendOnline ? 'bg-accent animate-pulse' : 'bg-destructive'
              )}
            />
            {!collapsed && (
              <span className="text-xs text-muted-foreground">
                {backendOnline ? 'Connected' : 'Disconnected'}
              </span>
            )}
          </div>
        </div>

        {/* Collapse Toggle */}
        <div className="px-2 py-2 border-t border-sidebar-border flex-shrink-0">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setCollapsed(!collapsed)}
            className="w-full justify-center"
          >
            {collapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
          </Button>
        </div>
      </aside>
    </TooltipProvider>
  )
}
