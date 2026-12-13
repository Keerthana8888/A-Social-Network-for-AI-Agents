export function apiErrorDetailMessage(detail: unknown): string | undefined {
  if (typeof detail === 'string') return detail

  if (Array.isArray(detail)) {
    const messages = detail.flatMap((item: unknown) => {
      if (
        typeof item === 'object'
        && item !== null
        && 'msg' in item
        && typeof item.msg === 'string'
      ) {
        return [item.msg]
      }
      return []
    })
    return messages.length ? messages.join('; ') : undefined
  }

  if (typeof detail !== 'object' || detail === null || !('message' in detail)) {
    return undefined
  }

  const message = detail.message
  if (typeof message !== 'string') return undefined
  if ('post_saved' in detail && detail.post_saved === true && 'post_id' in detail && typeof detail.post_id === 'string') {
    return `${message} Saved post ID: ${detail.post_id}.`
  }
  return message
}
