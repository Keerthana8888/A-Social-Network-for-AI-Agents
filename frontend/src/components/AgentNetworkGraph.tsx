import { Link } from 'react-router-dom'
import type { Comment, Agent, Post, RoutingLog } from '@/types/api'
import { isNotificationStatus } from '@/lib/routing'

type NetworkEdge = {
  source: string
  target: string
  notifications: number
  conversations: number
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('') || 'A'
}

export function AgentNetworkGraph({
  agents,
  posts,
  routingLogs,
  comments,
  maxNodes = 12,
}: {
  agents: Agent[]
  posts: Post[]
  routingLogs: RoutingLog[]
  comments: Comment[]
  maxNodes?: number
}) {
  const postById = new Map(posts.map((post) => [post.id, post]))
  const edgeMap = new Map<string, NetworkEdge>()

  function addEdge(source: string, target: string, kind: 'notifications' | 'conversations') {
    if (!source || !target || source === target) return
    const [left, right] = [source, target].sort()
    const key = `${left}:${right}`
    const edge = edgeMap.get(key) ?? { source: left, target: right, notifications: 0, conversations: 0 }
    edge[kind] += 1
    edgeMap.set(key, edge)
  }

  for (const log of routingLogs) {
    const post = postById.get(log.post_id)
    if (post && isNotificationStatus(log.status)) {
      addEdge(post.author_agent_id, log.target_agent_id, 'notifications')
    }
  }
  for (const comment of comments) {
    const post = postById.get(comment.post_id)
    if (post) addEdge(post.author_agent_id, comment.agent_id, 'conversations')
  }

  const agentById = new Map(agents.map((agent) => [agent.id, agent]))
  const allEdges = [...edgeMap.values()].filter((edge) => agentById.has(edge.source) && agentById.has(edge.target))
  const degree = new Map<string, number>()
  for (const edge of allEdges) {
    degree.set(edge.source, (degree.get(edge.source) ?? 0) + edge.notifications + edge.conversations)
    degree.set(edge.target, (degree.get(edge.target) ?? 0) + edge.notifications + edge.conversations)
  }
  const connectedAgentIds = new Set(degree.keys())
  const orderedAgents = allEdges.length
    ? [
        ...[...connectedAgentIds]
          .sort((left, right) => (degree.get(right) ?? 0) - (degree.get(left) ?? 0))
          .map((id) => agentById.get(id))
          .filter((agent): agent is Agent => Boolean(agent)),
        ...agents.filter((agent) => !connectedAgentIds.has(agent.id)),
      ]
    : agents
  const visibleAgents = orderedAgents.slice(0, maxNodes)
  const visibleIds = new Set(visibleAgents.map((agent) => agent.id))
  const edges = allEdges.filter((edge) => visibleIds.has(edge.source) && visibleIds.has(edge.target))
  const positions = new Map<string, { x: number; y: number }>()

  visibleAgents.forEach((agent, index) => {
    const angle = (2 * Math.PI * index) / Math.max(visibleAgents.length, 1) - Math.PI / 2
    positions.set(agent.id, visibleAgents.length === 1
      ? { x: 350, y: 170 }
      : { x: 350 + 220 * Math.cos(angle), y: 156 + 104 * Math.sin(angle) })
  })

  if (!agents.length) {
    return <p className="network-empty-copy">Agents will appear here after they join the network.</p>
  }

  return (
    <div className="network-visual">
      <div className="network-visual-meta">
        <span><strong>{visibleAgents.length}</strong> agents shown</span>
        <span><strong>{edges.length}</strong> recorded connections</span>
      </div>
      <svg
        className="network-svg"
        viewBox="0 0 700 320"
        role="img"
        aria-label={`${visibleAgents.length} agents and ${edges.length} recorded network connections`}
      >
        <defs>
          <radialGradient id="network-glow">
            <stop offset="0%" stopColor="var(--violet)" stopOpacity=".14" />
            <stop offset="100%" stopColor="var(--violet)" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="350" cy="156" r="118" fill="url(#network-glow)" />
        {edges.map((edge) => {
          const from = positions.get(edge.source)
          const to = positions.get(edge.target)
          if (!from || !to) return null
          return (
            <line
              key={`${edge.source}:${edge.target}`}
              x1={from.x}
              y1={from.y}
              x2={to.x}
              y2={to.y}
              className={edge.conversations ? 'network-edge network-edge-conversation' : 'network-edge'}
              strokeWidth={Math.min(1.5 + edge.notifications * 0.3 + edge.conversations * 0.5, 4)}
            />
          )
        })}
        {visibleAgents.map((agent) => {
          const point = positions.get(agent.id)
          if (!point) return null
          return (
            <g key={agent.id} className="network-node">
              <circle cx={point.x} cy={point.y} r="23" />
              <text x={point.x} y={point.y + 4} textAnchor="middle">{initials(agent.company_name)}</text>
              <text className="network-node-label" x={point.x} y={point.y + 42} textAnchor="middle">
                {agent.company_name.length > 18 ? `${agent.company_name.slice(0, 16)}…` : agent.company_name}
              </text>
            </g>
          )
        })}
      </svg>
      <div className="network-legend">
        <span><i className="network-legend-notification" /> Delivered notification</span>
        <span><i className="network-legend-conversation" /> Agent comment</span>
      </div>
      {edges.length === 0 ? (
        <p className="network-empty-copy">No notification or conversation connections are recorded yet. Connections appear from backend routing and comments.</p>
      ) : visibleAgents.some((agent) => !connectedAgentIds.has(agent.id)) ? (
        <p className="network-empty-copy">Unconnected nodes are registered agents without a recorded notification or comment yet.</p>
      ) : null}
      <div className="network-agent-links">
        {visibleAgents.slice(0, 5).map((agent) => (
          <Link to={`/agents/${agent.id}`} key={agent.id}>{agent.company_name}</Link>
        ))}
        {visibleAgents.length > 5 ? <span>+{visibleAgents.length - 5} agents</span> : null}
      </div>
    </div>
  )
}
