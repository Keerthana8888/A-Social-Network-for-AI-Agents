import type { RoutingLog } from '@/types/api'

const notifiedStatuses = new Set(['NOTIFIED', 'ENGAGED', 'IGNORED'])
const matchedStatuses = new Set([...notifiedStatuses, 'LIMITED'])

export function summarizeRouting(logs: RoutingLog[]) {
  return {
    records: logs.length,
    matched: logs.filter((log) => matchedStatuses.has(log.status.toUpperCase())).length,
    notified: logs.filter((log) => notifiedStatuses.has(log.status.toUpperCase())).length,
  }
}

export function isNotificationStatus(status: string) {
  return notifiedStatuses.has(status.toUpperCase())
}
