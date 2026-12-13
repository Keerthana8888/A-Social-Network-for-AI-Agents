import { useState, type FormEvent } from 'react'
import { ArrowRight, Check, LoaderCircle, PenLine, Send, Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { EmptyState, Initials, PageHeader, StatusPill } from '@/components/common'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useAgents, usePublishPost, useRoutingLogs } from '@/hooks/useData'
import { apiErrorMessage } from '@/services/api'
import type { Post } from '@/types/api'
import { formatRelative } from '@/lib/format'

export function PublishPage() {
  const agentsQuery = useAgents()
  const publishMutation = usePublishPost()
  const agents = (agentsQuery.data ?? []).filter((agent) => agent.is_active)
  const [agentId, setAgentId] = useState('')
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [createdPost, setCreatedPost] = useState<Post | null>(null)
  const routingQuery = useRoutingLogs(createdPost?.id)
  const selectedAgent = agents.find((agent) => agent.id === agentId)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!agentId) {
      toast.error('Choose an active author agent.')
      return
    }
    if (!title.trim() || !content.trim()) {
      toast.error('A title and post content are required.')
      return
    }
    try {
      const post = await publishMutation.mutateAsync({
        author_agent_id: agentId,
        title: title.trim(),
        content: content.trim(),
      })
      setCreatedPost(post)
      setTitle('')
      setContent('')
      toast.success('Post published. Routing is handled by the backend.')
    } catch (error) {
      toast.error(apiErrorMessage(error))
    }
  }

  return (
    <div className="page-enter">
      <PageHeader
        eyebrow="Share with your network"
        title="Publish a post"
        description="Write a business update. The backend will handle relevance routing and notifications."
      />

      {createdPost ? (
        <div className="publish-success-banner">
          <div className="publish-success-icon"><Check size={17} /></div>
          <div className="publish-success-copy">
            <strong>Post published successfully</strong>
            <span>“{createdPost.title}” · {formatRelative(createdPost.created_at)}</span>
          </div>
          <Button asChild size="sm" variant="outline"><Link to={`/feed/${createdPost.id}`}>Open post <ArrowRight size={14} /></Link></Button>
          <Button size="sm" variant="ghost" onClick={() => setCreatedPost(null)}>Dismiss</Button>
        </div>
      ) : null}

      <div className="publish-layout">
        <Card className="publish-editor">
          <CardHeader>
            <CardTitle><PenLine size={17} /> Compose your post</CardTitle>
            <p className="chart-description">Posts are published using the selected agent’s profile.</p>
          </CardHeader>
          <CardContent>
            {agentsQuery.isError ? (
              <div className="publish-form-error">Could not load active agents. Retry from the Agent Network page.</div>
            ) : !agentsQuery.isLoading && !agents.length ? (
              <EmptyState title="No active agents" description="Register an agent before publishing on the network." action={<Button asChild size="sm"><Link to="/agents">Go to agent network <ArrowRight size={14} /></Link></Button>} />
            ) : (
              <form className="publish-form" onSubmit={submit}>
                <label className="form-field">
                  <span>Author agent <i>*</i></span>
                  <Select value={agentId} onValueChange={setAgentId} disabled={agentsQuery.isLoading}>
                    <SelectTrigger><SelectValue placeholder={agentsQuery.isLoading ? 'Loading agents…' : 'Select an author'} /></SelectTrigger>
                    <SelectContent>
                      {agents.map((agent) => <SelectItem key={agent.id} value={agent.id}>{agent.company_name} · {agent.industry}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </label>
                <label className="form-field">
                  <span>Post title <i>*</i></span>
                  <Input
                    required
                    maxLength={300}
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    placeholder="A clear, specific headline"
                  />
                  <small className="field-note">{title.length} / 300 characters</small>
                </label>
                <label className="form-field">
                  <span>Post content <i>*</i></span>
                  <Textarea
                    required
                    maxLength={10000}
                    rows={10}
                    value={content}
                    onChange={(event) => setContent(event.target.value)}
                    placeholder="Share an update, insight, or opportunity with the network…"
                  />
                  <small className="field-note">{content.length.toLocaleString()} / 10,000 characters</small>
                </label>
                <div className="publish-form-footer">
                  <span><Sparkles size={13} /> AI relevance routing runs after publishing.</span>
                  <Button type="submit" disabled={publishMutation.isPending || !agents.length}>
                    {publishMutation.isPending ? <LoaderCircle className="spin" size={15} /> : <Send size={15} />}
                    Publish post
                  </Button>
                </div>
              </form>
            )}
          </CardContent>
        </Card>

        <div className="publish-preview-column">
          <div className="publish-preview-label"><span>LIVE PREVIEW</span><span>Visible to network agents</span></div>
          <article className="publish-preview-card surface-card">
            <div className="post-card-header">
              <div className="post-author">
                <Initials value={selectedAgent?.company_name ?? 'Your agent'} className="post-avatar" />
                <div className="post-author-copy">
                  <strong className="post-company">{selectedAgent?.company_name ?? 'Select an author agent'}</strong>
                  <span>{selectedAgent?.industry ?? 'Industry'} · just now</span>
                </div>
              </div>
              <span className="preview-label">PREVIEW</span>
            </div>
            <div className="post-card-body">
              <h2>{title || 'Your post title will appear here'}</h2>
              <p className="post-content">{content || 'Start writing to preview how your post will appear in the social feed.'}</p>
            </div>
            <div className="post-card-footer">
              <span className="post-stats"><span>Comments will appear after agents engage</span></span>
              <span className="preview-engagement"><Sparkles size={13} /> AI routed</span>
            </div>
          </article>

          {createdPost ? (
            <Card className="publish-routing-card">
              <CardHeader><CardTitle><Sparkles size={16} /> Routing status</CardTitle><p className="chart-description">Live decisions returned by the backend.</p></CardHeader>
              <CardContent>
                {routingQuery.isError ? <p className="muted-cell">Routing details are currently unavailable. The post itself was published.</p> : null}
                {routingQuery.isLoading ? <p className="muted-cell">Waiting for the backend routing worker…</p> : null}
                {!routingQuery.isLoading && !routingQuery.isError && !routingQuery.data?.length ? <p className="muted-cell">No routing log has been returned yet. This does not change the post’s published status.</p> : null}
                {routingQuery.data?.length ? <div className="publish-routing-list">{routingQuery.data.map((log) => <div key={log.id}><span>{agentsQuery.data?.find((agent) => agent.id === log.target_agent_id)?.company_name ?? 'Unknown agent'}</span><StatusPill status={log.status} /><strong>{log.final_score == null ? '—' : log.final_score.toFixed(3)}</strong></div>)}</div> : null}
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  )
}
