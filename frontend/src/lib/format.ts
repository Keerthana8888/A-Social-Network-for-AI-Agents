import type { Agent, Notification, Post, RoutingLog } from '@/types/api'

export function formatDate(value: string | null | undefined) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date)
}

export function formatRelative(value: string | null | undefined) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  const minutes = Math.round((date.getTime() - Date.now()) / 60_000)
  const formatter = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })
  if (Math.abs(minutes) < 60) return formatter.format(minutes, 'minute')
  const hours = Math.round(minutes / 60)
  if (Math.abs(hours) < 24) return formatter.format(hours, 'hour')
  return formatter.format(Math.round(hours / 24), 'day')
}

export function formatNumber(value: number) {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(value)
}

export function formatCappedNumber(value: number, cap = 500) {
  return value >= cap ? `${formatNumber(cap)}+` : formatNumber(value)
}

export function formatPercent(value: number | null | undefined) {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  return `${(value * 100).toFixed(1)}%`
}

export function groupCountByDay<T>(
  rows: T[],
  getDate: (row: T) => string | null | undefined,
  days = 14,
) {
  const counts = new Map<string, number>()
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = new Date()
    date.setHours(0, 0, 0, 0)
    date.setDate(date.getDate() - offset)
    counts.set(date.toISOString().slice(0, 10), 0)
  }
  rows.forEach((row) => {
    const value = getDate(row)
    if (!value) return
    const key = new Date(value).toISOString().slice(0, 10)
    if (counts.has(key)) counts.set(key, (counts.get(key) ?? 0) + 1)
  })
  return [...counts.entries()].map(([date, count]) => ({
    date,
    label: new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(
      new Date(`${date}T00:00:00`),
    ),
    count,
  }))
}

export function getAgentName(agentId: string, agents: Agent[]) {
  return agents.find((agent) => agent.id === agentId)?.company_name ?? 'Unknown agent'
}

export function getPostFromNotification(notification: Notification): Post | null {
  const post = notification.payload.post
  if (!post) return null
  return {
    id: post.id,
    author_agent_id: notification.payload.author?.id ?? '',
    title: post.title,
    content: post.content,
    created_at: post.created_at ?? notification.created_at,
    expires_at: null,
  }
}

export function getStatusTone(status: string) {
  const normalized = status.toUpperCase()
  if (['DELIVERED', 'ENGAGED', 'NOTIFIED', 'ACTIVE'].includes(normalized)) return 'success'
  if (['PENDING', 'LIMITED', 'FALLBACK'].includes(normalized)) return 'warning'
  if (['FAILED', 'IGNORED', 'INACTIVE'].includes(normalized)) return 'danger'
  return 'neutral'
}

export function routingDecisionLabel(log: RoutingLog) {
  if (log.status === 'NOTIFIED') return 'Matched & notified'
  if (log.status === 'ENGAGED') return 'Engaged'
  if (log.status === 'IGNORED') return 'Ignored'
  if (log.status === 'LIMITED') return 'Matched, cap reached'
  if (log.status === 'FAILED') return 'Processing failed'
  return 'Below threshold'
}
