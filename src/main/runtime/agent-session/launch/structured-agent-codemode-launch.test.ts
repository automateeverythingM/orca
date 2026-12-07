import { describe, expect, it } from 'vitest'
import type { BotToolServer } from '../../../../shared/bot-tools'
import { acpCodemodeUnavailableRow, acpSessionMcpServers } from '../../../acp/launch/acp-mcp-server'
import { acpBotMcpServers } from '../../../bots/bot-tools-acp'
import { acpStdioBridgeFor } from '../../../acp/launch/acp-mcp-stdio-bridge'
import { CODEMODE_MCP_BRIDGE_HEADERS_ENV } from '../../../../shared/codemode/codemode-mcp-bridge'
import { SessionMcpTools, withSessionMcpToolsEnv } from '../../../mcp-servers/session-mcp-tools'
import { codexBotToolsThreadConfig } from '../../../bots/bot-tools-codex'
import { PI_BOT_TOOLS_ENV, piBotToolsConfig } from '../../../bots/bot-tools-pi'
import { claudeBotSessionOptions } from '../../../claude/structured/launch/claude-bot-session-options'
import {
  CODEMODE_TOKEN_ENV,
  codemodeGateMode,
  withCodemodeTools
} from './structured-agent-codemode-launch'

const TOKEN = 'a'.repeat(64)
const URL = 'http://127.0.0.1:4100/codemode/mcp'
const FAKE_URL = 'http://127.0.0.1:4200/c/AbCdEfGh12345678/mcp'
const BEARER = `Bearer ${TOKEN}`
const REFERENCED = `Bearer \${${CODEMODE_TOKEN_ENV}}`

function codemode(enabled: boolean) {
  const launched: string[] = []
  return {
    launched,
    launch: {
      enabled: () => enabled,
      service: {
        // The service's answer for a chat with connector `fake` enabled and on.
        launchServer: async ({ sessionId }: { sessionId: string }): Promise<BotToolServer[]> => {
          launched.push(sessionId)
          return [
            { name: 'orca', url: URL, transport: 'http', headers: { authorization: BEARER } },
            { name: 'fake', url: FAKE_URL, transport: 'http', headers: { authorization: BEARER } }
          ]
        },
        endSession: async () => {}
      }
    }
  }
}

function toolsFor(
  agent: string,
  base: SessionMcpTools = SessionMcpTools.none
): Promise<SessionMcpTools> {
  return withCodemodeTools(base, codemode(true).launch, {
    agent,
    sessionId: 's1',
    launchId: 'launch-1',
    root: '/work',
    env: {},
    mode: () => 'ask'
  })
}

const basis = { instructions: async () => null, readOnly: null }

