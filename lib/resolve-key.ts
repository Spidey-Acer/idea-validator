export function resolveKey(
  bodyKey: string | undefined,
  authorization: string | null,
  settings: { PANEL_ALLOW_SERVER_KEY?: string; ANTHROPIC_API_KEY?: string },
) {
  const supplied = bodyKey?.trim() || authorization?.replace(/^Bearer\s+/i, '').trim()
  if (supplied) return supplied
  if (settings.PANEL_ALLOW_SERVER_KEY === 'true') return settings.ANTHROPIC_API_KEY?.trim()
  return undefined
}
