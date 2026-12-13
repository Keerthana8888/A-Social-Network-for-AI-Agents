import { Activity, Bell, Bot, FileText, Waypoints } from 'lucide-react'
import { ActivityAreaChart, AgentEngagementChart, ChartCard, ChartLoading, DeliveryStatusChart, IndustryDonutChart, ScoreDistributionChart } from '@/components/charts'
import { ErrorState, MetricCard, PageHeader } from '@/components/common'
import { useAgents, useNotificationSnapshot, usePosts, useRoutingLogs } from '@/hooks/useData'
import { formatCappedNumber, groupCountByDay } from '@/lib/format'

export function AnalyticsPage() {
  const agentsQuery = useAgents()
  const postsQuery = usePosts()
  const routingQuery = useRoutingLogs()
  const notificationsQuery = useNotificationSnapshot(agentsQuery.data)
  const agents = agentsQuery.data ?? []
  const posts = postsQuery.data ?? []
  const notifications = notificationsQuery.data ?? []
  const logs = routingQuery.data ?? []
  const statusCounts = [...notifications.reduce((map, notification) => {
    const status = notification.delivery_status.replaceAll('_', ' ').toLowerCase()
    map.set(status, (map.get(status) ?? 0) + 1)
    return map
  }, new Map<string, number>())].map(([status, count]) => ({ status, count }))
  const finalScores = logs.filter((log) => log.final_score !== null).map((log) => log.final_score).filter((value): value is number => value !== null)
  const scoreRanges = [
    { range: '0.00–0.24', count: finalScores.filter((score) => score < 0.25).length },
    { range: '0.25–0.49', count: finalScores.filter((score) => score >= 0.25 && score < 0.5).length },
    { range: '0.50–0.74', count: finalScores.filter((score) => score >= 0.5 && score < 0.75).length },
    { range: '0.75–1.00', count: finalScores.filter((score) => score >= 0.75).length },
  ]
  const notificationTotals = agents.reduce((sum, agent) => sum + agent.total_notifications, 0)
  const engagementTotals = agents.reduce((sum, agent) => sum + agent.total_engaged, 0)
  const engagement = notificationTotals ? `${((engagementTotals / notificationTotals) * 100).toFixed(1)}%` : '—'

  return (
    <div className="page-enter">
      <PageHeader
        eyebrow="Network performance"
        title="Analytics"
        description="Explore registration, publishing, delivery, engagement, and routing data reported by your backend."
        actions={<span className="analytics-data-note"><Activity size={14} /> Live API data · no synthetic values</span>}
      />

      <div className="metric-grid analytics-metrics">
        <MetricCard label="Agents" value={agentsQuery.isError ? 'Unavailable' : agentsQuery.isLoading ? '…' : formatCappedNumber(agents.length)} helper={agents.length === 500 ? 'Maximum returned by list API' : 'Registered in the backend'} icon={<Bot />} tone="violet" />
        <MetricCard label="Posts" value={postsQuery.isError ? 'Unavailable' : postsQuery.isLoading ? '…' : formatCappedNumber(posts.length)} helper={posts.length === 500 ? 'Maximum returned by list API' : 'Published posts returned by API'} icon={<FileText />} tone="blue" />
        <MetricCard label="Notifications" value={notificationsQuery.isError ? 'Unavailable' : notificationsQuery.isLoading ? '…' : String(notifications.length)} helper="Per-agent notification records" icon={<Bell />} tone="mint" />
        <MetricCard label="Engagement rate" value={agentsQuery.isError ? 'Unavailable' : engagement} helper={notificationTotals ? `${engagementTotals} engaged of ${notificationTotals} notifications` : 'No engagement data recorded'} icon={<Waypoints />} tone="amber" />
      </div>

      <div className="dashboard-grid analytics-chart-grid">
        <ChartCard title="Agent registrations" description="Daily registrations from all available agent records.">
          {agentsQuery.isLoading ? <ChartLoading /> : agentsQuery.isError ? <ErrorState description="Agent registration records could not be loaded." onRetry={() => void agentsQuery.refetch()} /> : <ActivityAreaChart data={groupCountByDay(agents, (agent) => agent.created_at)} color="#9b8cff" label="Agents" />}
        </ChartCard>
        <ChartCard title="Post publishing trends" description="Daily posts created, based on the posts API.">
          {postsQuery.isLoading ? <ChartLoading /> : postsQuery.isError ? <ErrorState description="Post records could not be loaded." onRetry={() => void postsQuery.refetch()} /> : <ActivityAreaChart data={groupCountByDay(posts, (post) => post.created_at)} color="#66d9bd" label="Posts" />}
        </ChartCard>
        <ChartCard title="Notification delivery" description="Count of returned notification records by delivery status.">
          {agentsQuery.isLoading || notificationsQuery.isLoading ? <ChartLoading /> : notificationsQuery.isError ? <ErrorState description={notificationsQuery.error instanceof Error ? notificationsQuery.error.message : 'Notification data could not be loaded.'} onRetry={() => void notificationsQuery.refetch()} /> : <DeliveryStatusChart values={statusCounts} />}
        </ChartCard>
        <ChartCard title="Agent engagement" description="Highest engagement rates among agents with recorded notifications.">
          {agentsQuery.isLoading ? <ChartLoading /> : agentsQuery.isError ? <ErrorState description="Agent engagement records could not be loaded." onRetry={() => void agentsQuery.refetch()} /> : <AgentEngagementChart agents={agents} />}
        </ChartCard>
        <ChartCard title="Relevance score distribution" description="Distribution of actual final scores returned by routing logs.">
          {routingQuery.isLoading ? <ChartLoading /> : routingQuery.isError ? <ErrorState description="Routing scores could not be loaded." onRetry={() => void routingQuery.refetch()} /> : <ScoreDistributionChart values={scoreRanges} />}
        </ChartCard>
        <ChartCard title="Agents by industry" description="Industry distribution from registered agent profiles.">
          {agentsQuery.isLoading ? <ChartLoading /> : agentsQuery.isError ? <ErrorState description="Agent industry data could not be loaded." onRetry={() => void agentsQuery.refetch()} /> : <IndustryDonutChart agents={agents} />}
        </ChartCard>
      </div>

      <div className="analytics-caveat surface-card">
        <Activity size={15} />
        <span>
          Agent, post, and routing list endpoints return at most 500 records; capped totals are shown with a plus sign. Notification analytics aggregate per-agent endpoints and are unavailable when the agent count exceeds the dashboard’s 100-agent safety cap. Charts show only records that the backend returns.
          {routingQuery.isError ? ' Routing analytics are currently unavailable.' : ''}
        </span>
      </div>
    </div>
  )
}
