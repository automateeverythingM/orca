// Orca's loopback relay for bots' HTTP tools: a bot's agent sends each call to 127.0.0.1 with its own
// token, and Orca adds the tool's saved headers or its own sign-in's token and streams it to the
// real server and back. A host list command server Orca runs once is reached through it too.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { resolve } from 'node:path'
import { BoundedMap } from '../../../shared/collections/bounded-map'
import { COMPOSIO_HEADER_SOURCE } from '../../../shared/composio/composio-apps'
import { readComposioKey } from '../../composio/composio-key-store'
import * as sharedProcesses from '../../mcp-servers/shared-process/shared-mcp-processes'
import { getMainHttpClient } from '../../network/http-client'
import { onBotToolCredentialEnded, type BotToolCredentialEnded } from '../bot-tool-credential-ended'
import * as credentials from '../tool-oauth/bot-tool-credential-source'
import { RelayAdmission, type RelayCall } from './bot-tool-relay-admission'
import { composioHeaderSource } from './bot-tool-relay-composio'
import * as grants from './bot-tool-relay-grants'
import { KeptRelayGrants, type RelayGrantAnswer } from './bot-tool-relay-kept-grants'
import type { ToolRelayKeep } from './bot-tool-relay-fronts'
import { readBody, RelayRefusal } from './bot-tool-relay-requests'
import {
  botCallerKey,
  RelayRoutes,
  resolveRelayTarget,
  type RelayRoute,
  type RelayTarget
} from './bot-tool-relay-routes'
import { RelaySessions, SESSION_ENDED, sessionScope } from './bot-tool-relay-sessions'
import * as answers from './bot-tool-relay-sign-in-answer'
import * as upstreamClient from './bot-tool-relay-upstream'

const MAX_TRACKED_PROBLEMS = 1_000
/** Why a call was aborted: the agent hung up, or the tool, its sign-in or the bot went. */
const AGENT_LEFT = Symbol('agent left')
const CREDENTIAL_ENDED = Symbol('credential ended')

const credentialKey = (folder: string, credentialId: string) => `${folder}\0${credentialId}`

export { MCP_HOST_LIST_RELAY_OWNER, relayToolUrl, type RelayFolders } from './bot-tool-relay-grants'

export class BotToolRelay {
  private server: Server | null = null
  private port = 0
  private listening: Promise<number> | null = null
  private stopListeningForEnds: (() => void) | null = null
  /** Tokens, and the daemon-held fronts that agents outliving the app reach the relay by. */
  readonly kept = new KeptRelayGrants(() => this.listen().then(() => this.server))
  private readonly sessions = new RelaySessions()
  private readonly problems = new BoundedMap<string, string>({ maxEntries: MAX_TRACKED_PROBLEMS })
  private readonly admission = new RelayAdmission()
  private readonly routes = new RelayRoutes()
  private readonly hostCalls = new WeakSet<RelayCall>()

  constructor(
    private readonly fetchUpstream: upstreamClient.RelayFetch,
    private readonly source: credentials.BotToolCredentialSource = credentials.botToolCredentialSource(),
    /** Read when used: the host list's processes import modules that import this one. */
    private readonly processes: () => sharedProcesses.RelayProcesses | null = () => null
  ) {}

  /** Another route family on this relay, matched before the bots' and host list's; the returned
   *  function removes it. */
  addRoute(route: RelayRoute): () => void {
    return this.routes.add(route)
  }

  /** The relay's address for this run of Orca; starts listening on first use. */
  async origin(): Promise<string> {
    return `http://127.0.0.1:${await this.listen()}`
  }

  /** Current host-MCP revocation generation for `owner`; pass to `grant` to guard async reads. */
  hostRevocationGeneration(owner: string): number {
    return this.kept.hostRevocationGeneration(owner)
  }

  /**
   * The relay's address and the owner's token for this run of Orca; starts listening on first use.
   * The token reaches only `folders`, as the owner's latest launch named them.
   */
  grant(
    owner: string,
    folders: grants.RelayFolders,
    /** A chat's launch, whose agent may outlive this app: it gets a daemon-held front when it can. */
    options: { keepFor?: ToolRelayKeep; hostRevocationGeneration?: number } = {}
  ): Promise<RelayGrantAnswer> {
    const origin = async () => `http://127.0.0.1:${await this.listen()}`
    return this.kept.grant(
      owner,
      folders,
      origin,
      options.keepFor,
      options.hostRevocationGeneration
    )
  }

  /** The bot a token was granted to; null once revoked, or for one no kept agent carries. */
  botOf(token: string): string | null {
    const owner = this.kept.of(token)?.owner ?? null
    return owner === grants.MCP_HOST_LIST_RELAY_OWNER ? null : owner
  }

