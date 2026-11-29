import type { InitializeResponse, McpServer } from '../generated/acp-protocol.generated'
import type { ProviderTimelineEvent } from '../../native-chat/agent-session-timeline/provider-timeline-event'
import { thisAppAcpStdioBridge, type AcpStdioBridge } from './acp-mcp-stdio-bridge'

/** An MCP server as a bot or an agent's config file names it. */
export type AcpMcpServerSource =
  | {
      name: string
      url: string
      transport?: 'http' | 'sse'
      headers?: Readonly<Record<string, string>>
    }
  | {
      name: string
      command: string
      args: readonly string[]
      env?: Readonly<Record<string, string>>
    }

const pairs = (record: Readonly<Record<string, string>> | undefined) =>
  Object.entries(record ?? {}).map(([name, value]) => ({ name, value }))

export function acpMcpServer(server: AcpMcpServerSource): McpServer {
  return 'url' in server
    ? {
        type: server.transport ?? 'http',
        name: server.name,
        url: server.url,
        headers: pairs(server.headers)
      }
    : { name: server.name, command: server.command, args: [...server.args], env: pairs(server.env) }
}

/** The launch's servers for this agent. The ones Orca serves go over HTTP to an agent that says it
 *  takes MCP over HTTP; to any other they go through `orca mcp bridge` over stdio, when this app has
 *  its CLI to run, and are left out when it hasn't. */
export function acpSessionMcpServers(
  launch: { mcpServers?: McpServer[]; orcaMcpServerNames?: readonly string[] },
  initialized: Pick<InitializeResponse, 'agentCapabilities'>,
  stdioBridge: () => AcpStdioBridge | null = thisAppAcpStdioBridge
): McpServer[] {
  const servers = launch.mcpServers ?? []
  if (initialized.agentCapabilities?.mcpCapabilities?.http === true) {
    return servers
  }
  let bridge: AcpStdioBridge | null | undefined
  return servers.flatMap((server) => {
    if (!launch.orcaMcpServerNames?.includes(server.name)) {
      return [server]
    }
    bridge = bridge === undefined ? stdioBridge() : bridge
    const bridged = bridge?.(server) ?? null
    return bridged ? [bridged] : []
  })
}

/** The chat's note that code mode's server didn't reach this agent; none when it did. */
export function acpCodemodeUnavailableRow(
  launch: { orcaMcpServerNames?: readonly string[] },
  served: readonly McpServer[],
  providerSessionId: string
): ProviderTimelineEvent[] {
  const unserved = (launch.orcaMcpServerNames ?? []).filter(
    (name) => !served.some((server) => server.name === name)
  )
  if (unserved.length === 0) {
    return []
  }
  return [
    {
      type: 'item.update',
      item: `codemode-unavailable:${providerSessionId}`,
      body: {
        kind: 'status',
        tone: 'warning',
        text: 'Code mode is unavailable for this agent: it cannot take MCP servers over HTTP, and Orca has no CLI here to bridge them over stdio.'
      },
      join: { thread: providerSessionId }
    }
  ]
}

/** Writes the note on the chat's lane when code mode didn't reach this agent. */
export function applyAcpCodemodeNote(
  lane: { apply(events: readonly ProviderTimelineEvent[]): void },
  launch: { orcaMcpServerNames?: readonly string[] },
  served: readonly McpServer[],
  providerSessionId: string
): void {
  const note = acpCodemodeUnavailableRow(launch, served, providerSessionId)
  if (note.length > 0) {
    lane.apply(note)
  }
}
