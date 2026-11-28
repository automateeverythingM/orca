// Fork: `orca mcp bridge`, code mode for ACP agents that don't take MCP over HTTP. The agent starts
// it as a stdio server and it carries the agent's stdio to one of Orca's own loopback addresses.

/** The env variable holding the headers (JSON) the bridge sends, so the token never sits in argv. */
export const CODEMODE_MCP_BRIDGE_HEADERS_ENV = 'ORCA_MCP_BRIDGE_HEADERS'

/** The CLI args that run the bridge to `url`. */
export function codemodeMcpBridgeArgs(url: string): string[] {
  return ['mcp', 'bridge', '--url', url]
}

/** The bridge's target, when `url` is plain HTTP on this machine's loopback; null otherwise. */
export function codemodeMcpBridgeTarget(url: string): URL | null {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return null
  }
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname)
  return parsed.protocol === 'http:' && loopback ? parsed : null
}

/** The headers the bridge was given; null when the value isn't a JSON object of strings. */
export function codemodeMcpBridgeHeaders(raw: string | undefined): Record<string, string> | null {
  if (raw === undefined || raw === '') {
    return {}
  }
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return null
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null
  }
  const entries = Object.entries(value)
  return entries.every(([, header]) => typeof header === 'string')
    ? (Object.fromEntries(entries) as Record<string, string>)
    : null
}