  /** A deleted bot's token stops working and its calls are cut at once; daemons then drop its kept grants. */
  async revoke(botId: string): Promise<void> {
    const dropped = this.kept.revoke(botId)
    this.admission.abortWhere((call) => call.callerKey === botCallerKey(botId), CREDENTIAL_ENDED)
    await dropped
  }

  /** A caller whose token ended: its open calls are cut and its upstream sessions forgotten. */
  endCaller(callerKey: string): void {
    this.admission.abortWhere((call) => call.callerKey === callerKey, CREDENTIAL_ENDED)
    this.sessions.dropCaller(callerKey)
  }

  /** Drops host MCP reach from a bot's live tokens and cuts its in-flight host tool calls. */
  async revokeHostMcp(botId: string, _botFolder?: string): Promise<void> {
    this.kept.dropHost(botId)
    this.admission.abortWhere(
      (call) => call.callerKey === botCallerKey(botId) && this.hostCalls.has(call),
      CREDENTIAL_ENDED
    )
  }

  /** Why the tool's server last refused, for the Tools row; null when it hasn't. */
  lastProblem(folder: string, credentialId: string): string | null {
    return this.problems.peek(credentialKey(resolve(folder), credentialId)) ?? null
  }

  /** Stops listening, drops open calls, and forgets every token, session and problem. */
  close(): void {
    this.kept.close()
    this.processes()?.close()
    this.admission.abortWhere(() => true, CREDENTIAL_ENDED)
    this.stopListeningForEnds?.()
    this.stopListeningForEnds = null
    this.server?.closeAllConnections()
    this.server?.close()
    this.server = null
    this.port = 0
    this.listening = null
    this.sessions.clear()
    this.problems.clear()
  }

  private listen(): Promise<number> {
    this.listening ??= new Promise<number>((resolveListening, reject) => {
      const server = createServer((req, res) => {
        void this.handle(req, res)
      })
      // Streams stay open as long as the tool keeps them; only slow request headers are cut.
      server.requestTimeout = 0
      server.headersTimeout = 10_000
      server.once('error', (error) => {
        this.listening = null
        reject(error)
      })
      server.listen(0, '127.0.0.1', () => {
        const address = server.address()
        server.unref()
        this.server = server
        this.port = address && typeof address === 'object' ? address.port : 0
        this.stopListeningForEnds ??= onBotToolCredentialEnded((ended) => this.ended(ended))
        resolveListening(this.port)
      })
    })
    return this.listening
  }

  /** A removed tool, a replaced or signed-out sign-in: its calls and streams stop, its sessions go. */
  private ended({ folder, credentialId }: BotToolCredentialEnded): void {
    const key = credentialKey(folder, credentialId)
    this.admission.abortWhere((call) => call.credentialKey === key, CREDENTIAL_ENDED)
    this.sessions.dropCredential(key)
    this.problems.delete(key)
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    let call: RelayCall | null = null
    let label = ''
    try {
      const { method, target } = await resolveRelayTarget(
        this.routes,
        this.kept,
        req,
        res,
        this.port
      )
      label = `${target.callerKey} ${target.entry} ${method}`
      // Counted before any wait for a token, so slow refreshes can't pile up calls.
      call = this.kept.admitThroughFront(req, res, () =>
        this.admission.admit(
          target.callerKey,
          method,
          credentialKey(target.folder, target.entry),
          !target.shared,
          target.process !== undefined
        )
      )
      if (!call) {
        throw new RelayRefusal(429, 'Too many tool calls at once.')
      }
      if (target.scope === 'host') {
        this.hostCalls.add(call)
      }
      const { abort } = call
      res.on('close', () => {
        if (!res.writableFinished) {
          abort.abort(AGENT_LEFT)
        }
      })
      const serverId = target.process
      if (serverId === undefined) {
        await this.forward(req, res, target, abort.signal)
        return
      }
      // A host list command server Orca runs once: its child answers, not an upstream address.
      const processes = this.processes()
      if (!processes) {
        throw new RelayRefusal(404, 'This token has no such tool.')
      }
      const body = method === 'POST' ? await readBody(req) : undefined
      await processes.handle({
        folder: target.folder,
        serverId,
        req,
        res,
        body,
        signal: abort.signal
      })
    } catch (error) {
      this.fail(res, call?.abort.signal, error, label)
    } finally {
      if (call) {
        this.admission.release(call)
      }
    }
  }

