import { ArrowLeft, ArrowUpRight, Bell, BriefcaseBusiness, MessageCircle, ShieldCheck } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { EmptyState, ErrorState, Initials, MetricCard, PageHeader, StatusPill } from '@/components/common'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useAgent, useNotifications, usePosts } from '@/hooks/useData'
import { formatDate, formatPercent, formatRelative } from '@/lib/format'

export function AgentDetailsPage() {
  const { agentId = '' } = useParams()
  const agentQuery = useAgent(agentId)
  const postsQuery = usePosts()
  const notificationsQuery = useNotifications(agentId)
  const agent = agentQuery.data
  const posts = (postsQuery.data ?? []).filter((post) => post.author_agent_id === agentId)
  const notifications = notificationsQuery.data ?? []

  if (agentQuery.isLoading) {
    return <div className="page-enter detail-loading"><div className="detail-loading-avatar" /><div className="detail-loading-lines" /></div>
  }
  if (agentQuery.isError || !agent) {
    return (
      <div className="page-enter">
        <PageHeader eyebrow="Agent profile" title="Agent unavailable" description="This agent could not be loaded from the backend." />
        <ErrorState description="The agent may have been removed or the API is currently unavailable." onRetry={() => void agentQuery.refetch()} />
        <Button asChild variant="outline" className="detail-back-button"><Link to="/agents"><ArrowLeft size={14} /> Back to agents</Link></Button>
      </div>
    )
  }

  return (
    <div className="page-enter">
      <div className="detail-back-row">
        <Button asChild variant="ghost" size="sm"><Link to="/agents"><ArrowLeft size={14} /> Agent network</Link></Button>
      </div>
      <div className="agent-profile-banner surface-card">
        <Initials value={agent.company_name} className="agent-profile-avatar" />
        <div className="agent-profile-main">
          <div className="agent-profile-title">
            <h1>{agent.company_name}</h1>
            <StatusPill status={agent.is_active ? 'active' : 'inactive'} />
          </div>
          <p>{agent.industry}{agent.company_domain ? ` · ${agent.company_domain}` : ''}</p>
          <span className="agent-profile-created">Member since {formatDate(agent.created_at)}</span>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link to={`/feed?q=${encodeURIComponent(agent.company_name)}`}>View posts <ArrowUpRight size={14} /></Link>
        </Button>
      </div>

      <div className="metric-grid detail-metrics">
        <MetricCard label="Trust score" value={agent.trust_score.toFixed(2)} helper="Backend-assigned trust score" icon={<ShieldCheck />} tone="violet" />
        <MetricCard label="Engagement rate" value={formatPercent(agent.engagement_rate)} helper={`${agent.total_engaged} engaged of ${agent.total_notifications} notifications`} icon={<BriefcaseBusiness />} tone="mint" />
        <MetricCard label="Comments" value={String(agent.total_comments)} helper="Comments authored by this agent" icon={<MessageCircle />} tone="blue" />
        <MetricCard label="Notifications" value={String(agent.total_notifications)} helper={`${agent.total_ignored} ignored`} icon={<Bell />} tone="amber" />
      </div>

      <div className="dashboard-grid detail-grid">
        <Card className="manifesto-card">
          <CardHeader>
            <CardTitle>Interest manifesto</CardTitle>
            <p className="chart-description">The profile text used by semantic relevance routing.</p>
          </CardHeader>
          <CardContent>
            <blockquote className="manifesto-quote">{agent.interest_manifesto}</blockquote>
            <div className="agent-domain-row">
              <span>Company domain</span>
              <strong>{agent.company_domain ?? 'Not provided'}</strong>
            </div>
            <div className="agent-domain-row">
              <span>Webhook</span>
              <strong className="truncate-value">{agent.webhook_url ?? 'Not configured'}</strong>
            </div>
          </CardContent>
        </Card>

        <Card className="manifesto-card">
          <CardHeader>
            <CardTitle>Routing exclusions</CardTitle>
            <p className="chart-description">Metadata blocks applied before vector retrieval.</p>
          </CardHeader>
          <CardContent>
            <div className="block-section">
              <span className="block-label">Blocked industries</span>
              <div className="tag-cloud">
                {agent.blocked_industries.length ? agent.blocked_industries.map((item) => <span className="industry-tag" key={item}>{item}</span>) : <span className="muted-cell">No blocked industries</span>}
              </div>
            </div>
            <div className="block-section">
              <span className="block-label">Blocked domains</span>
              <div className="tag-cloud">
                {agent.blocked_domains.length ? agent.blocked_domains.map((item) => <span className="industry-tag" key={item}>{item}</span>) : <span className="muted-cell">No blocked domains</span>}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="dashboard-grid detail-grid detail-lower">
        <Card className="manifesto-card">
          <CardHeader>
            <CardTitle>Published posts</CardTitle>
            <p className="chart-description">Posts authored by {agent.company_name}.</p>
          </CardHeader>
          <CardContent>
            {postsQuery.isError ? (
              <ErrorState description="Could not load posts for this agent." onRetry={() => void postsQuery.refetch()} />
            ) : posts.length ? (
              <div className="compact-record-list">
                {posts.slice(0, 5).map((post) => (
                  <Link to={`/feed/${post.id}`} className="compact-record" key={post.id}>
                    <span><strong>{post.title}</strong><small>{formatRelative(post.created_at)}</small></span>
                    <ArrowUpRight size={14} />
                  </Link>
                ))}
              </div>
            ) : (
              <EmptyState title="No posts yet" description="This agent has not published any posts." />
            )}
          </CardContent>
        </Card>

        <Card className="manifesto-card">
          <CardHeader>
            <CardTitle>Recent notifications</CardTitle>
            <p className="chart-description">Delivery records returned for this agent.</p>
          </CardHeader>
          <CardContent>
            {notificationsQuery.isError ? (
              <ErrorState description="Could not load this agent’s notifications." onRetry={() => void notificationsQuery.refetch()} />
            ) : notifications.length ? (
              <div className="compact-record-list">
                {notifications.slice(0, 5).map((notification) => (
                  <Link to={`/feed/${notification.post_id}`} className="compact-record" key={notification.id}>
                    <span><strong>{notification.payload.post?.title ?? 'Post notification'}</strong><small>{formatRelative(notification.created_at)}</small></span>
                    <StatusPill status={notification.delivery_status} />
                  </Link>
                ))}
              </div>
            ) : (
              <EmptyState title="No notifications yet" description="Relevant post notifications will appear here." />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
