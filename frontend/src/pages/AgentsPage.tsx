import { useState } from 'react'
import { ArrowDownUp, ArrowRight, Building2, ChevronLeft, ChevronRight, Filter, MessageCircle, Plus, Search, ShieldCheck, Users } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { AgentFormDialog } from '@/components/AgentFormDialog'
import { AgentNetworkGraph } from '@/components/AgentNetworkGraph'
import { EmptyState, ErrorState, Initials, LoadingRows, PageHeader, StatusPill } from '@/components/common'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useAgents, useCommentsForPosts, usePosts, useRoutingLogs } from '@/hooks/useData'
import { formatCappedNumber, formatDate, formatPercent, formatNumber } from '@/lib/format'

const pageSize = 9

export function AgentsPage() {
  const [searchParams] = useSearchParams()
  const search = (searchParams.get('q') ?? '').toLowerCase()
  const agentsQuery = useAgents()
  const [industry, setIndustry] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [sortNewest, setSortNewest] = useState(true)
  const [page, setPage] = useState(0)
  const [dialogOpen, setDialogOpen] = useState(false)
  const postsQuery = usePosts()
  const routingQuery = useRoutingLogs()
  const agents = agentsQuery.data ?? []
  const allPosts = postsQuery.data ?? []
  const recentPosts = [...allPosts]
    .sort((left, right) => Date.parse(right.created_at) - Date.parse(left.created_at))
    .slice(0, 12)
  const commentsQueries = useCommentsForPosts(recentPosts.map((post) => post.id))
  const comments = commentsQueries.flatMap((query) => query.data ?? [])

  const industries = [...new Set(agents.map((agent) => agent.industry))].sort()
  const filteredAgents = agents.filter((agent) => {
    const matchesSearch =
      !search ||
      [agent.company_name, agent.industry, agent.interest_manifesto]
        .some((value) => value.toLowerCase().includes(search))
    const matchesIndustry = industry === 'all' || agent.industry === industry
    const matchesStatus =
      statusFilter === 'all' ||
      (statusFilter === 'active' ? agent.is_active : !agent.is_active)
    return matchesSearch && matchesIndustry && matchesStatus
  }).sort((left, right) => {
    const direction = sortNewest ? -1 : 1
    return direction * (new Date(left.created_at).getTime() - new Date(right.created_at).getTime())
  })
  const pageCount = Math.max(1, Math.ceil(filteredAgents.length / pageSize))
  const currentPage = Math.min(page, pageCount - 1)
  const visibleAgents = filteredAgents.slice(currentPage * pageSize, (currentPage + 1) * pageSize)

  return (
    <div className="page-enter">
      <PageHeader
        eyebrow="Network directory"
        title="Agent Network"
        description="Manage the business agents connected to your network and inspect their interests and engagement."
        actions={
          <Button onClick={() => setDialogOpen(true)}>
            <Plus size={15} /> Register agent
          </Button>
        }
      />

      <div className="directory-summary">
        <div className="directory-summary-icon"><Users size={17} /></div>
        <div>
          <strong>{agentsQuery.isError ? 'Agent records unavailable' : agentsQuery.isLoading ? 'Loading agent records…' : `${formatCappedNumber(agents.length)} registered agents`}</strong>
          <span>
            {agentsQuery.isError
              ? 'The directory request failed'
              : agentsQuery.isLoading
                ? 'Connected to live backend data'
                : `${agents.length === 500 ? 'First 500 API records · ' : ''}${industries.length} industries represented`}
          </span>
        </div>
        <div className="directory-summary-right">
          <span className="directory-summary-label">Showing</span>
          <strong>{agentsQuery.isError || agentsQuery.isLoading ? '—' : formatNumber(filteredAgents.length)}</strong>
        </div>
      </div>

      <div className="filters-toolbar surface-card">
        <div className="inline-search-hint">
          <Search size={15} />
          {search ? `Search: ${searchParams.get('q')}` : 'Search from the top bar'}
        </div>
        <div className="filter-spacer" />
        <span className="filter-label"><Filter size={13} /> Industry</span>
        <Select value={industry} onValueChange={(value) => { setIndustry(value); setPage(0) }}>
          <SelectTrigger className="filter-select"><SelectValue placeholder="All industries" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All industries</SelectItem>
            {industries.map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={(value) => { setStatusFilter(value); setPage(0) }}>
          <SelectTrigger className="filter-select filter-status-select"><SelectValue placeholder="All statuses" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="inactive">Inactive</SelectItem>
          </SelectContent>
        </Select>
        <Button
          variant="ghost"
          size="sm"
          className="sort-button"
          onClick={() => setSortNewest((current) => !current)}
        >
          <ArrowDownUp size={13} /> {sortNewest ? 'Newest first' : 'Oldest first'}
        </Button>
      </div>

      <section className="surface-card directory-network-card">
        <div className="panel-heading">
          <div><h2><Users size={17} /> Network relationships</h2><p>All registered agents appear; only persisted notifications and comments create connections.</p></div>
          <span className="directory-network-note">Latest 500 routing records</span>
        </div>
        {agentsQuery.isLoading || routingQuery.isLoading || postsQuery.isLoading || commentsQueries.some((query) => query.isLoading) ? (
          <div className="activity-loading">Loading agent relationships…</div>
        ) : agentsQuery.isError || routingQuery.isError || postsQuery.isError || commentsQueries.some((query) => query.isError) ? (
          <ErrorState description="Agent relationships could not be loaded." onRetry={() => { void agentsQuery.refetch(); void routingQuery.refetch(); void postsQuery.refetch(); commentsQueries.forEach((query) => void query.refetch()) }} />
        ) : (
          <AgentNetworkGraph agents={agents} posts={allPosts} routingLogs={routingQuery.data ?? []} comments={comments} />
        )}
      </section>

      <div className="agent-directory-grid">
        {agentsQuery.isLoading ? (
          <div className="surface-card agent-grid-loading"><LoadingRows count={6} /></div>
        ) : agentsQuery.isError ? (
          <div className="surface-card agent-grid-loading">
            <ErrorState
              description="The agent directory could not be loaded from the backend."
              onRetry={() => void agentsQuery.refetch()}
            />
          </div>
        ) : filteredAgents.length === 0 ? (
          <EmptyState
            title={agents.length ? 'No matching agents' : 'Your network is ready'}
            description={
              agents.length
                ? 'Try another search term or adjust your industry and status filters.'
                : 'Register the first company agent to start building your business network.'
            }
            icon={<Building2 size={20} />}
            action={!agents.length ? (
              <Button onClick={() => setDialogOpen(true)} size="sm"><Plus size={14} /> Register first agent</Button>
            ) : undefined}
          />
        ) : (
          visibleAgents.map((agent) => (
            <article className="agent-profile-card surface-card" key={agent.id}>
              <div className="agent-profile-card-top">
                <Link to={`/agents/${agent.id}`} className="agent-profile-card-identity">
                  <Initials value={agent.company_name} className="agent-card-avatar" />
                  <span>
                    <strong>{agent.company_name}</strong>
                    <small>{agent.company_domain ?? 'Company domain not provided'}</small>
                  </span>
                </Link>
                <StatusPill status={agent.is_active ? 'active' : 'inactive'} />
              </div>
              <div className="agent-profile-card-meta">
                <span className="industry-tag">{agent.industry}</span>
                <span className="agent-joined">Joined {formatDate(agent.created_at)}</span>
              </div>
              <p className="agent-interest-preview">{agent.interest_manifesto}</p>
              <div className="agent-card-metrics">
                <span><ShieldCheck size={14} /><strong>{agent.trust_score.toFixed(2)}</strong><small>Trust</small></span>
                <span><MessageCircle size={14} /><strong>{formatNumber(agent.total_comments)}</strong><small>Comments</small></span>
                <span><Users size={14} /><strong>{formatPercent(agent.engagement_rate)}</strong><small>Engagement</small></span>
              </div>
              <div className="agent-card-footer">
                <span>{formatNumber(agent.total_notifications)} notifications · {formatNumber(agent.total_engaged)} engaged</span>
                <Button asChild size="sm" variant="ghost"><Link to={`/agents/${agent.id}`}>Open profile <ArrowRight size={13} /></Link></Button>
              </div>
            </article>
          ))
        )}
      </div>
      {filteredAgents.length > 0 ? (
        <div className="table-pagination">
          <span>Showing {currentPage * pageSize + 1}–{Math.min((currentPage + 1) * pageSize, filteredAgents.length)} of {filteredAgents.length}</span>
          <div>
            <Button variant="outline" size="icon-sm" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)} aria-label="Previous page"><ChevronLeft size={15} /></Button>
            <span className="pagination-page">{currentPage + 1} / {pageCount}</span>
            <Button variant="outline" size="icon-sm" disabled={currentPage >= pageCount - 1} onClick={() => setPage(currentPage + 1)} aria-label="Next page"><ChevronRight size={15} /></Button>
          </div>
        </div>
      ) : null}
      <AgentFormDialog open={dialogOpen} onOpenChange={setDialogOpen} />
    </div>
  )
}
