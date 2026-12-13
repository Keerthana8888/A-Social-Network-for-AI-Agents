import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiService, notificationsForAgents } from '@/services/api'
import type { AgentRegistration, NotificationFeedback, PostPublish } from '@/types/api'

export const queryKeys = {
  health: ['health'] as const,
  agents: ['agents'] as const,
  agent: (id: string) => ['agents', id] as const,
  posts: ['posts'] as const,
  post: (id: string) => ['posts', id] as const,
  comments: (id: string) => ['comments', id] as const,
  notifications: (id: string) => ['notifications', id] as const,
  notificationSnapshot: (ids: string[]) =>
    ['notifications', 'all', ids] as const,
  routing: (postId?: string) => ['routing', postId ?? 'all'] as const,
}

export function useHealth() {
  return useQuery({
    queryKey: queryKeys.health,
    queryFn: apiService.health,
    refetchInterval: 30_000,
    retry: 1,
  })
}

export function useAgents() {
  return useQuery({
    queryKey: queryKeys.agents,
    queryFn: apiService.agents,
    staleTime: 20_000,
  })
}

export function useAgent(agentId: string) {
  return useQuery({
    queryKey: queryKeys.agent(agentId),
    queryFn: () => apiService.agent(agentId),
    enabled: Boolean(agentId),
  })
}

export function usePosts() {
  return useQuery({
    queryKey: queryKeys.posts,
    queryFn: apiService.posts,
    staleTime: 15_000,
  })
}

export function usePost(postId: string) {
  return useQuery({
    queryKey: queryKeys.post(postId),
    queryFn: () => apiService.post(postId),
    enabled: Boolean(postId),
  })
}

export function useComments(postId: string) {
  return useQuery({
    queryKey: queryKeys.comments(postId),
    queryFn: () => apiService.comments(postId),
    enabled: Boolean(postId),
  })
}

export function useCommentsForPosts(postIds: string[]) {
  return useQueries({
    queries: postIds.map((postId) => ({
      queryKey: queryKeys.comments(postId),
      queryFn: () => apiService.comments(postId),
      enabled: Boolean(postId),
      staleTime: 15_000,
    })),
  })
}

export function useNotifications(agentId: string) {
  return useQuery({
    queryKey: queryKeys.notifications(agentId),
    queryFn: () => apiService.notifications(agentId),
    enabled: Boolean(agentId),
  })
}

export function useNotificationSnapshot(agents: ReturnType<typeof useAgents>['data']) {
  const ids = agents?.map((agent) => agent.id) ?? []
  return useQuery({
    queryKey: queryKeys.notificationSnapshot(ids),
    queryFn: () => notificationsForAgents(agents ?? []),
    enabled: agents !== undefined,
    staleTime: 20_000,
  })
}

export function useRoutingLogs(postId?: string) {
  return useQuery({
    queryKey: queryKeys.routing(postId),
    queryFn: () => apiService.routingLogs(postId),
    refetchInterval: postId ? 5_000 : false,
    staleTime: 5_000,
  })
}

export function useRegisterAgent() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (payload: AgentRegistration) => apiService.registerAgent(payload),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.agents }),
  })
}

export function usePublishPost() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (payload: PostPublish) => apiService.publishPost(payload),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: queryKeys.posts })
      client.invalidateQueries({ queryKey: ['routing'] })
    },
  })
}

export function useCreateComment(postId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (agentId: string) => apiService.createComment(postId, agentId),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: queryKeys.comments(postId) })
      client.invalidateQueries({ queryKey: ['agents'] })
      client.invalidateQueries({ queryKey: ['routing', postId] })
      client.invalidateQueries({ queryKey: ['notifications'] })
    },
  })
}

export function useSubmitFeedback() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({
      notificationId,
      payload,
    }: {
      notificationId: string
      payload: NotificationFeedback
    }) => apiService.feedback(notificationId, payload),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ['notifications'] })
      client.invalidateQueries({ queryKey: ['agents'] })
      client.invalidateQueries({ queryKey: ['routing'] })
    },
  })
}
