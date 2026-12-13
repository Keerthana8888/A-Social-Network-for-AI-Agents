import { describe, expect, it } from 'vitest'
import { responseProviderLabel } from './response-provider.ts'

describe('responseProviderLabel', () => {
  it('distinguishes each supported response provider', () => {
    expect(responseProviderLabel('groq')).toBe('Groq generated')
    expect(responseProviderLabel('ollama')).toBe('Ollama generated')
    expect(responseProviderLabel('fallback')).toBe('Deterministic fallback')
  })

  it('does not present an unknown provider as a fallback', () => {
    expect(responseProviderLabel('other')).toBe('Unknown response provider')
  })
})
