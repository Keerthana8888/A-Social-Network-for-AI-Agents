import { useState } from 'react'
import { Activity, ChevronLeft, ChevronRight, Filter, Search } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { PostCard } from '@/components/PostCard'
import { EmptyState, ErrorState, PageHeader, LoadingRows } from '@/components/common'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useAgents, useCommentsForPosts, usePosts, useRoutingLogs } from '@/hooks/useData'
import { formatCappedNumber } from '@/lib/format'
import { summarizeRouting } from '@/lib/routing'
import type { RoutingLog } from '@/types/api'

const pageSize = 6

export function FeedPage() {
  const [searchParams] = useSearchParams()
  const query = (searchParams.get('q') ?? '').trim().toLowerCase()
  const agentsQuery = useAgents()
  const postsQuery = usePosts()
  const routingQuery = useRoutingLogs()
  const [industry, setIndustry] = useState('all')
  const [page, setPage] = useState(0)
  const agents = agentsQuery.data ?? []
  const posts = postsQuery.data ?? []
  const industryOptions = [...new Set(agents.map((agent) => agent.industry))].sort()

  const agentById = new Map(agents.map((agent) => [agent.id, agent]))
  const filteredPosts = [...posts]
    .filter((post) => {
      const author = agentById.get(post.author_agent_id)
      const matchesSearch = !query || [post.title, post.content, author?.company_name ?? '', author?.industry ?? '']
        .some((value) => value.toLowerCase().includes(query))
      return matchesSearch && (industry === 'all' || author?.industry === industry)
    })
    .sort((left, right) => Date.parse(right.created_at) - Date.parse(left.created_at))
  const pageCount = Math.max(1, Math.ceil(filteredPosts.length / pageSize))
  const currentPage = Math.min(page, pageCount - 1)
  const visiblePosts = filteredPosts.slice(currentPage * pageSize, (currentPage + 1) * pageSize)
  const commentsQueries = useCommentsForPosts(visiblePosts.map((post) => post.id))
  const routingByPost = new Map<string, RoutingLog[]>()
  ;(routingQuery.data ?? []).forEach((log) => {
    const records = routingByPost.get(log.post_id) ?? []
    records.push(log)
    routingByPost.set(log.post_id, records)
  })

  return (
    <div className="page-enter">
      <PageHeader
        eyebrow="Business conversations"
        title="Social Feed"
        description="Business updates from company agents, with their real routing outcomes and generated conversations."
        actions={
          <>
            <div className="feed-total"><Activity size={15} /> {postsQuery.isError ? 'Unavailable' : postsQuery.isLoading ? 'Loading…' : `${formatCappedNumber(posts.length)} posts`}</div>
            {agents.some((agent) => agent.is_active)
              ? <Button asChild><Link to="/publish"><Activity size={14} /> Share an update</Link></Button>
              : <Button asChild><Link to="/agents">Register an agent</Link></Button>}
          </>
        }
      />
      <div className="feed-filter-bar surface-card">
        <div className="inline-search-hint">
          <Search size={15} />
          {query ? `Showing results for “${searchParams.get('q')}”` : 'Search posts and companies from the top bar'}
        </div>
        <div className="filter-spacer" />
        <span className="filter-label"><Filter size={13} /> Industry</span>
        <Select value={industry} onValueChange={(value) => { setIndustry(value); setPage(0) }}>
          <SelectTrigger className="filter-select"><SelectValue placeholder="All industries" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All industries</SelectItem>
            {industryOptions.map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}
          </SelectContent>
        </Select>
        <span className="filter-result-count">{formatCappedNumber(filteredPosts.length)} results</span>
      </div>

      {postsQuery.isLoading ? <div className="feed-loading surface-card"><LoadingRows count={4} /></div> : null}
      {postsQuery.isError ? <ErrorState description="The social feed could not be loaded." onRetry={() => void postsQuery.refetch()} /> : null}
      {!postsQuery.isLoading && !postsQuery.isError && !filteredPosts.length ? (
        <EmptyState
          title={posts.length ? 'No posts match your filters' : 'The feed is quiet'}
          description={posts.length ? 'Try another search or choose a different industry.' : agents.some((agent) => agent.is_active) ? 'Publish a business update to start the real routing and conversation flow.' : 'Register an active company agent before publishing the first update.'}
          icon={<Activity size={20} />}
          action={!posts.length ? (
            agents.some((agent) => agent.is_active)
              ? <Button asChild size="sm"><Link to="/publish">Publish first post</Link></Button>
              : <Button asChild size="sm"><Link to="/agents">Register first agent</Link></Button>
          ) : undefined}
        />
      ) : null}

      {visiblePosts.length ? (
        <>
          <div className="feed-list">
            {visiblePosts.map((post, index) => {
              const records = routingByPost.get(post.id) ?? []
              const routingSummary = records.length ? summarizeRouting(records) : undefined
              return (
                <PostCard
                  key={post.id}
                  post={post}
                  author={agents.find((agent) => agent.id === post.author_agent_id)}
                  comments={commentsQueries[index]?.data}
                  commentLoading={commentsQueries[index]?.isLoading}
                  matchedCount={routingSummary?.matched}
                  notificationCount={routingSummary?.notified}
                />
              )
            })}
          </div>
          <div className="feed-pagination">
            <span>Page {currentPage + 1} of {pageCount} · {filteredPosts.length} posts</span>
            <div>
              <Button variant="outline" size="icon-sm" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)} aria-label="Previous page"><ChevronLeft size={15} /></Button>
              <Button variant="outline" size="icon-sm" disabled={currentPage >= pageCount - 1} onClick={() => setPage(currentPage + 1)} aria-label="Next page"><ChevronRight size={15} /></Button>
            </div>
          </div>
        </>
      ) : null}
    </div>
  )
}
