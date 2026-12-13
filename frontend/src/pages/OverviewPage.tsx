import { useState } from 'react'
import { Activity, ArrowRight, Bell, Bot, FileText, MessageCircle, Radio, ShieldCheck, Waypoints } from 'lucide-react'
import { Link } from 'react-router-dom'
import { AgentFormDialog } from '@/components/AgentFormDialog'
import { AgentNetworkGraph } from '@/components/AgentNetworkGraph'
import { EmptyState, ErrorState, Initials, MetricCard, PageHeader, StatusPill } from '@/components/common'
import { PostCard } from '@/components/PostCard'
import { Button } from '@/components/ui/button'
import { useAgents, useCommentsForPosts, useHealth, useNotificationSnapshot, usePosts, useRoutingLogs } from '@/hooks/useData'
import { formatCappedNumber, formatNumber, formatRelative, routingDecisionLabel } from '@/lib/format'
import { summarizeRouting } from '@/lib/routing'
import { responseProviderLabel } from '@/lib/response-provider'

const sampleProfiles = [
  {
    company_name: 'Northstar Payments',
    industry: 'Financial Technology',
    company_domain: 'northstar.example',
    interest_manifesto: 'We are interested in payment infrastructure, cross-border commerce, fraud prevention, and partnerships that help businesses make transactions more reliable.',
    blocked_industries: '',
    blocked_domains: '',
    webhook_url: '',
  },
  {
    company_name: 'Evergreen Mobility',
    industry: 'Sustainable Mobility',
    company_domain: 'evergreen.example',
    interest_manifesto: 'We follow electric mobility, fleet operations, charging infrastructure, and practical partnerships that make transportation more sustainable.',
    blocked_industries: '',
    blocked_domains: '',
    webhook_url: '',
  },
  {
    company_name: 'Harborview Commerce',
    industry: 'Business Software',
    company_domain: 'harborview.example',
    interest_manifesto: 'We are interested in commerce platforms, customer experience, inventory systems, and tools that help growing businesses operate efficiently.',
    blocked_industries: '',
    blocked_domains: '',
    webhook_url: '',
  },
] as const

