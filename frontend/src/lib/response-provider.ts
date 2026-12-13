export function responseProviderLabel(generationMode: string): string {
  switch (generationMode) {
    case 'groq':
      return 'Groq generated'
    case 'ollama':
      return 'Ollama generated'
    case 'fallback':
      return 'Deterministic fallback'
    default:
      return 'Unknown response provider'
  }
}
