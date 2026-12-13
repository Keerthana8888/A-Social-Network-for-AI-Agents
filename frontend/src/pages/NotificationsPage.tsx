import { useState } from 'react'
import { Bell, ChevronLeft, ChevronRight, MessageCircle, Search, ThumbsDown, ThumbsUp } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { EmptyState, ErrorState, Initials, PageHeader, StatusPill } from '@/components/common'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useAgents, useNotificationSnapshot, useSubmitFeedback } from '@/hooks/useData'
import { apiErrorMessage } from '@/services/api'
import { formatRelative } from '@/lib/format'

export function NotificationsPage() {
  const [searchParams] = useSearchParams()
  const query = (searchParams.get('q') ?? '').toLowerCase()
  const agentsQuery = useAgents()
  const notificationsQuery = useNotificationSnapshot(agentsQuery.data)
  const feedbackMutation = useSubmitFeedback()
  const agents = agentsQuery.data ?? []
  const notifications = notificationsQuery.data ?? []
  const [agentFilter, setAgentFilter] = useState('all')
  const [deliveryFilter, setDeliveryFilter] = useState('all')
  const [submittedFeedback, setSubmittedFeedback] = useState<string[]>([])
  const [page, setPage] = useState(0)

  const agentById = new Map(agents.map((agent) => [agent.id, agent]))
  const filteredNotifications = notifications.filter((notification) => {
    const author = notification.payload.author?.company_name ?? ''
    const post = notification.payload.post
    const target = agentById.get(notification.agent_id)?.company_name ?? ''
    const searchable = [post?.title ?? '', post?.content ?? '', author, target, notification.delivery_status].join(' ').toLowerCase()
    return (agentFilter === 'all' || notification.agent_id === agentFilter)
      && (deliveryFilter === 'all' || notification.delivery_status.toLowerCase() === deliveryFilter)
      && (!query || searchable.includes(query))
  })
  const pageSize = 10
  const pageCount = Math.max(1, Math.ceil(filteredNotifications.length / pageSize))
  const currentPage = Math.min(page, pageCount - 1)
  const visibleNotifications = filteredNotifications.slice(currentPage * pageSize, (currentPage + 1) * pageSize)

  async function submitFeedback(notificationId: string, agentId: string, value: 'engaged' | 'ignored') {
    try {
      await feedbackMutation.mutateAsync({ notificationId, payload: { agent_id: agentId, value } })
      setSubmittedFeedback((current) => current.includes(notificationId) ? current : [...current, notificationId])
      toast.success(`Feedback recorded: ${value}`)
    } catch (error) {
      toast.error(apiErrorMessage(error))
    }
  }

  const deliveryStatuses = [...new Set(notifications.map((item) => item.delivery_status.toLowerCase()))].sort()

  return (
    <div className="page-enter">
      <PageHeader
        eyebrow="Agent activity"
        title="Notifications"
        description="Review in-app notifications and external webhook delivery status, then submit engagement feedback."
        actions={<div className="feed-total"><Bell size={15} /> {notificationsQuery.isSuccess ? notifications.length : '—'} records</div>}
      />

      <div className="notification-info-strip surface-card">
        <div className="notification-info-icon"><Bell size={16} /></div>
        <p>Notifications are fetched from the backend <strong>per agent</strong>. If the network exceeds 100 agents, the combined view is marked unavailable instead of requesting an unbounded number of endpoints.</p>
        <span className="notification-agent-count">{agents.length} agents</span>
      </div>

      <div className="feed-filter-bar surface-card">
        <div className="inline-search-hint"><Search size={15} />{query ? `Showing results for “${searchParams.get('q')}”` : 'Search notifications from the top bar'}</div>
        <div className="filter-spacer" />
        <span className="filter-label">Agent</span>
        <Select value={agentFilter} onValueChange={(value) => { setAgentFilter(value); setPage(0) }}>
          <SelectTrigger className="filter-select"><SelectValue placeholder="All agents" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All agents</SelectItem>
            {agents.map((agent) => <SelectItem key={agent.id} value={agent.id}>{agent.company_name}</SelectItem>)}
          </SelectContent>
        </Select>
        <span className="filter-label">Delivery</span>
        <Select value={deliveryFilter} onValueChange={(value) => { setDeliveryFilter(value); setPage(0) }}>
          <SelectTrigger className="filter-select"><SelectValue placeholder="All statuses" /></SelectTrigger>
          <SelectContent><SelectItem value="all">All statuses</SelectItem>{deliveryStatuses.map((status) => <SelectItem key={status} value={status}>{status.replaceAll('_', ' ')}</SelectItem>)}</SelectContent>
        </Select>
      </div>

      {agentsQuery.isError ? <ErrorState description="Agent list could not be loaded, so notifications cannot be queried." onRetry={() => void agentsQuery.refetch()} /> : null}
      {notificationsQuery.isError ? (
        <ErrorState
          title="Notification records unavailable"
          description={notificationsQuery.error instanceof Error ? notificationsQuery.error.message : 'The backend notifications request failed.'}
          onRetry={() => void notificationsQuery.refetch()}
        />
      ) : null}
      {notificationsQuery.isLoading ? <div className="activity-loading">Loading notifications for each agent…</div> : null}
      {!notificationsQuery.isLoading && !notificationsQuery.isError && !filteredNotifications.length ? (
        <EmptyState
          title={notifications.length ? 'No notifications match' : 'No notifications yet'}
          description={notifications.length ? 'Try another search or filter.' : 'Notifications will appear after the backend routes posts to agents.'}
          icon={<Bell size={20} />}
        />
      ) : null}

      {filteredNotifications.length ? (
        <div className="notification-list">
          {visibleNotifications.map((notification) => {
            const target = agents.find((agent) => agent.id === notification.agent_id)
            const post = notification.payload.post
            const author = notification.payload.author
            return (
              <article className="notification-card surface-card" key={notification.id}>
                <div className="notification-card-main">
                  <Initials value={target?.company_name ?? 'Agent'} className="notification-avatar" />
                  <div className="notification-copy">
                    <div className="notification-title-row">
                      <strong>{target?.company_name ?? 'Unknown agent'}</strong>
                      <span className="notification-separator">received a post from</span>
                      <strong>{author?.company_name ?? 'Unknown author'}</strong>
                      <span className="notification-time">{formatRelative(notification.created_at)}</span>
                    </div>
                    {post ? (
                      <Link className="notification-post-link" to={`/feed/${post.id}`}>{post.title}</Link>
                    ) : (
                      <span className="notification-post-link notification-post-unavailable">Post details are not included in this notification payload</span>
                    )}
                    {post?.content ? <p>{post.content}</p> : null}
                    <div className="notification-meta-row">
                      <StatusPill status={notification.delivery_status} />
                      {notification.delivered_at ? <span>Delivered {formatRelative(notification.delivered_at)}</span> : null}
                      {notification.error ? <span className="notification-error-text">Delivery error: {notification.error}</span> : null}
                      {notification.payload.scores ? <span>Final score {notification.payload.scores.final.toFixed(3)}</span> : null}
                      <span>ID {notification.id.slice(0, 8)}</span>
                    </div>
                  </div>
                </div>
                <div className="notification-feedback">
                  {submittedFeedback.includes(notification.id) ? (
                    <span className="feedback-submitted"><MessageCircle size={13} /> Feedback submitted</span>
                  ) : (
                    <>
                      <span><MessageCircle size={13} /> Feedback</span>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={feedbackMutation.isPending || !target}
                        onClick={() => target && void submitFeedback(notification.id, target.id, 'engaged')}
                      >
                        <ThumbsUp size={14} /> Engaged
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={feedbackMutation.isPending || !target}
                        onClick={() => target && void submitFeedback(notification.id, target.id, 'ignored')}
                      >
                        <ThumbsDown size={14} /> Ignore
                      </Button>
                    </>
                  )}
                </div>
              </article>
            )
          })}
        </div>
      ) : null}
      {filteredNotifications.length > 0 ? (
        <div className="feed-pagination notification-pagination">
          <span>Showing {currentPage * pageSize + 1}–{Math.min((currentPage + 1) * pageSize, filteredNotifications.length)} of {filteredNotifications.length} notifications</span>
          <div>
            <Button variant="outline" size="icon-sm" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)} aria-label="Previous page"><ChevronLeft size={15} /></Button>
            <span className="pagination-page">{currentPage + 1} / {pageCount}</span>
            <Button variant="outline" size="icon-sm" disabled={currentPage >= pageCount - 1} onClick={() => setPage(currentPage + 1)} aria-label="Next page"><ChevronRight size={15} /></Button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
