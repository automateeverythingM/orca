// Fork: `orca mcp bridge --url <url>`: the stdio server Orca hands an ACP agent that can't take MCP
// over HTTP, so code mode still reaches it. It bridges the agent's stdio to one of Orca's own
// loopback addresses with the headers in ORCA_MCP_BRIDGE_HEADERS. It never asks the running Orca
// anything and never writes to stdout anything but the protocol: a failure is one line on stderr.
import type { CommandHandler } from '../dispatch/dispatch'
import { getRequiredStringFlag } from '../arguments/flags'
import { readOrcaCliVersion } from '../cli-version'
import { bridgeMcpServer } from '../../main/mcp-servers/agent-files/mcp-connect-bridge'
import {
  CODEMODE_MCP_BRIDGE_HEADERS_ENV,
  codemodeMcpBridgeHeaders,
  codemodeMcpBridgeTarget
} from '../../shared/codemode/codemode-mcp-bridge'

const bridge: CommandHandler = async ({ flags }) => {
  const url = getRequiredStringFlag(flags, 'url')
  const target = codemodeMcpBridgeTarget(url)
  const headers = codemodeMcpBridgeHeaders(process.env[CODEMODE_MCP_BRIDGE_HEADERS_ENV])
  if (!target || !headers) {
    process.stderr.write(
      target
        ? `orca mcp bridge: ${CODEMODE_MCP_BRIDGE_HEADERS_ENV} is not a JSON object of strings\n`
        : 'orca mcp bridge: --url must be an http address on this machine\n'
    )
    process.exitCode = 1
    return
  }
  try {
    process.exitCode = await bridgeMcpServer(
      async () => ({ on: true, url: target.href, headers }),
      readOrcaCliVersion() ?? '0.0.0',
      async () => 1
    )
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    process.stderr.write(`orca mcp bridge: ${reason}\n`)
    process.exitCode = 1
  }
}

export const MCP_BRIDGE_HANDLERS: Record<string, CommandHandler> = { 'mcp bridge': bridge }
