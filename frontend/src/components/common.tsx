import type { ReactNode } from 'react'
import { AlertCircle, ArrowRight, Building2, RefreshCw } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string
  title: string
  description: string
  actions?: ReactNode
}) {
  return (
    <div className="page-header">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="page-title">{title}</h1>
        <p className="page-description">{description}</p>
      </div>
      {actions ? <div className="page-actions">{actions}</div> : null}
    </div>
  )
}

export function SectionHeading({
  title,
  description,
  action,
}: {
  title: string
  description?: string
  action?: ReactNode
}) {
  return (
    <div className="section-heading">
      <div>
        <h2>{title}</h2>
        {description ? <p>{description}</p> : null}
      </div>
      {action}
    </div>
  )
}

export function MetricCard({
  label,
  value,
  helper,
  icon,
  tone = 'violet',
  loading = false,
}: {
  label: string
  value: string
  helper: string
  icon: ReactNode
  tone?: 'violet' | 'mint' | 'blue' | 'amber'
  loading?: boolean
}) {
  return (
    <Card className="metric-card">
      <CardContent className="metric-card-content">
        <div className="metric-head">
          <span className="metric-label">{label}</span>
          <span className={cn('metric-icon', `tone-${tone}`)}>{icon}</span>
        </div>
        {loading ? (
          <Skeleton className="metric-value-skeleton" />
        ) : (
          <div className="metric-value">{value}</div>
        )}
        <div className="metric-helper">{helper}</div>
      </CardContent>
    </Card>
  )
}

export function StatusPill({
  status,
  className,
}: {
  status: string
  className?: string
}) {
  const normalized = status.toLowerCase().replaceAll('_', ' ')
  const tone =
    ['active', 'delivered', 'engaged', 'notified', 'online', 'groq generated', 'ollama generated'].includes(normalized)
      ? 'success'
      : ['pending', 'limited', 'fallback', 'deterministic fallback'].includes(normalized)
        ? 'warning'
        : ['failed', 'ignored', 'inactive', 'offline'].includes(normalized)
          ? 'danger'
          : 'neutral'
  return (
    <span className={cn('status-pill', `status-${tone}`, className)}>
      <span className="status-dot" />
      {normalized}
    </span>
  )
}

export function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string
  description: string
  action?: ReactNode
  icon?: ReactNode
}) {
  return (
    <div className="empty-state">
      <div className="empty-icon">{icon ?? <Building2 size={20} />}</div>
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  )
}

export function ErrorState({
  title = 'Could not load this data',
  description,
  onRetry,
}: {
  title?: string
  description: string
  onRetry?: () => void
}) {
  return (
    <div className="error-state" role="alert">
      <AlertCircle size={18} />
      <div>
        <strong>{title}</strong>
        <p>{description}</p>
      </div>
      {onRetry ? (
        <Button size="sm" variant="outline" onClick={onRetry}>
          <RefreshCw size={14} />
          Retry
        </Button>
      ) : null}
    </div>
  )
}

export function LoadingRows({ count = 4 }: { count?: number }) {
  return (
    <div className="loading-rows" aria-label="Loading">
      {Array.from({ length: count }, (_, index) => (
        <div className="loading-row" key={index}>
          <Skeleton className="loading-avatar" />
          <div className="loading-lines">
            <Skeleton className="loading-line loading-line-wide" />
            <Skeleton className="loading-line loading-line-short" />
          </div>
          <Skeleton className="loading-chip" />
        </div>
      ))}
    </div>
  )
}

export function ViewAllLink({ to, label = 'View all' }: { to: string; label?: string }) {
  return (
    <Button asChild size="sm" variant="ghost" className="view-all-link">
      <Link to={to}>
        {label}
        <ArrowRight size={14} />
      </Link>
    </Button>
  )
}

export function Initials({
  value,
  className,
}: {
  value: string
  className?: string
}) {
  const initials = value
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('')
  return <span className={cn('initials-avatar', className)}>{initials || 'A'}</span>
}
