'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { motion } from 'framer-motion'
import { FileText, Layers, MessageSquare, Search, Clock, TrendingUp, RefreshCw } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { getDashboardStats } from '@/services/api'
import type { DashboardStats } from '@/types'

function formatRelativeTime(iso: string | null): string {
  if (!iso) return '—'
  const diffMs = Date.now() - new Date(iso).getTime()
  const mins = Math.floor(diffMs / 60000)
  if (mins < 1) return 'Just now'
  if (mins < 60) return `${mins}m ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  return `${days}d ago`
}

function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return '—'
  if (ms < 1000) return `${Math.round(ms)}ms`
  return `${(ms / 1000).toFixed(2)}s`
}

export default function DashboardPage() {
  const [statsData, setStatsData] = useState<DashboardStats | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState(false)

  const loadStats = useCallback(async () => {
    try {
      setIsLoading(true)
      setError(false)
      const data = await getDashboardStats()
      setStatsData(data)
    } catch {
      setError(true)
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    loadStats()
  }, [loadStats])

  const stats = [
    {
      title: 'Total Documents',
      value: statsData ? String(statsData.total_documents) : '—',
      sublabel: 'Uploaded PDFs',
      icon: FileText,
      gradient: 'from-primary to-primary/50',
    },
    {
      title: 'Total Chunks',
      value: statsData ? statsData.total_chunks.toLocaleString() : '—',
      sublabel: 'Indexed in pgvector',
      icon: Layers,
      gradient: 'from-accent to-accent/50',
    },
    {
      title: 'Total Queries',
      value: statsData ? String(statsData.total_queries) : '—',
      sublabel: 'Recorded agent runs',
      icon: Search,
      gradient: 'from-chart-4 to-chart-4/50',
    },
    {
      title: 'Completed Runs',
      value: statsData ? String(statsData.completed_queries) : '—',
      sublabel: 'Without errors',
      icon: MessageSquare,
      gradient: 'from-chart-3 to-chart-3/50',
    },
    {
      title: 'Avg Response Time',
      value: formatDuration(statsData?.avg_response_time_ms),
      sublabel: 'Across recorded runs',
      icon: Clock,
      gradient: 'from-chart-5 to-chart-5/50',
    },
    {
      title: 'Success Rate',
      value: statsData?.success_rate !== null && statsData?.success_rate !== undefined
        ? `${statsData.success_rate}%`
        : '—',
      sublabel: 'Completed / total runs',
      icon: TrendingUp,
      gradient: 'from-accent to-primary/50',
    },
  ]

  const recentActivity = statsData
    ? [
        ...statsData.recent_queries.map((q) => ({
          type: 'query' as const,
          text: q.query,
          time: q.started_at,
        })),
        ...statsData.recent_documents.map((d) => ({
          type: 'upload' as const,
          text: d.filename,
          time: d.uploaded_at,
        })),
      ]
        .sort((a, b) => new Date(b.time ?? 0).getTime() - new Date(a.time ?? 0).getTime())
        .slice(0, 6)
    : []

  return (
    <div className="flex flex-col h-screen overflow-hidden">
      {/* Header */}
      <header className="flex items-center justify-between h-14 px-6 border-b border-border bg-background/50 backdrop-blur-sm">
        <div>
          <h1 className="text-lg font-semibold">Dashboard</h1>
          <p className="text-xs text-muted-foreground">
            Overview of your AgentFlow activity
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={loadStats} disabled={isLoading} className="gap-2">
          <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </header>

      <div className="flex-1 overflow-y-auto p-6">
        {error && (
          <Card className="glass mb-6 border-destructive/40">
            <CardContent className="py-4 text-sm text-destructive">
              Could not reach the backend API. Make sure FastAPI and PostgreSQL are running.
            </CardContent>
          </Card>
        )}

        {/* Stats Grid */}
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {stats.map((stat, index) => {
            const Icon = stat.icon
            return (
              <motion.div
                key={stat.title}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.05 }}
              >
                <Card className="glass hover:glow transition-all duration-300">
                  <CardHeader className="flex flex-row items-center justify-between pb-2">
                    <CardTitle className="text-sm font-medium text-muted-foreground">
                      {stat.title}
                    </CardTitle>
                    <div
                      className={`w-10 h-10 rounded-xl bg-gradient-to-br ${stat.gradient} flex items-center justify-center`}
                    >
                      <Icon className="w-5 h-5 text-primary-foreground" />
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="text-3xl font-bold gradient-text">{stat.value}</div>
                    <p className="text-xs text-muted-foreground mt-1">
                      {stat.sublabel}
                    </p>
                  </CardContent>
                </Card>
              </motion.div>
            )
          })}
        </div>

        {/* Recent Activity */}
        <div className="grid gap-4 md:grid-cols-2 mt-6">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 }}
          >
            <Card className="glass h-full">
              <CardHeader>
                <CardTitle className="text-base">Recent Activity</CardTitle>
                <CardDescription>Latest queries and uploads</CardDescription>
              </CardHeader>
              <CardContent>
                {recentActivity.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-6 text-center">
                    No activity recorded yet.
                  </p>
                ) : (
                  <div className="space-y-4">
                    {recentActivity.map((activity, i) => (
                      <div key={i} className="flex items-center gap-3">
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                            activity.type === 'query'
                              ? 'bg-primary/20 text-primary'
                              : 'bg-accent/20 text-accent'
                          }`}
                        >
                          {activity.type === 'query' ? (
                            <Search className="w-4 h-4" />
                          ) : (
                            <FileText className="w-4 h-4" />
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm truncate">{activity.text}</p>
                          <p className="text-xs text-muted-foreground">
                            {formatRelativeTime(activity.time)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </motion.div>

          {/* Quick Actions */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.35 }}
          >
            <Card className="glass h-full">
              <CardHeader>
                <CardTitle className="text-base">Quick Actions</CardTitle>
                <CardDescription>Common tasks and shortcuts</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid gap-3 sm:grid-cols-2">
                  {[
                    { icon: MessageSquare, label: 'New Chat', href: '/' },
                    { icon: FileText, label: 'Upload Document', href: '/documents' },
                    { icon: Layers, label: 'View Runs', href: '/runs' },
                    { icon: Search, label: 'Manage Documents', href: '/documents' },
                  ].map((action, i) => {
                    const Icon = action.icon
                    return (
                      <Link
                        key={i}
                        href={action.href}
                        className="flex items-center gap-3 p-3 rounded-lg bg-secondary/30 border border-border hover:bg-secondary/50 hover:border-primary/30 transition-all"
                      >
                        <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
                          <Icon className="w-5 h-5 text-primary" />
                        </div>
                        <span className="text-sm font-medium">{action.label}</span>
                      </Link>
                    )
                  })}
                </div>
              </CardContent>
            </Card>
          </motion.div>
        </div>
      </div>
    </div>
  )
}
