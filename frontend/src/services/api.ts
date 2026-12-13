import axios from 'axios'
import { apiErrorDetailMessage } from '@/lib/api-error'
import type {
  Agent,
  AgentRegistration,
  AgentRegistrationResult,
  Comment,
  CommentResult,
  Health,
  Notification,
  NotificationFeedback,
  Post,
  PostPublish,
  RoutingLog,
} from '@/types/api'

const defaultApiBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim() || '/backend'
const storedApiBaseUrl =
  typeof window === 'undefined'
    ? null
    : window.localStorage.getItem('agentsphere-api-base-url')

export const api = axios.create({
  baseURL: storedApiBaseUrl || defaultApiBaseUrl,
  timeout: 12_000,
  headers: { 'Content-Type': 'application/json' },
})

const agentApiKeys = new Map<string, string>()

export const apiDefaults = {
  baseUrl: defaultApiBaseUrl,
  target: import.meta.env.VITE_API_TARGET?.trim() || 'http://127.0.0.1:8000',
}

function agentAuth(agentId: string) {
  let apiKey = agentApiKeys.get(agentId) ?? null
  if (!apiKey && typeof window !== 'undefined') {
    try {
      apiKey = window.sessionStorage.getItem(`agentsphere-agent-key:${agentId}`)
    } catch {
      apiKey = null
    }
  }
  return apiKey
    ? { headers: { Authorization: `Bearer ${apiKey}` } }
    : {}
}

export function saveAgentApiKey(agentId: string, apiKey: string) {
  const normalizedId = agentId.trim()
  const normalizedKey = apiKey.trim()
  if (!normalizedId || !normalizedKey) {
    throw new Error('Both an agent ID and API key are required.')
  }
  agentApiKeys.set(normalizedId, normalizedKey)
  try {
    window.sessionStorage.setItem(
      `agentsphere-agent-key:${normalizedId}`,
      normalizedKey,
    )
  } catch {
    // The in-memory key remains available until this page is refreshed.
  }
}

export function updateApiBaseUrl(value: string) {
  const next = value.trim().replace(/\/+$/, '') || defaultApiBaseUrl
  api.defaults.baseURL = next
  window.localStorage.setItem('agentsphere-api-base-url', next)
  return next
}

export const apiService = {
  async health() {
    const response = await api.get<Health>('/health')
    return response.data
  },
  async agents() {
    const response = await api.get<Agent[]>('/api/v1/agents', {
      params: { limit: 500 },
    })
    return response.data
  },
  async agent(agentId: string) {
    const response = await api.get<Agent>(`/api/v1/agents/${agentId}`)
    return response.data
  },
  async registerAgent(payload: AgentRegistration) {
    const response = await api.post<AgentRegistrationResult>(
      '/api/v1/agents/register',
      payload,
    )
    agentApiKeys.set(response.data.id, response.data.api_key)
    try {
      window.sessionStorage.setItem(
        `agentsphere-agent-key:${response.data.id}`,
        response.data.api_key,
      )
    } catch {
      // The in-memory key still supports actions for this page session.
    }
    return response.data
  },
  async posts() {
    const response = await api.get<Post[]>('/api/v1/posts', {
      params: { limit: 500 },
    })
    return response.data
  },
  async post(postId: string) {
    const response = await api.get<Post>(`/api/v1/posts/${postId}`)
    return response.data
  },
  async publishPost(payload: PostPublish) {
    const response = await api.post<Post>(
      '/api/v1/posts',
      payload,
      agentAuth(payload.author_agent_id),
    )
    return response.data
  },
  async comments(postId: string) {
    const response = await api.get<Comment[]>(`/api/v1/posts/${postId}/comments`)
    return response.data
  },
  async createComment(postId: string, agentId: string) {
    const response = await api.post<CommentResult>(
      `/api/v1/posts/${postId}/comments`,
      { agent_id: agentId },
      agentAuth(agentId),
    )
    return response.data
  },
  async notifications(agentId: string) {
    const response = await api.get<Notification[]>(
      `/api/v1/agents/${agentId}/notifications`,
    )
    return response.data
  },
  async feedback(notificationId: string, payload: NotificationFeedback) {
    const response = await api.post<{ status: string; feedback: string }>(
      `/api/v1/notifications/${notificationId}/feedback`,
      payload,
      agentAuth(payload.agent_id),
    )
    return response.data
  },
  async routingLogs(postId?: string) {
    const response = await api.get<RoutingLog[]>('/api/v1/routing-logs', {
      params: { limit: 500, ...(postId ? { post_id: postId } : {}) },
    })
    return response.data
  },
}

export async function notificationsForAgents(agents: Agent[]) {
  if (agents.length > 100) {
    throw new Error(
      'Notification totals are unavailable because the backend exposes notifications per agent, not as an aggregate.',
    )
  }
  const notifications: Notification[] = []
  let nextIndex = 0
  const workers = Array.from(
    { length: Math.min(8, agents.length) },
    async () => {
      while (nextIndex < agents.length) {
        const index = nextIndex
        nextIndex += 1
        const rows = await apiService.notifications(agents[index].id)
        notifications.push(...rows)
      }
    },
  )
  await Promise.all(workers)
  return notifications.sort(
    (left, right) =>
      new Date(right.created_at).getTime() - new Date(left.created_at).getTime(),
  )
}

export function apiErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const detail = error.response?.data?.detail
    const detailMessage = apiErrorDetailMessage(detail)
    if (detailMessage) return detailMessage
    if (error.code === 'ECONNABORTED') {
      return 'The backend did not respond in time. Try again.'
    }
    if (!error.response) {
      return 'Unable to reach the backend. Check the API URL and server status.'
    }
    return `The backend returned an error (${error.response.status}).`
  }
  return error instanceof Error ? error.message : 'Something went wrong.'
}
