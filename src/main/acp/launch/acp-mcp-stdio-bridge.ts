// Fork: code mode over stdio for ACP agents that don't take MCP over HTTP. Each of Orca's own
// servers becomes this app's `orca mcp bridge --url <url>`, which carries the agent's stdio to that
// address; its headers (the session's token) ride in the server's env, never in its argv.
import { existsSync } from 'node:fs'
import type { McpServer, McpServerHttp } from '../generated/acp-protocol.generated'
import { getAppEnvironment, hasAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import {
  CODEMODE_MCP_BRIDGE_HEADERS_ENV,
  codemodeMcpBridgeArgs
} from '../../../shared/codemode/codemode-mcp-bridge'
import { thisAppOrcaCliLauncher } from '../../cli/launchers/this-app-orca-cli-launcher'
import { cmdShimArgument } from '../../bots/bot-tools-claude'

/** One of Orca's HTTP servers as a stdio server the agent can start; null when it can't be. */
export type AcpStdioBridge = (server: McpServer) => McpServer | null

export function acpStdioBridgeFor(launcher: string, platform: NodeJS.Platform): AcpStdioBridge {
  return (server) => {
    if (!isHttpServer(server)) {
      return null
    }
    const args = codemodeMcpBridgeArgs(server.url)
    const headers = Object.fromEntries(server.headers.map(({ name, value }) => [name, value]))
    const env = [{ name: CODEMODE_MCP_BRIDGE_HEADERS_ENV, value: JSON.stringify(headers) }]
    // A dev build's launcher is a .cmd script, which agents can only start through cmd.
    return platform === 'win32' && /\.(cmd|bat)$/i.test(launcher)
      ? {
          name: server.name,
          command: 'cmd',
          args: ['/c', launcher, ...args.map(cmdShimArgument)],
          env
        }
      : { name: server.name, command: launcher, args, env }
  }
}

function isHttpServer(server: McpServer): server is McpServer & McpServerHttp {
  return (server.type === 'http' || server.type === 'sse') && typeof server.url === 'string'
}

/** This app's bridge; null when it has no `orca` CLI to run (a dev serve never installs one). */
export function thisAppAcpStdioBridge(): AcpStdioBridge | null {
  if (!hasAppEnvironment()) {
    return null
  }
  const launcher = thisAppOrcaCliLauncher(getAppEnvironment().getPath('userData'))
  return launcher && existsSync(launcher) ? acpStdioBridgeFor(launcher, process.platform) : null
}