  private fail(
    res: ServerResponse,
    signal: AbortSignal | undefined,
    error: unknown,
    label: string
  ) {
    const reason: unknown = signal?.aborted ? signal.reason : null
    if (reason === AGENT_LEFT || res.headersSent) {
      // A stream that started is cut, never replayed: the call may already have run.
      res.destroy()
      return
    }
    const refusal =
      reason === CREDENTIAL_ENDED
        ? new RelayRefusal(404, SESSION_ENDED)
        : error instanceof RelayRefusal
          ? error
          : new RelayRefusal(502, 'Orca couldn’t reach this tool’s server.')
    if (refusal.status >= 500 && label) {
      console.warn(`[bot-tool-relay] ${label} failed: ${refusal.message}`)
    }
    res.writeHead(refusal.status, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ error: refusal.message }))
  }

  private async forward(
    req: IncomingMessage,
    res: ServerResponse,
    { callerKey, scope: folderScope, folder, entry: credentialId, route }: RelayTarget,
    signal: AbortSignal
  ): Promise<void> {
    const body = req.method === 'POST' ? await readBody(req) : undefined
    const key = credentialKey(folder, credentialId)
    const scope = sessionScope(key, callerKey)
    const source = route?.source ?? this.source
    const request = { host: 'local', folder, credentialId, signal } as const
    let answer = await this.ask(source, request)
    let upstream: Response
    for (let tries = 1; ; tries += 1) {
      if (answer.kind === 'sign-in-needed') {
        return answers.answerSignInNeeded(req, res, body, route?.signInNeeded?.(credentialId))
      }
      if (answer.kind === 'unavailable') {
        return answers.answerUnavailable(req, res, body)
      }
      if (answer.kind === 'missing' || answer.kind === 'unreadable' || answer.kind === 'lost') {
        if (route) {
          throw new RelayRefusal(404, route.missing ?? 'This bot has no such tool.')
        }
        return answers.answerToolGone(req, res, body, folderScope ?? 'bot', answer.kind)
      }
      // Bots' and the host list's saved headers adopt an unknown session, as they always have.
      this.sessions.check(req, scope, answer, route ? route.adoptsUnknownSessions === true : true)
      upstream = await upstreamClient.sendUpstream(this.fetchUpstream, req, answer, body, signal)
      // Only Orca's own sign-in can renew a refused token; saved headers are passed on as refused,
      // unless the route words its own sign-in answer.
      if (upstream.status !== 401 || (answer.bearer === undefined && !route?.signInNeeded)) {
        break
      }
      await upstream.body?.cancel()
      if (tries === 2 || answer.bearer === undefined) {
        // A token fresh from the app, or a saved one, was refused: only a new sign-in helps.
        return answers.answerSignInNeeded(req, res, body, route?.signInNeeded?.(credentialId))
      }
      answer = await this.ask(source, { ...request, rejected: answer.bearer })
    }
    const label = `${callerKey} ${credentialId} ${req.method}`
    await this.relayResponse(req, res, { key, scope }, label, answer, upstream, signal)
  }

  /** The source's answer; a failed source is unavailable, and an aborted wait throws as cut. */
  private async ask(
    source: credentials.BotToolCredentialSource,
    request: credentials.BotToolCredentialRequest
  ): Promise<credentials.BotToolCredentialAnswer> {
    const answer = await source(request).catch(() => ({ kind: 'unavailable' as const }))
    request.signal.throwIfAborted()
    return answer
  }

  private async relayResponse(
    req: IncomingMessage,
    res: ServerResponse,
    { key, scope }: { key: string; scope: string },
    label: string,
    answer: upstreamClient.ReadyAnswer,
    upstream: Response,
    signal: AbortSignal
  ): Promise<void> {
    if (upstream.status >= 300 && upstream.status < 400) {
      await upstream.body?.cancel()
      throw new RelayRefusal(
        502,
        'The tool’s server redirected; Orca won’t send its saved values elsewhere.'
      )
    }
    if (upstream.status === 401 || upstream.status === 403) {
      this.problems.set(key, upstreamClient.refusalProblem(upstream, answer))
      console.warn(`[bot-tool-relay] ${label} ${upstream.status}`)
    } else if (upstream.ok) {
      this.problems.delete(key)
    }
    this.sessions.record(req, scope, answer, upstream)
    await upstreamClient.streamUpstreamResponse(res, upstream, signal)
  }
}

/** The relay for this process; upstream calls follow Orca's proxy settings. */
export const botToolRelay = new BotToolRelay(
  (url, init) => getMainHttpClient().fetch(url, init),
  credentials.botToolCredentialSource({
    [COMPOSIO_HEADER_SOURCE]: composioHeaderSource(readComposioKey)
  }),
  () => sharedProcesses.sharedMcpProcesses
)
