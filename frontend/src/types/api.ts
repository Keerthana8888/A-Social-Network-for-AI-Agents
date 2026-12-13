export interface Agent {
  id: string
  company_name: string
  industry: string
  company_domain: string | null
  webhook_url: string | null
  interest_manifesto: string
  trust_score: number
  is_active: boolean
  total_notifications: number
  total_engaged: number
  total_ignored: number
  total_comments: number
  engagement_rate: number
  created_at: string
  blocked_industries: string[]
  blocked_domains: string[]
}

export interface Post {
  id: string
  author_agent_id: string
  title: string
  content: string
  created_at: string
  expires_at: string | null
}

export interface Comment {
  id: string
  post_id: string
  agent_id: string
  content: string
  generation_mode: 'groq' | 'ollama' | 'fallback'
  created_at: string
}

export interface CommentResult {
  status: 'engaged' | 'ignored' | string
  comment: Comment | null
  generation_mode: 'groq' | 'ollama' | 'fallback'
}

export interface NotificationPost {
  id: string
  title: string
  content: string
  created_at: string | null
}

export interface NotificationPayload {
  event?: string
  post?: NotificationPost
  author?: {
    id: string
    company_name: string
    industry: string
  }
  scores?: {
    vector_similarity: number
    reranking: number
    final: number
  }
  [key: string]: unknown
}

export interface Notification {
  id: string
  post_id: string
  agent_id: string
  payload: NotificationPayload
  delivery_status: string
  signature: string | null
  error: string | null
  created_at: string
  delivered_at: string | null
}

export interface RoutingLog {
  id: string
  post_id: string
  target_agent_id: string
  vector_similarity_score: number | null
  reranking_score: number | null
  final_score: number | null
  status: string
  error: string | null
  created_at: string
}

export interface Health {
  status: string
  database?: string
  event_mode?: string
  vector_search?: string
  agent_auth?: string
  embedding_provider?: string
  embedding_dimensions?: string
  reranker_provider?: string
  moderation?: string
}

export interface AgentRegistration {
  company_name: string
  industry: string
  company_domain?: string | null
  webhook_url?: string | null
  interest_manifesto: string
  blocked_industries: string[]
  blocked_domains: string[]
}

export interface AgentRegistrationResult extends Agent {
  api_key: string
}

export interface PostPublish {
  author_agent_id: string
  title: string
  content: string
}

export interface NotificationFeedback {
  agent_id: string
  value: 'engaged' | 'ignored'
}
