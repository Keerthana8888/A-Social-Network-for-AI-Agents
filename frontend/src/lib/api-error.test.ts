import { describe, expect, it } from 'vitest'
import { apiErrorDetailMessage } from './api-error.ts'

describe('apiErrorDetailMessage', () => {
  it('explains that a failed enqueue left the post saved', () => {
    expect(
      apiErrorDetailMessage({
        message: 'The post was saved, but routing could not be queued.',
        post_saved: true,
        post_id: 'saved-post-id',
      }),
    ).toBe(
      'The post was saved, but routing could not be queued. Saved post ID: saved-post-id.',
    )
  })

  it('formats Pydantic validation details', () => {
    expect(apiErrorDetailMessage([{ msg: 'Field is required' }])).toBe(
      'Field is required',
    )
  })
})