describe('code mode in a structured launch', () => {
  it('gives Claude orca and each connector, naming the token variable, with the token in its env', async () => {
    const tools = await toolsFor('claude')
    const options = await claudeBotSessionOptions(basis, [], tools, {
      refused: { mcpConfig: false, envToDelete: [] },
      mcpServersDelivery: 'argv'
    })
    expect(options.mcpServers).toEqual({
      orca: { type: 'http', url: URL, headers: { authorization: REFERENCED } },
      fake: { type: 'http', url: FAKE_URL, headers: { authorization: REFERENCED } }
    })
    const env = withSessionMcpToolsEnv({ NO_PROXY: 'corp.example' }, tools)
    expect(env[CODEMODE_TOKEN_ENV]).toBe(TOKEN)
    expect(env.NO_PROXY).toBe('corp.example,127.0.0.1,localhost,::1')
  })

  it("starts Claude without code mode, and without the bot's tools-off note, when managed settings refuse MCP config", async () => {
    const tools = await toolsFor('claude')
    const options = await claudeBotSessionOptions(basis, [], tools, {
      refused: { mcpConfig: true, envToDelete: [] },
      mcpServersDelivery: 'argv'
    })
    expect(options.mcpServers).toBeUndefined()
    expect(options.systemPrompt).toBeUndefined()
  })

  it("puts the literal bearer in Codex's thread config and none of it in Codex's env", async () => {
    const tools = await toolsFor('codex')
    expect(codexBotToolsThreadConfig(tools, new Set())).toEqual({
      'mcp_servers.orca.url': URL,
      'mcp_servers.orca.http_headers': { authorization: BEARER },
      'mcp_servers.fake.url': FAKE_URL,
      'mcp_servers.fake.http_headers': { authorization: BEARER }
    })
    expect(withSessionMcpToolsEnv({}, tools)[CODEMODE_TOKEN_ENV]).toBeUndefined()
    expect(tools.commandEnv).toEqual({})
  })

  it("adds orca and each connector to Pi's tool config, naming the token variable", async () => {
    const tools = await toolsFor('pi')
    expect(JSON.parse(piBotToolsConfig(tools) ?? '{}')).toEqual({
      orca: { url: URL, headers: { authorization: REFERENCED } },
      fake: { url: FAKE_URL, headers: { authorization: REFERENCED } }
    })
    expect(withSessionMcpToolsEnv({}, tools)[CODEMODE_TOKEN_ENV]).toBe(TOKEN)
    expect(PI_BOT_TOOLS_ENV).toBe('ORCA_PI_BOT_TOOLS')
  })

  it('adds nothing and opens no code-mode session when the setting is off', async () => {
    const off = codemode(false)
    const tools = await withCodemodeTools(SessionMcpTools.none, off.launch, {
      agent: 'claude',
      sessionId: 's1',
      launchId: 'launch-1',
      root: '/work',
      env: {},
      mode: () => 'ask'
    })
    expect(off.launched).toEqual([])
    expect(tools.servers).toEqual([])
    expect(piBotToolsConfig(tools)).toBeNull()
    expect(codexBotToolsThreadConfig(tools, new Set())).toEqual({})
    expect(
      await claudeBotSessionOptions(basis, [], tools, {
        refused: { mcpConfig: false, envToDelete: [] },
        mcpServersDelivery: 'argv'
      })
    ).toEqual({})
  })

  it('replaces a bot server named like a connector with the connector', async () => {
    const relay = { grant: async () => ({ origin: 'http://127.0.0.1:4300', token: 'bot' }) }
    const base = await SessionMcpTools.for(
      relay,
      { bot: { botId: 'b1', folder: '/bot' }, agent: 'claude' },
      {
        own: [
          { name: 'fake', command: 'bot-fake', args: [] },
          { name: 'keep', command: 'bot-keep', args: [] }
        ]
      }
    )
    const tools = await toolsFor('claude', base)
    const options = await claudeBotSessionOptions(basis, [], tools, {
      refused: { mcpConfig: false, envToDelete: [] },
      mcpServersDelivery: 'argv'
    })
    expect(options.mcpServers).toEqual({
      keep: { type: 'stdio', command: 'bot-keep', args: [] },
      orca: { type: 'http', url: URL, headers: { authorization: REFERENCED } },
      fake: { type: 'http', url: FAKE_URL, headers: { authorization: REFERENCED } }
    })
    expect(tools.botServers.map((server) => server.name)).toEqual(['keep'])
    const acp = acpBotMcpServers(await toolsFor('gemini', base))
    expect(acp.map((server) => [server.name, 'url' in server ? server.url : null])).toEqual([
      ['keep', null],
      ['orca', URL],
      ['fake', FAKE_URL]
    ])
  })

  it('gives an ACP agent orca and its connectors only when it says it takes MCP over HTTP', async () => {
    const tools = await toolsFor('gemini')
    const launch = {
      mcpServers: acpBotMcpServers(tools),
      codemodeMcpServerNames: tools.orcaServerNames
    }
    const withoutHttp = acpSessionMcpServers(launch, { agentCapabilities: {} })
    const withHttp = acpSessionMcpServers(launch, {
      agentCapabilities: { mcpCapabilities: { http: true } }
    })
    expect(withoutHttp).toEqual([])
    expect(acpCodemodeUnavailableRow(launch, withoutHttp, 'p1')).toEqual([
      expect.objectContaining({
        item: 'codemode-unavailable:p1',
        body: expect.objectContaining({ kind: 'status', tone: 'warning' })
      })
    ])
    expect(acpCodemodeUnavailableRow(launch, withHttp, 'p1')).toEqual([])
    expect(acpCodemodeUnavailableRow({}, [], 'p1')).toEqual([])
    const headers = [{ name: 'authorization', value: BEARER }]
    expect(withHttp).toEqual([
      { type: 'http', name: 'orca', url: URL, headers },
      { type: 'http', name: 'fake', url: FAKE_URL, headers }
    ])
  })

  it('bridges orca and its connectors over stdio to an ACP agent without MCP over HTTP', async () => {
    const tools = await toolsFor('gemini')
    const launch = {
      mcpServers: [
        { name: 'own', command: 'own-server', args: [], env: [] },
        ...acpBotMcpServers(tools)
      ],
      codemodeMcpServerNames: tools.orcaServerNames
    }
    let asked = 0
    const bridged = acpSessionMcpServers(launch, { agentCapabilities: {} }, () => {
      asked += 1
      return acpStdioBridgeFor('/Apps/Orca/bin/orca', 'darwin')
    })
    const env = [
      { name: CODEMODE_MCP_BRIDGE_HEADERS_ENV, value: JSON.stringify({ authorization: BEARER }) }
    ]
    expect(asked).toBe(1)
    expect(bridged).toEqual([
      { name: 'own', command: 'own-server', args: [], env: [] },
      { name: 'orca', command: '/Apps/Orca/bin/orca', args: ['mcp', 'bridge', '--url', URL], env },
      {
        name: 'fake',
        command: '/Apps/Orca/bin/orca',
        args: ['mcp', 'bridge', '--url', FAKE_URL],
        env
      }
    ])
    // The token rides in env only.
    expect(JSON.stringify(bridged.map((server) => 'args' in server && server.args))).not.toContain(
      TOKEN
    )
    expect(acpCodemodeUnavailableRow(launch, bridged, 'p1')).toEqual([])
    const winCmd = acpStdioBridgeFor('C:\\orca\\orca.cmd', 'win32')(bridged[1]!)
    expect(winCmd).toBeNull()
    const win = acpStdioBridgeFor('C:\\orca\\orca.cmd', 'win32')(acpBotMcpServers(tools)[0]!)
    expect(win).toMatchObject({ command: 'cmd', args: expect.arrayContaining(['/c']) })
  })
})

describe('codemodeGateMode', () => {
  it("follows the session's saved permission mode on every read", () => {
    const record = { provider: 'claude', permissionMode: 'ask' }
    const mode = codemodeGateMode(
      () => record,
      () => null,
      's1',
      'full-access'
    )
    expect(mode()).toBe('ask')
    record.permissionMode = 'full-access'
    expect(mode()).toBe('full-access')
  })

  it('is read-only for a Look-around session and for a session whose record is gone', () => {
    const record = { provider: 'claude', permissionMode: 'full-access' }
    expect(
      codemodeGateMode(
        () => record,
        () => 'look-around',
        's1',
        undefined
      )()
    ).toBe('read-only')
    expect(
      codemodeGateMode(
        () => null,
        () => null,
        's1',
        'full-access'
      )()
    ).toBe('read-only')
  })
})