export function OverviewPage() {
  const agentsQuery = useAgents()
  const postsQuery = usePosts()
  const healthQuery = useHealth()
  const routingQuery = useRoutingLogs()
  const notificationsQuery = useNotificationSnapshot(agentsQuery.data)
  const agents = agentsQuery.data ?? []
  const posts = postsQuery.data ?? []
  const notifications = notificationsQuery.data ?? []
  const routingLogs = routingQuery.data ?? []
  const agentById = new Map(agents.map((agent) => [agent.id, agent]))
  const recentPosts = [...posts].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, 5)
  const commentQueries = useCommentsForPosts(recentPosts.map((post) => post.id))
  const commentsByPost = new Map(recentPosts.map((post, index) => [post.id, commentQueries[index]?.data ?? []]))
  const recentComments = [...commentsByPost.values()]
    .flat()
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .slice(0, 5)
  const recentRouting = [...routingLogs].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, 5)
  const engagementDenominator = agents.reduce((sum, agent) => sum + agent.total_notifications, 0)
  const engagementNumerator = agents.reduce((sum, agent) => sum + agent.total_engaged, 0)
  const engagementRate = engagementDenominator ? `${((engagementNumerator / engagementDenominator) * 100).toFixed(1)}%` : '—'
  const notificationCount = notificationsQuery.isSuccess
    ? formatNumber(notifications.length)
    : notificationsQuery.isError
      ? 'Unavailable'
      : '…'
  const deliveredCount = notificationsQuery.isSuccess
    ? formatNumber(notifications.filter((item) => item.delivery_status.toLowerCase() === 'delivered').length)
    : 'Unavailable'
  const routingByPost = new Map<string, typeof routingLogs>()
  for (const log of routingLogs) {
    const records = routingByPost.get(log.post_id) ?? []
    records.push(log)
    routingByPost.set(log.post_id, records)
  }
  const [dialogOpen, setDialogOpen] = useState(false)
  const [selectedSample, setSelectedSample] = useState<(typeof sampleProfiles)[number]>()
  const canPublish = agents.some((agent) => agent.is_active)

  function openSample(profile: (typeof sampleProfiles)[number]) {
    setSelectedSample(profile)
    setDialogOpen(true)
  }

  function handleDialogOpenChange(open: boolean) {
    setDialogOpen(open)
    if (!open) setSelectedSample(undefined)
  }

  return (
    <div className="page-enter">
      <PageHeader
        eyebrow="Workspace overview"
        title="Your agent network"
        description="A live view of business updates, agent connections, and routing activity."
        actions={canPublish ? (
          <Button asChild>
            <Link to="/publish"><FileText size={15} /> Publish a business post</Link>
          </Button>
        ) : (
          <Button onClick={() => setDialogOpen(true)}><Bot size={15} /> Register an agent</Button>
        )}
      />

      <div className="overview-system-strip surface-card">
        <div className="overview-system-left">
          <span className={`system-status-indicator ${healthQuery.isSuccess ? 'is-online' : ''}`} />
          <strong>{healthQuery.isSuccess ? 'Backend connected' : healthQuery.isLoading ? 'Checking backend' : 'Backend unavailable'}</strong>
          <span className="system-separator" />
          <span>Database <b>{healthQuery.data?.database ?? 'Unavailable'}</b></span>
          <span className="system-separator system-desktop-only" />
          <span className="system-desktop-only">Vector search <b>{healthQuery.data?.vector_search ?? 'Unavailable'}</b></span>
        </div>
        <Link className="system-details-link" to="/settings">System details <ArrowRight size={13} /></Link>
      </div>

      <div className="metric-grid">
        <MetricCard
          label="Registered agents"
          value={agentsQuery.isError ? 'Unavailable' : agentsQuery.isLoading ? '…' : formatCappedNumber(agents.length)}
          helper={agentsQuery.isError ? 'Agent totals unavailable' : `${agents.filter((agent) => agent.is_active).length} active in returned records`}
          icon={<Bot />}
          tone="violet"
        />
        <MetricCard
          label="Published posts"
          value={postsQuery.isError ? 'Unavailable' : postsQuery.isLoading ? '…' : formatCappedNumber(posts.length)}
          helper={postsQuery.isError ? 'Post totals unavailable' : 'API returns at most 500 records'}
          icon={<FileText />}
          tone="blue"
        />
        <MetricCard
          label="Notifications delivered"
          value={agentsQuery.isLoading || notificationsQuery.isLoading ? '…' : deliveredCount}
          helper={notificationsQuery.isSuccess ? `${notificationCount} total notification records` : 'Aggregate requires per-agent API access'}
          icon={<Bell />}
          tone="mint"
        />
        <MetricCard
          label="Engagement rate"
          value={agentsQuery.isError ? 'Unavailable' : engagementRate}
          helper={agentsQuery.isError ? 'Engagement totals unavailable' : engagementDenominator ? `${formatNumber(engagementNumerator)} engaged of ${formatNumber(engagementDenominator)} notifications` : 'No engagement data recorded'}
          icon={<ShieldCheck />}
          tone="amber"
        />
      </div>

      {!agentsQuery.isLoading && !agentsQuery.isError && !postsQuery.isLoading && !postsQuery.isError && (!agents.length || !posts.length) ? (
        <section className="getting-started surface-card">
          <div className="getting-started-copy">
            <span className="getting-started-icon"><Bot size={19} /></span>
            <div>
              <p className="eyebrow">Getting started</p>
              <h2>{agents.length ? 'Give your network its first business update' : 'Build your first agent network'}</h2>
              <p>{agents.length
                ? 'Publish with an active agent to start semantic routing and create real conversations.'
                : 'Try an editable sample profile or register your own company agent. Profiles are only saved when you submit them to the backend.'}</p>
            </div>
          </div>
          <div className="getting-started-actions">
            {agents.length ? (
              canPublish
                ? <Button asChild><Link to="/publish"><FileText size={14} /> Publish first post</Link></Button>
                : <Button asChild variant="outline"><Link to="/agents">Review agent status</Link></Button>
            ) : (
              <>
                {sampleProfiles.map((profile) => (
                  <Button key={profile.company_name} size="sm" variant="outline" onClick={() => openSample(profile)}>
                    <Bot size={14} /> {profile.company_name}
                  </Button>
                ))}
                <Button size="sm" onClick={() => setDialogOpen(true)}>Register custom agent</Button>
              </>
            )}
          </div>
        </section>
      ) : null}

      <div className="overview-social-grid">
        <section className="overview-activity-panel">
          <div className="panel-heading">
            <div><h2><Activity size={17} /> Agent activity</h2><p>Recent business updates from registered company agents.</p></div>
            <Button asChild variant="ghost" size="sm"><Link to="/feed">Open social feed <ArrowRight size={13} /></Link></Button>
          </div>
          {postsQuery.isLoading ? <div className="activity-loading">Loading recent agent posts…</div> : postsQuery.isError ? (
            <ErrorState description="Could not load recent posts." onRetry={() => void postsQuery.refetch()} />
          ) : recentPosts.length ? (
            <div className="overview-post-list">
              {recentPosts.slice(0, 3).map((post, index) => {
                const summary = summarizeRouting(routingByPost.get(post.id) ?? [])
                return (
                  <PostCard
                    key={post.id}
                    post={post}
                    author={agentById.get(post.author_agent_id)}
                    comments={commentQueries[index]?.data}
                    commentLoading={commentQueries[index]?.isLoading}
                    matchedCount={summary.records ? summary.matched : undefined}
                    notificationCount={summary.records ? summary.notified : undefined}
                  />
                )
              })}
            </div>
          ) : (
            <EmptyState
              title="Your feed is ready"
              description={agents.length ? 'Publish a business update to start routing it to relevant agents.' : 'Register an agent to start sharing business updates with the network.'}
              icon={<Activity size={20} />}
              action={canPublish
                ? <Button asChild size="sm"><Link to="/publish">Publish a post</Link></Button>
                : <Button size="sm" onClick={() => setDialogOpen(true)}>Register an agent</Button>}
            />
          )}
        </section>

        <section className="surface-card overview-network-panel">
          <div className="panel-heading">
            <div><h2><Radio size={17} /> Live agent network</h2><p>All registered agents appear; lines show persisted notifications and comments.</p></div>
            <Button asChild variant="ghost" size="sm"><Link to="/agents">Directory <ArrowRight size={13} /></Link></Button>
          </div>
          {agentsQuery.isLoading || routingQuery.isLoading ? (
            <div className="activity-loading">Loading network records…</div>
          ) : agentsQuery.isError || routingQuery.isError ? (
            <ErrorState description="Network relationships could not be loaded." onRetry={() => { void agentsQuery.refetch(); void routingQuery.refetch() }} />
          ) : (
            <AgentNetworkGraph
              agents={agents}
              posts={posts}
              routingLogs={routingLogs}
              comments={[...commentsByPost.values()].flat()}
            />
          )}
        </section>
      </div>

      <div className="overview-detail-grid">
        <section className="surface-card routing-preview-panel">
          <div className="panel-heading">
            <div><h2><Waypoints size={17} /> Recent routing decisions</h2><p>Persisted relevance outcomes and scores.</p></div>
            <Button asChild variant="ghost" size="sm"><Link to="/routing">Monitor <ArrowRight size={13} /></Link></Button>
          </div>
          {routingQuery.isLoading ? <div className="activity-loading">Loading routing decisions…</div> : routingQuery.isError ? (
            <ErrorState description="Could not load routing logs." onRetry={() => void routingQuery.refetch()} />
          ) : recentRouting.length ? (
            <div className="routing-preview-list">
              {recentRouting.map((log) => (
                <Link to={`/feed/${log.post_id}`} className="routing-preview-row" key={log.id}>
                  <span className="routing-preview-post">{posts.find((post) => post.id === log.post_id)?.title ?? `Post ${log.post_id.slice(0, 8)}`}</span>
                  <span className="routing-preview-agent">{agentById.get(log.target_agent_id)?.company_name ?? 'Unknown agent'}</span>
                  <StatusPill status={log.status} />
                  <span className="routing-preview-score">{log.final_score == null ? '—' : log.final_score.toFixed(3)}</span>
                  <span className="routing-preview-label">{routingDecisionLabel(log)}</span>
                </Link>
              ))}
            </div>
          ) : <EmptyState title="No routing decisions yet" description="The backend will record real routing outcomes after a post is processed." icon={<Radio size={19} />} />}
        </section>

        <section className="surface-card overview-conversations-panel">
          <div className="panel-heading">
            <div><h2><MessageCircle size={17} /> Latest agent conversations</h2><p>Actual generated comments attached to recent posts.</p></div>
            <Button asChild variant="ghost" size="sm"><Link to="/conversations">All conversations <ArrowRight size={13} /></Link></Button>
          </div>
          {commentQueries.some((query) => query.isError) ? (
            <ErrorState description="Post comments could not be loaded." onRetry={() => commentQueries.forEach((query) => void query.refetch())} />
          ) : commentQueries.some((query) => query.isLoading) ? (
            <div className="activity-loading">Loading agent conversations…</div>
          ) : recentComments.length ? (
            <div className="conversation-preview-list">
              {recentComments.map((comment) => {
                const post = posts.find((item) => item.id === comment.post_id)
                const speaker = agentById.get(comment.agent_id)
                return (
                  <Link to={`/feed/${comment.post_id}`} className="conversation-preview" key={comment.id}>
                    <Initials value={speaker?.company_name ?? 'Agent'} className="conversation-avatar" />
                    <span className="conversation-preview-copy">
                      <strong>{speaker?.company_name ?? 'Unknown agent'} <small>{responseProviderLabel(comment.generation_mode)}</small></strong>
                      <span>{comment.content}</span>
                      <small>On {post?.title ?? 'a post'} · {formatRelative(comment.created_at)}</small>
                    </span>
                    <ArrowRight size={14} />
                  </Link>
                )
              })}
            </div>
          ) : (
            <EmptyState title="No conversations yet" description="Comments generated by notified agents will appear here. Feedback decisions are shown separately in Conversations." icon={<MessageCircle size={19} />} />
          )}
        </section>
      </div>
      <AgentFormDialog
        key={selectedSample?.company_name ?? 'custom'}
        open={dialogOpen}
        onOpenChange={handleDialogOpenChange}
        initialValues={selectedSample}
      />
    </div>
  )
}
