import { useState } from 'react'
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, CircleHelp, Database, Network, Sparkles, Waypoints } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { ChartCard, ChartLoading, ScoreDistributionChart } from '@/components/charts'
import { EmptyState, ErrorState, PageHeader, StatusPill } from '@/components/common'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useAgents, usePosts, useRoutingLogs } from '@/hooks/useData'
import { formatCappedNumber, formatRelative } from '@/lib/format'

const threshold = 0.75

export function RoutingPage() {
  const [searchParams] = useSearchParams()
  const query = (searchParams.get('q') ?? '').toLowerCase()
  const logsQuery = useRoutingLogs()
  const agentsQuery = useAgents()
  const postsQuery = usePosts()
  const [statusFilter, setStatusFilter] = useState('all')
  const [postFilter, setPostFilter] = useState('all')
  const [ascending, setAscending] = useState(false)
  const [page, setPage] = useState(0)
  const logs = logsQuery.data ?? []
  const agents = agentsQuery.data ?? []
  const posts = postsQuery.data ?? []
  const agentById = new Map(agents.map((agent) => [agent.id, agent]))
  const postById = new Map(posts.map((post) => [post.id, post]))
  const selectedLogs = postFilter === 'all' ? logs : logs.filter((log) => log.post_id === postFilter)

  const filteredLogs = [...selectedLogs]
    .filter((log) => {
      const searchable = [
        agentById.get(log.target_agent_id)?.company_name ?? '',
        postById.get(log.post_id)?.title ?? '',
        log.status,
      ].join(' ').toLowerCase()
      return (statusFilter === 'all' || log.status.toLowerCase() === statusFilter)
        && (!query || searchable.includes(query))
    })
    .sort((left, right) => (ascending ? 1 : -1) * (Date.parse(left.created_at) - Date.parse(right.created_at)))
  const pageSize = 15
  const pageCount = Math.max(1, Math.ceil(filteredLogs.length / pageSize))
  const currentPage = Math.min(page, pageCount - 1)
  const visibleLogs = filteredLogs.slice(currentPage * pageSize, (currentPage + 1) * pageSize)

  const vectorRows = selectedLogs.filter((log) => log.vector_similarity_score !== null)
  const rerankedRows = selectedLogs.filter((log) => log.reranking_score !== null)
  const notifiedRows = selectedLogs.filter((log) => ['NOTIFIED', 'ENGAGED', 'IGNORED'].includes(log.status))
  const qualifiedRows = selectedLogs.filter((log) => ['NOTIFIED', 'ENGAGED', 'IGNORED', 'LIMITED'].includes(log.status))
  const notNotifiedRows = selectedLogs.filter((log) => ['NOT_MATCHED', 'FAILED', 'LIMITED'].includes(log.status))
  const notifiedTargets = new Set(notifiedRows.map((log) => log.target_agent_id)).size
  const scores = selectedLogs.flatMap((log) => log.final_score === null ? [] : [log.final_score])
  const scoreDistribution = [
    { range: '0.00–0.24', count: scores.filter((score) => score < 0.25).length },
    { range: '0.25–0.49', count: scores.filter((score) => score >= 0.25 && score < 0.5).length },
    { range: '0.50–0.74', count: scores.filter((score) => score >= 0.5 && score < threshold).length },
    { range: '0.75–1.00', count: scores.filter((score) => score >= threshold).length },
  ]
  const statuses = [...new Set(selectedLogs.map((log) => log.status.toLowerCase()))].sort()
  const recentTimeline = [...selectedLogs]
    .sort((left, right) => Date.parse(right.created_at) - Date.parse(left.created_at))
    .slice(0, 7)

  return (
    <div className="page-enter">
      <PageHeader
        eyebrow="Relevance engine"
        title="AI Routing Insights"
        description="Inspect the three-stage relevance pipeline using routing records returned by your backend."
        actions={<div className="routing-threshold-chip"><span>Relevance threshold</span><strong>≥ {threshold.toFixed(2)}</strong><small>documented default; runtime override not exposed</small></div>}
      />

      <div className="routing-pipeline surface-card">
        <div className="pipeline-heading"><div><span className="eyebrow">HOW A POST IS ROUTED</span><h2>Three stages. One relevant connection.</h2></div><p>AI inference runs on the FastAPI backend. This dashboard visualizes only persisted routing data.</p></div>
        <div className="pipeline-stages">
          <div className="pipeline-stage">
            <span className="pipeline-stage-index">01</span><div className="pipeline-stage-icon stage-violet"><Database size={18} /></div>
            <div className="pipeline-stage-copy"><strong>SQL metadata filtering</strong><p>Inactive, author, trust, and blocked-industry/domain rules determine eligibility.</p><span className="pipeline-stage-value">Per-agent eligibility and SQL exclusion reasons are not returned by the API.</span></div>
          </div>
          <div className="pipeline-connector" />
          <div className="pipeline-stage">
            <span className="pipeline-stage-index">02</span><div className="pipeline-stage-icon stage-blue"><Network size={18} /></div>
            <div className="pipeline-stage-copy"><strong>Hybrid dense + lexical retrieval</strong><p>Backend fuses embeddings with SQLite BM25 or PostgreSQL full-text matches, then persists cosine similarity.</p><span className="pipeline-stage-value">Documented top-K: 50 · {logsQuery.isError ? 'score records unavailable' : logsQuery.isLoading ? 'Loading score records…' : `${formatCappedNumber(vectorRows.length)} scored records`}</span></div>
          </div>
          <div className="pipeline-connector" />
          <div className="pipeline-stage">
            <span className="pipeline-stage-index">03</span><div className="pipeline-stage-icon stage-mint"><Sparkles size={18} /></div>
            <div className="pipeline-stage-copy"><strong>Cross-Encoder reranking</strong><p>Retrieved candidates are reranked; final score is compared with the backend threshold.</p><span className="pipeline-stage-value">{logsQuery.isError ? 'Reranking data unavailable' : logsQuery.isLoading ? 'Loading reranking data…' : `${formatCappedNumber(rerankedRows.length)} reranked · ${formatCappedNumber(qualifiedRows.length)} qualified outcomes recorded`}</span></div>
          </div>
        </div>
      </div>

      <div className="routing-metrics-grid">
        <div className="routing-metric surface-card"><span>Total candidate records</span><strong>{logsQuery.isError ? 'Unavailable' : logsQuery.isLoading ? '…' : formatCappedNumber(selectedLogs.length)}</strong><small>{postFilter === 'all' ? 'Returned routing log rows; may include failed candidates' : 'Routing records for selected post'}</small></div>
        <div className="routing-metric surface-card"><span>SQL eligible candidates</span><strong>Not exposed</strong><small>Eligibility totals are not persisted in the API response</small></div>
        <div className="routing-metric surface-card"><span>Retrieved candidates</span><strong>{logsQuery.isError ? 'Unavailable' : logsQuery.isLoading ? '…' : formatCappedNumber(vectorRows.length)}</strong><small>Records with cosine similarity</small></div>
        <div className="routing-metric surface-card"><span>Reranked candidates</span><strong>{logsQuery.isError ? 'Unavailable' : logsQuery.isLoading ? '…' : formatCappedNumber(rerankedRows.length)}</strong><small>Records with Cross-Encoder score</small></div>
        <div className="routing-metric surface-card"><span>Agents notified</span><strong>{logsQuery.isError ? 'Unavailable' : logsQuery.isLoading ? '…' : formatCappedNumber(notifiedTargets)}</strong><small>Unique targets with notification or feedback status</small></div>
        <div className="routing-metric surface-card"><span>Qualified routing decisions</span><strong>{logsQuery.isError ? 'Unavailable' : logsQuery.isLoading ? '…' : formatCappedNumber(qualifiedRows.length)}</strong><small>Recorded as notified, engaged, ignored, or limited</small></div>
        <div className="routing-metric surface-card"><span>Below threshold</span><strong>{logsQuery.isError ? 'Unavailable' : logsQuery.isLoading ? '…' : formatCappedNumber(scores.filter((score) => score < threshold).length)}</strong><small>Scored records below documented default</small></div>
      </div>

      <section className="surface-card routing-outcomes-panel">
        <div className="panel-heading">
          <div><h2><Waypoints size={17} /> Notified and other recorded outcomes</h2><p>Target agents and reasons are shown only where the routing log provides a persisted outcome.</p></div>
          <Select value={postFilter} onValueChange={(value) => { setPostFilter(value); setPage(0) }}>
            <SelectTrigger className="filter-select routing-post-select"><SelectValue placeholder="All posts" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All posts</SelectItem>
              {posts.map((post) => <SelectItem key={post.id} value={post.id}>{post.title}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        {logsQuery.isLoading || agentsQuery.isLoading ? <div className="activity-loading">Loading routing outcomes…</div> : null}
        {logsQuery.isError || agentsQuery.isError ? <ErrorState description="Routing outcomes are unavailable." onRetry={() => { void logsQuery.refetch(); void agentsQuery.refetch() }} /> : null}
        {!logsQuery.isLoading && !logsQuery.isError && !agentsQuery.isLoading && !agentsQuery.isError ? (
          <div className="routing-outcome-columns">
            <div>
              <h3>Notified agents <span>{notifiedRows.length}</span></h3>
              {notifiedRows.length ? notifiedRows.slice(0, 8).map((log) => (
                <div className="routing-outcome-row" key={log.id}>
                  <span><strong>{agentById.get(log.target_agent_id)?.company_name ?? `Agent ${log.target_agent_id.slice(0, 8)}`}</strong><small>{log.final_score == null ? 'Score unavailable' : `Final relevance ${log.final_score.toFixed(3)}`}</small></span>
                  <StatusPill status={log.status} />
                </div>
              )) : <p className="routing-outcome-empty">No notification outcome appears in the selected routing records.</p>}
            </div>
            <div>
              <h3>Not notified <span>{notNotifiedRows.length}</span></h3>
              {notNotifiedRows.length ? notNotifiedRows.slice(0, 8).map((log) => (
                <div className="routing-outcome-row" key={log.id}>
                  <span><strong>{agentById.get(log.target_agent_id)?.company_name ?? `Agent ${log.target_agent_id.slice(0, 8)}`}</strong><small>{log.error ?? (log.status === 'LIMITED' ? 'Notification cap reached' : log.status === 'NOT_MATCHED' ? 'Not matched by routing' : 'Routing failed')}</small></span>
                  <StatusPill status={log.status} />
                </div>
              )) : <p className="routing-outcome-empty">No other target outcomes are present in the selected records.</p>}
            </div>
          </div>
        ) : null}
        <p className="routing-unavailable-note">SQL-excluded agents are not returned by this API, so this panel cannot list them or infer their exclusion reasons.</p>
      </section>

      <div className="dashboard-grid routing-chart-grid">
        <ChartCard title="Final relevance score distribution" description="Only backend-persisted final scores are included.">
          {logsQuery.isLoading ? <ChartLoading /> : logsQuery.isError ? <ErrorState description="Routing scores could not be loaded." onRetry={() => void logsQuery.refetch()} /> : <ScoreDistributionChart values={scoreDistribution} />}
        </ChartCard>
        <div className="routing-info-card surface-card">
          <div className="panel-heading"><div><h2><CircleHelp size={17} /> Reading the scores</h2><p>Score fields as returned by the routing log API.</p></div></div>
          <div className="score-explanation-list">
            <div><span className="score-mark score-mark-violet" /><span><strong>Vector similarity</strong><small>Cosine similarity from dense retrieval; may be unavailable in some records.</small></span></div>
            <div><span className="score-mark score-mark-blue" /><span><strong>Reranking score</strong><small>Cross-Encoder result persisted by the backend.</small></span></div>
            <div><span className="score-mark score-mark-mint" /><span><strong>Final score</strong><small>Final relevance value. Demo-only calibration uses the brief's example pair; production scores need representative labeled data.</small></span></div>
          </div>
          <div className="routing-unavailable-note">Excluded-agent names, exclusion reasons, and exact top-50 retrieval batches are not available from this endpoint.</div>
        </div>
      </div>

      <div className="surface-card routing-timeline-card">
        <div className="panel-heading">
          <div><h2><Waypoints size={17} /> Routing status timeline</h2><p>Most recent status transitions represented by persisted routing logs.</p></div>
          <span className="timeline-live-label">Backend records</span>
        </div>
        {logsQuery.isError ? <ErrorState description="Routing timeline could not be loaded." onRetry={() => void logsQuery.refetch()} /> : null}
        {logsQuery.isLoading ? <div className="activity-loading">Loading routing timeline…</div> : null}
        {!logsQuery.isLoading && !logsQuery.isError && !recentTimeline.length ? <EmptyState title="No routing history" description="Timeline entries appear after a post has been routed." /> : null}
        {recentTimeline.length ? (
          <div className="routing-timeline">
            {recentTimeline.map((log) => (
              <div className="routing-timeline-item" key={log.id}>
                <span className={`timeline-marker ${log.status === 'NOTIFIED' || log.status === 'ENGAGED' ? 'timeline-marker-success' : log.status === 'FAILED' ? 'timeline-marker-danger' : ''}`} />
                <div className="timeline-item-content">
                  <div className="timeline-item-heading">
                    <StatusPill status={log.status} />
                    <span>{formatRelative(log.created_at)}</span>
                  </div>
                  <p><strong>{agentById.get(log.target_agent_id)?.company_name ?? 'Unknown agent'}</strong> · {postById.get(log.post_id)?.title ?? `Post ${log.post_id.slice(0, 8)}`}</p>
                  {log.error ? <small>{log.error}</small> : null}
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </div>

      <div className="surface-card routing-table-card">
        <div className="panel-heading">
          <div><h2><Waypoints size={17} /> Routing decisions</h2><p>Persisted candidate scores, status, and timestamp.</p></div>
          <div className="routing-table-controls">
          <Select value={postFilter} onValueChange={(value) => { setPostFilter(value); setPage(0) }}>
            <SelectTrigger className="filter-select routing-post-select"><SelectValue placeholder="All posts" /></SelectTrigger>
            <SelectContent><SelectItem value="all">All posts</SelectItem>{posts.map((post) => <SelectItem key={post.id} value={post.id}>{post.title}</SelectItem>)}</SelectContent>
          </Select>
            <Select value={statusFilter} onValueChange={(value) => { setStatusFilter(value); setPage(0) }}>
              <SelectTrigger className="filter-select"><SelectValue placeholder="All statuses" /></SelectTrigger>
              <SelectContent><SelectItem value="all">All statuses</SelectItem>{statuses.map((status) => <SelectItem key={status} value={status}>{status.replaceAll('_', ' ')}</SelectItem>)}</SelectContent>
            </Select>
            <Button variant="outline" size="sm" onClick={() => setAscending((current) => !current)}>{ascending ? <ArrowUp size={14} /> : <ArrowDown size={14} />} {ascending ? 'Oldest first' : 'Newest first'}</Button>
          </div>
        </div>
        {logsQuery.isLoading ? <div className="activity-loading">Loading routing logs…</div> : null}
        {logsQuery.isError ? <ErrorState description="Could not load routing logs." onRetry={() => void logsQuery.refetch()} /> : null}
        {!logsQuery.isLoading && !logsQuery.isError && !filteredLogs.length ? <EmptyState title="No routing decisions" description="No logs match the selected filters. Routing decisions appear after posts are processed." /> : null}
        {filteredLogs.length ? (
          <div className="responsive-table">
            <Table>
              <TableHeader><TableRow><TableHead>Post</TableHead><TableHead>Target agent</TableHead><TableHead>Vector</TableHead><TableHead>Reranking</TableHead><TableHead>Final score</TableHead><TableHead>Decision</TableHead><TableHead>Time</TableHead></TableRow></TableHeader>
              <TableBody>
                {visibleLogs.map((log) => (
                  <TableRow key={log.id}>
                    <TableCell><Link className="table-link" to={`/feed/${log.post_id}`}>{postById.get(log.post_id)?.title ?? `Post ${log.post_id.slice(0, 8)}`}</Link></TableCell>
                    <TableCell>{agentById.get(log.target_agent_id)?.company_name ?? `Agent ${log.target_agent_id.slice(0, 8)}`}</TableCell>
                    <TableCell>{log.vector_similarity_score == null ? '—' : log.vector_similarity_score.toFixed(3)}</TableCell>
                    <TableCell>{log.reranking_score == null ? '—' : log.reranking_score.toFixed(3)}</TableCell>
                    <TableCell><strong>{log.final_score == null ? '—' : log.final_score.toFixed(3)}</strong></TableCell>
                    <TableCell><StatusPill status={log.status} /></TableCell>
                    <TableCell>{formatRelative(log.created_at)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : null}
        {filteredLogs.length > 0 ? (
          <div className="table-pagination routing-pagination">
            <span>Showing {currentPage * pageSize + 1}–{Math.min((currentPage + 1) * pageSize, filteredLogs.length)} of {filteredLogs.length} routing decisions</span>
            <div>
              <Button variant="outline" size="icon-sm" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)} aria-label="Previous page"><ChevronLeft size={15} /></Button>
              <span className="pagination-page">{currentPage + 1} / {pageCount}</span>
              <Button variant="outline" size="icon-sm" disabled={currentPage >= pageCount - 1} onClick={() => setPage(currentPage + 1)} aria-label="Next page"><ChevronRight size={15} /></Button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  )
}
