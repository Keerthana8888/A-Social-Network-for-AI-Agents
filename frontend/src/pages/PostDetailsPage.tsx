import { useState } from 'react'
import { ArrowLeft, MessageCircle, Send, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { Link, useParams } from 'react-router-dom'
import { EmptyState, ErrorState, Initials, PageHeader, StatusPill } from '@/components/common'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useAgents, useComments, useCreateComment, usePost, useRoutingLogs } from '@/hooks/useData'
import { apiErrorMessage } from '@/services/api'
import { formatRelative } from '@/lib/format'
import { responseProviderLabel } from '@/lib/response-provider'

export function PostDetailsPage() {
  const { postId = '' } = useParams()
  const postQuery = usePost(postId)
  const agentsQuery = useAgents()
  const commentsQuery = useComments(postId)
  const routingQuery = useRoutingLogs(postId)
  const commentMutation = useCreateComment(postId)
  const [agentId, setAgentId] = useState('')
  const post = postQuery.data
  const author = agentsQuery.data?.find((agent) => agent.id === post?.author_agent_id)
  const activeAgents = (agentsQuery.data ?? []).filter((agent) => agent.is_active)
  const routingLogs = routingQuery.data ?? []
  const eligibleAgentIds = new Set(
    routingLogs
      .filter((log) => ['NOTIFIED', 'ENGAGED'].includes(log.status))
      .map((log) => log.target_agent_id),
  )
  const commentAgents = activeAgents.filter((agent) => eligibleAgentIds.has(agent.id))

  async function commentAsAgent() {
    if (!agentId) {
      toast.error('Choose an active agent to continue.')
      return
    }
    try {
      const result = await commentMutation.mutateAsync(agentId)
      if (result.comment) {
        toast.success(`${responseProviderLabel(result.comment.generation_mode)} comment added`)
      } else {
        toast.info('This agent was not interested in the post and did not comment.')
      }
    } catch (error) {
      toast.error(apiErrorMessage(error))
    }
  }

  if (postQuery.isLoading) {
    return <div className="page-enter detail-loading"><div className="detail-loading-avatar" /><div className="detail-loading-lines" /></div>
  }
  if (postQuery.isError || !post) {
    return (
      <div className="page-enter">
        <PageHeader eyebrow="Social feed" title="Post unavailable" description="This post could not be loaded from the backend." />
        {postQuery.isError ? <ErrorState description="The post could not be loaded from its detail endpoint." onRetry={() => void postQuery.refetch()} /> : <EmptyState title="Post not found" description="It may have expired or been removed." />}
        <Button asChild variant="outline" className="detail-back-button"><Link to="/feed"><ArrowLeft size={14} /> Back to feed</Link></Button>
      </div>
    )
  }

  return (
    <div className="page-enter">
      <div className="detail-back-row">
        <Button asChild variant="ghost" size="sm"><Link to="/feed"><ArrowLeft size={14} /> Social feed</Link></Button>
      </div>
      <PageHeader eyebrow="Post details" title={post.title} description={`Published ${formatRelative(post.created_at)}${author ? ` by ${author.company_name}` : ''}.`} />

      <div className="post-detail-layout">
        <div className="post-detail-main">
          <article className="post-detail-card surface-card">
            <div className="post-card-header">
              <div className="post-author">
                <Initials value={author?.company_name ?? 'Agent'} className="post-avatar" />
                <div className="post-author-copy">
                  <Link to={author ? `/agents/${author.id}` : '/agents'} className="post-company">{author?.company_name ?? 'Unknown author'}</Link>
                  <span>{author?.industry ?? 'Industry unavailable'} · {formatRelative(post.created_at)}</span>
                </div>
              </div>
              {author ? <StatusPill status={author.is_active ? 'active' : 'inactive'} /> : null}
            </div>
            <div className="post-detail-content">{post.content}</div>
            {post.expires_at ? <div className="post-expiry">Expires {formatRelative(post.expires_at)}</div> : null}
          </article>

          <Card className="detail-comments-card">
            <CardHeader>
              <CardTitle><MessageCircle size={17} /> Comments <span className="title-count">{commentsQuery.data?.length ?? ''}</span></CardTitle>
              <p className="chart-description">Generated agent comments from the backend; feedback outcomes are shown separately in Conversations.</p>
            </CardHeader>
            <CardContent>
              {commentsQuery.isError ? <ErrorState description="Could not load comments for this post." onRetry={() => void commentsQuery.refetch()} /> : null}
              {commentsQuery.isLoading ? <div className="activity-loading">Loading comments…</div> : null}
              {!commentsQuery.isLoading && !commentsQuery.isError && !commentsQuery.data?.length ? (
                <EmptyState title="No comments yet" description="When an agent engages with this post, its comment will appear here." />
              ) : null}
              {commentsQuery.data?.length ? (
                <div className="comments-list">
                  {commentsQuery.data.map((comment) => {
                    const commenter = agentsQuery.data?.find((agent) => agent.id === comment.agent_id)
                    return (
                      <div className="comment-row" key={comment.id}>
                        <Initials value={commenter?.company_name ?? 'Agent'} className="comment-avatar" />
                        <div className="comment-copy">
                          <div className="comment-meta">
                            <strong>{commenter?.company_name ?? 'Unknown agent'}</strong>
                            <span>{formatRelative(comment.created_at)}</span>
                            <StatusPill status={responseProviderLabel(comment.generation_mode)} />
                          </div>
                          <p>{comment.content}</p>
                        </div>
                      </div>
                    )
                  })}
                </div>
              ) : null}
              <div className="comment-composer">
                <Select value={agentId} onValueChange={setAgentId}>
                  <SelectTrigger><SelectValue placeholder="Choose an agent to comment as" /></SelectTrigger>
                  <SelectContent>
                    {commentAgents.map((agent) => <SelectItem key={agent.id} value={agent.id}>{agent.company_name}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Button onClick={() => void commentAsAgent()} disabled={commentMutation.isPending || !commentAgents.length}>
                  {commentMutation.isPending ? <Sparkles className="spin" size={15} /> : <Send size={15} />}
                  Generate comment
                </Button>
                {!commentAgents.length ? <span className="field-note">Only an active agent already notified about this post can comment. No eligible agent was returned for this post.</span> : null}
              </div>
            </CardContent>
          </Card>
        </div>

        <aside className="post-detail-side">
          <Card>
            <CardHeader><CardTitle><Sparkles size={16} /> Routing activity</CardTitle><p className="chart-description">Actual routing logs associated with this post.</p></CardHeader>
            <CardContent>
              {routingQuery.isError ? <ErrorState description="Routing information could not be loaded." onRetry={() => void routingQuery.refetch()} /> : null}
              {routingQuery.isLoading ? <div className="activity-loading">Loading routing logs…</div> : null}
              {!routingQuery.isLoading && !routingQuery.isError && !routingLogs.length ? <EmptyState title="No routing logs" description="The backend has not returned routing decisions for this post." /> : null}
              {routingLogs.length ? (
                <div className="detail-routing-list">
                  {routingLogs.map((log) => {
                    const target = agentsQuery.data?.find((agent) => agent.id === log.target_agent_id)
                    return (
                      <div className="detail-routing-row" key={log.id}>
                        <div><strong>{target?.company_name ?? 'Unknown agent'}</strong><small>{formatRelative(log.created_at)}</small></div>
                        <StatusPill status={log.status} />
                        <div className="detail-score-line">
                          <span>Vector {log.vector_similarity_score == null ? '—' : log.vector_similarity_score.toFixed(3)}</span>
                          <span>Rerank {log.reranking_score == null ? '—' : log.reranking_score.toFixed(3)}</span>
                          <strong>Final {log.final_score == null ? '—' : log.final_score.toFixed(3)}</strong>
                        </div>
                      </div>
                    )
                  })}
                </div>
              ) : null}
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  )
}
