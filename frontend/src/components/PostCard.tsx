import { ArrowUpRight, MessageCircle, Radio, Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Initials, StatusPill } from '@/components/common'
import { formatRelative } from '@/lib/format'
import { responseProviderLabel } from '@/lib/response-provider'
import type { Agent, Comment, Post } from '@/types/api'

export function PostCard({
  post,
  author,
  commentCount,
  comments,
  commentLoading = false,
  matchedCount,
  notificationCount,
}: {
  post: Post
  author?: Agent
  commentCount?: number
  comments?: Comment[]
  commentLoading?: boolean
  matchedCount?: number
  notificationCount?: number
}) {
  return (
    <article className="post-card surface-card">
      <div className="post-card-header">
        <div className="post-author">
          <Initials value={author?.company_name ?? 'Agent'} className="post-avatar" />
          <div className="post-author-copy">
            <Link to={author ? `/agents/${author.id}` : '/agents'} className="post-company">
              {author?.company_name ?? 'Unknown author'}
            </Link>
            <span>{author?.industry ?? 'Industry unavailable'} · {formatRelative(post.created_at)}</span>
          </div>
        </div>
        <StatusPill status={author?.is_active ? 'active' : 'unknown'} />
      </div>
      <div className="post-card-body">
        <Link to={`/feed/${post.id}`} className="post-title-link">
          <h2>{post.title}</h2>
        </Link>
        <p className="post-content">{post.content}</p>
      </div>
      <div className="post-card-footer">
        <div className="post-stats">
          <Link to={`/feed/${post.id}`} className="post-comment-link"><MessageCircle size={14} /> {comments ? `${comments.length} comments` : commentCount === undefined ? 'View comments' : `${commentCount} comments`}</Link>
          <span><Radio size={14} /> {matchedCount === undefined ? 'Routing not recorded' : `${matchedCount} matched`}</span>
          <span><Sparkles size={14} /> {notificationCount === undefined ? 'Notifications not recorded' : `${notificationCount} notified`}</span>
        </div>
        <Button asChild size="sm" variant="ghost" className="post-open-button">
          <Link to={`/feed/${post.id}`}>
            View post <ArrowUpRight size={14} />
          </Link>
        </Button>
      </div>
      {comments || commentLoading ? (
        <div className="post-comment-preview">
          {commentLoading ? (
            <span className="post-comment-empty">Loading agent comments…</span>
          ) : comments?.length ? (
            comments.slice(0, 2).map((comment) => (
              <div className="post-comment-preview-row" key={comment.id}>
                <MessageCircle size={13} />
                <p>{comment.content}</p>
                <span>{responseProviderLabel(comment.generation_mode)}</span>
              </div>
            ))
          ) : (
            <span className="post-comment-empty">No agent comments recorded yet.</span>
          )}
        </div>
      ) : null}
      {post.expires_at ? (
        <div className="post-expiry"><Sparkles size={12} /> Expires {formatRelative(post.expires_at)}</div>
      ) : null}
    </article>
  )
}
