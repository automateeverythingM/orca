// Guards scripts' orca.* surface, not the machine: bash remains a separate route (Part A gate).
import type { ZodType } from 'zod'

export type OrcaMethodLabel = 'read' | 'write' | 'destructive'

/** The fields of a runtime RPC method the code-mode policy reads. */
export type OrcaMethodSource = {
  name: string
  permission: string
  params: ZodType | null
  stream?: boolean
}

const SECRET_NAME =
  /(auth|token|credential|secret|password|apikey|api-key|oauth|signin|signout|login|logout|pairing|cookie)/i

const EXCLUDED_AREAS: ReadonlySet<string> = new Set([
  'codemode',
  'accounts',
  'orcaAccount',
  'pairing',
  'pairedServerAsks',
  'mobileRelay',
  'settings',
  'plugins',
  'skills',
  'updater',
  'managedRuntime',
  'orcad',
  // prepareLaunch hands out auth env for any pane; tmuxCompat sends keys and runs shell commands.
  'agentTeams',
  // Bot management stores permission modes, member grants, schedules and prompts.
  'bots',
  // The host's MCP server list: stored commands the host runs, agents' own MCP files, relay tokens.
  'mcpServers'
])

// Why: a script must never answer or change its own chat's approvals, questions or mode.
const AGENT_SESSION_SELF_CONTROL = /respond|answer|approv|permission|setoption/i
// Why: permission changes and human checkpoints (gates) stay with the person, in any area.
const HUMAN_CONTROL = /permission|gate.*(resolve|approve|answer)/i
const DENIED_PREFIXES = ['google.bot.']

// Host↔client protocol: results, acks, stream teardown and client registration a client sends.
const CLIENT_PROTOCOL_AREAS: ReadonlySet<string> = new Set(['desktopBrowserBridge', 'mobileWeb'])
const CLIENT_PROTOCOL_PREFIXES = [
  'browser.clientHost.',
  'browser.clientPage.',
  'browser.screencast.',
  // A paired client's auto-name Try again / Dismiss; Try again also runs AI branch naming.
  'worktree.autoName.'
]
const CLIENT_PROTOCOL_LAST_SEGMENT =
  /^(commandResult|commandResultChunk|requestResult)$|unsubscribe/i
export const CODEMODE_ORCA_CLIENT_PROTOCOL_METHODS: ReadonlySet<string> = new Set([
  'host.declareClient',
  'runtime.clientCapabilities.update',
  'runtime.clientEvents.claimLegacyJournalRetirement',
  'notifications.reportDesktopPresence',
  'notifications.pushCoverage',
  'terminal.ackOutput',
  'terminal.resizeForClient',
  'terminal.updateViewport',
  'terminal.setViewerColors',
  'browser.grab.viewportBridge',
  'sidebarInputs.repoIcons',
  // A live-text viewer saying it is shown, and paired desktops' orchestration sync feed.
  'agentSession.liveTextShown',
  'agentActivity.orchestration',
  // Legacy no-ops kept for older clients and mobile input-sequence handshaking.
  'agentSession.restartResume',
  'orchestration.workerTerminalUserInput',
  'orchestration.workerChatTouch',
  'terminal.openInputSession',
  // Connection-scoped client view reporting, same protocol role as sidebarInputs.reportView.
  'layout.reportView'
])

export function isClientProtocolMethod(name: string): boolean {
  return (
    CLIENT_PROTOCOL_AREAS.has(orcaMethodArea(name)) ||
    CLIENT_PROTOCOL_PREFIXES.some((prefix) => name.startsWith(prefix)) ||
    CLIENT_PROTOCOL_LAST_SEGMENT.test(name.slice(name.lastIndexOf('.') + 1)) ||
    CODEMODE_ORCA_CLIENT_PROTOCOL_METHODS.has(name)
  )
}

/** Workspace methods a script must never reach although the rules above let them through. */
export const CODEMODE_ORCA_DENIED_METHODS: ReadonlySet<string> = new Set([
  // Approvals, questions and permission mode.
  'agentSession.respondToApproval',
  'agentSession.respondToQuestion',
  'agentSession.setOption',
  'agentSession.setTargetSelection',
  'agentSession.approveAutoReviewDenial',
  'agentSession.skipAsyncQuestions',
  'orchestration.approvalAnswer',
  'orchestration.gateResolve',
  'bots.access.decide',
  // Keys, secrets and account sign-in.
  'webhooks.secret',
  'webhooks.reveal',
  'webhooks.rotate',
  'browser.setCredentials',
  // Raw agent-browser passthrough reaches cookies and credentials that the typed methods deny.
  'browser.exec',
  'google.client.import',
  'google.client.export',
  'google.disconnect',
  'google.default.set',
  'google.bot.set',
  'bots.googleSetup.read',
  'bots.googleSetup.write',
  'bots.googleSetup.answer',
  'bots.googleSetup.start',
  'bots.googleSetup.importHostKey',
  'bots.composio.setKey',
  'bots.composio.key',
  'bots.composio.removeKey',
  'bots.composio.declineKey',
  'bots.composio.connect',
  'bots.composio.cancelConnect',
  'bots.composio.disconnect',
  'speech.openAiKey.status',
  'browser.profileImportFromBrowser',
  'browser.profileImportSitesFromBrowser',
  'browser.profileListSourceSites',
  'agentSession.toolCaller',
  // MCP sign-in and sandboxed MCP App host calls for the chat's agent.
  'agentSession.mcp',
  'agentSession.mcpAppCallTool',
  'agentSession.mcpAppDocument',
  'agentSession.mcpAppReadResource',
  'agentSession.mcpAppSetModelContext',
  // Host-side commands and remote-host control: proxyCommand, setup/archive scripts, setup approval.
  'ssh.addTarget',
  'ssh.updateTarget',
  'worktree.runApprovedSetup',
  'repo.update',
  'projectGroup.update',
  'projectGroup.updateMany',
  'repo.issueCommandWrite',
  // Stored commands the host runs later: MCP stdio servers, automation prechecks.
  'bots.tools.add',
  'bots.tools.update',
  'automation.create',
  'automation.update',
  // Bot-home plumbing; bot management (the `bots` area) is excluded.
  'worktree.releaseBotHome',
  // Its trustedOrcaHooks field marks repo hook scripts trusted.
  'ui.set'
])

export function orcaMethodArea(name: string): string {
  return name.split('.')[0] ?? name
}

export function isExposedOrcaMethod(method: OrcaMethodSource): boolean {
  const area = orcaMethodArea(method.name)
  return (
    method.permission === 'workspace' &&
    method.stream !== true &&
    !SECRET_NAME.test(method.name) &&
    !EXCLUDED_AREAS.has(area) &&
    !CODEMODE_ORCA_DENIED_METHODS.has(method.name) &&
    !(area === 'agentSession' && AGENT_SESSION_SELF_CONTROL.test(method.name)) &&
    !HUMAN_CONTROL.test(method.name) &&
    !DENIED_PREFIXES.some((prefix) => method.name.startsWith(prefix)) &&
    !isClientProtocolMethod(method.name)
  )
}
