import { EventEmitter } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ResolvedSourceControlAiGenerationParams } from '../../shared/source-control/ai/source-control-ai-operation-resolution'
import { generateBranchName } from './requests/source-control-text-generation-requests'
import { runGenerationRequest } from './agent-generation-request'
import type {
  CommitMessageGenerationTarget,
  SourceControlAgentSpawnInput,
  SpawnSourceControlAgent,
  SpawnedSourceControlAgentProcess
} from './source-control-text-generation-types'

/** A child that answers `stdout` on close, or never closes when `stdout` is null. */
function fakeSpawn(
  stdout: string | null,
  exit: { code: number; stderr: string } = { code: 0, stderr: '' }
): {
  spawnAgent: SpawnSourceControlAgent
  spawned: SourceControlAgentSpawnInput[]
  stdin: string[]
} {
  const spawned: SourceControlAgentSpawnInput[] = []
  const stdin: string[] = []
  const spawnAgent: SpawnSourceControlAgent = (input) => {
    spawned.push(input)
    const child = new EventEmitter()
    const out = new EventEmitter()
    const err = new EventEmitter()
    const input$ = Object.assign(new EventEmitter(), {
      writableEnded: false,
      end(payload?: string) {
        stdin.push(payload ?? '')
        if (stdout !== null) {
          setTimeout(() => {
            out.emit('data', Buffer.from(stdout))
            err.emit('data', Buffer.from(exit.stderr))
            child.emit('exit', exit.code)
            child.emit('close', exit.code)
          }, 0)
        }
      }
    })
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a test double with only the members the local runner reads (stdin.end/on, stdout/stderr data, close/exit, pid, kill); full Writable/Readable streams are not needed
    const agent = Object.assign(child, {
      pid: undefined,
      kill: () => true,
      stdin: input$,
      stdout: out,
      stderr: err,
      exitCode: null,
      signalCode: null,
      leaderExited: Promise.resolve(),
      ready: Promise.resolve(),
      outcomeLost: false
    }) as unknown as SpawnedSourceControlAgentProcess
    return agent
  }
  return { spawnAgent, spawned, stdin }
}

let cwd = ''
beforeEach(async () => {
  cwd = await mkdtemp(join(tmpdir(), 'orca-gen-request-test-'))
})
afterEach(async () => {
  vi.useRealTimers()
  await rm(cwd, { recursive: true, force: true })
})

describe('runGenerationRequest codemode-learn', () => {
  it('runs tool-free under strict MCP and keeps the reply intact', async () => {
    const reply = '```json\n{"worth": true, "body": "return 1"}\n```'
    const fake = fakeSpawn(reply)
    const result = await runGenerationRequest({
      params: { agentId: 'claude', model: 'opus' },
      prompt: 'BIG PROMPT',
      target: { kind: 'local', cwd, laneId: 'lane-1' },
      operation: 'codemode-learn',
      spawnAgent: fake.spawnAgent
    })
    expect(result).toMatchObject({ success: true, rawOutput: reply })
    const [spawn] = fake.spawned
    expect(spawn.binary).toBe('claude')
    const tools = spawn.args.indexOf('--tools')
    expect(tools).toBeGreaterThan(-1)
    expect(spawn.args[tools + 1]).toBe('')
    expect(spawn.args).not.toContain('--allowedTools')
    expect(spawn.args).toContain('--strict-mcp-config')
    // The prompt holds recorded tool data, so Claude keeps no session file of it.
    expect(spawn.args).toContain('--no-session-persistence')
    expect(
      spawn.args.slice(spawn.args.indexOf('--model'), spawn.args.indexOf('--model') + 2)
    ).toEqual(['--model', 'opus'])
    // The prompt goes on stdin, so a 48 KiB prompt never meets an argv limit.
    expect(spawn.args).not.toContain('BIG PROMPT')
    expect(fake.stdin).toEqual(['BIG PROMPT'])
  })

  it('forwards timeoutMs past the 60 s default', async () => {
    vi.useFakeTimers()
    const fake = fakeSpawn(null)
    const pending = runGenerationRequest({
      params: { agentId: 'claude', model: 'opus' },
      prompt: 'P',
      target: { kind: 'local', cwd },
      operation: 'codemode-learn',
      spawnAgent: fake.spawnAgent,
      timeoutMs: 180_000
    })
    let settled = false
    void pending.then(() => {
      settled = true
    })
    await vi.advanceTimersByTimeAsync(61_000)
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(120_000)
    expect(await pending).toMatchObject({
      success: false,
      error: 'Generation timed out after 180s.'
    })
  })

  it('keeps other operations on their tool list', async () => {
    const fake = fakeSpawn('feat: x')
    await runGenerationRequest({
      params: { agentId: 'claude', model: 'opus' },
      prompt: 'P',
      target: { kind: 'local', cwd },
      operation: 'commit-message',
      spawnAgent: fake.spawnAgent
    })
    const args = fake.spawned[0].args
    expect(args[args.indexOf('--tools') + 1]).not.toBe('')
    expect(args).not.toContain('--no-session-persistence')
  })

  it('asks for an update instead of retrying without --no-session-persistence', async () => {
    const fake = fakeSpawn('', {
      code: 1,
      stderr: "error: unknown option '--no-session-persistence'\n"
    })
    const result = await runGenerationRequest({
      params: { agentId: 'claude', model: 'opus' },
      prompt: 'P',
      target: { kind: 'local', cwd },
      operation: 'codemode-learn',
      spawnAgent: fake.spawnAgent
    })
    expect(result).toEqual({
      success: false,
      error: 'This Claude CLI can’t run without saving its session. Update Claude Code.'
    })
    expect(fake.spawned).toHaveLength(1)
  })
})

// Mirrors the published CLIs' commander errors (2.0.42 checks choices before unknown options).
function preEffortClaude(options: { hasDontAsk: boolean; rejectsSessionFlag?: boolean }) {
  const calls: string[][] = []
  const target: CommitMessageGenerationTarget = {
    kind: 'remote',
    cwd: '/repo',
    missingBinaryLocation: 'remote host',
    execute: async (plan) => {
      calls.push(plan.args)
      const refusal =
        !options.hasDontAsk && plan.args.includes('dontAsk')
          ? "error: option '--permission-mode <mode>' argument 'dontAsk' is invalid. Allowed choices are acceptEdits, bypassPermissions, default, plan."
          : options.rejectsSessionFlag && plan.args[1] === '--no-session-persistence'
            ? "error: unknown option '--no-session-persistence'"
            : plan.args.includes('--effort')
              ? "error: unknown option '--effort'"
              : null
      return refusal
        ? { stdout: '', stderr: refusal, exitCode: 1, timedOut: false }
        : { stdout: 'Add probe.txt', stderr: '', exitCode: 0, timedOut: false }
    }
  }
  return { calls, target }
}

function generate(
  target: CommitMessageGenerationTarget,
  params: Partial<ResolvedSourceControlAiGenerationParams> = { thinkingLevel: 'low' }
) {
  return runGenerationRequest({
    params: { agentId: 'claude', model: 'sonnet', ...params },
    prompt: 'Write a commit message.',
    target,
    operation: 'commit-message',
    spawnAgent: () => {
      throw new Error('remote targets never spawn locally')
    }
  })
}

describe('runGenerationRequest on Claude CLIs before --effort', () => {
  it('retries once without --effort on 2.0.63-2.1.37', async () => {
    const cli = preEffortClaude({ hasDontAsk: true })
    const result = await generate(cli.target)
    expect(result).toMatchObject({ success: true, rawOutput: 'Add probe.txt' })
    expect(cli.calls.map((args) => args.includes('--effort'))).toEqual([true, false])
  })

  it('steps down for dontAsk, the session flag and then --effort on 1.0.69-2.0.42, keeping a literal user value', async () => {
    const cli = preEffortClaude({ hasDontAsk: false, rejectsSessionFlag: true })
    const result = await generate(cli.target, {
      thinkingLevel: 'low',
      agentArgs: '--append-system-prompt "--no-session-persistence"'
    })
    expect(result).toMatchObject({ success: true, rawOutput: 'Add probe.txt' })
    expect(
      cli.calls.map((args) => [
        args.includes('dontAsk'),
        args[1] === '--no-session-persistence',
        args.includes('--effort'),
        args[args.indexOf('--append-system-prompt') + 1]
      ])
    ).toEqual([
      [true, true, true, '--no-session-persistence'],
      [false, true, true, '--no-session-persistence'],
      [false, false, true, '--no-session-persistence'],
      [false, false, false, '--no-session-persistence']
    ])
  })

  it('does not retry when only the user passed --effort', async () => {
    const cli = preEffortClaude({ hasDontAsk: true })
    const result = await generate(cli.target, { agentArgs: '--effort high' })
    expect(result).toMatchObject({
      success: false,
      error: expect.stringContaining("unknown option '--effort'")
    })
    expect(cli.calls).toHaveLength(1)
  })
})

function preTrustCursor() {
  const calls: string[][] = []
  const target: CommitMessageGenerationTarget = {
    kind: 'remote',
    cwd: '/repo',
    missingBinaryLocation: 'remote host',
    execute: async (plan) => {
      calls.push(plan.args)
      return plan.args.includes('--trust')
        ? { stdout: '', stderr: "error: unknown option '--trust'", exitCode: 1, timedOut: false }
        : { stdout: 'Add probe.txt', stderr: '', exitCode: 0, timedOut: false }
    }
  }
  return { calls, target }
}

describe('runGenerationRequest on Cursor CLIs', () => {
  const cursor: ResolvedSourceControlAiGenerationParams = { agentId: 'cursor', model: 'auto' }

  it('retries once without --trust on builds that reject it', async () => {
    const cli = preTrustCursor()
    const result = await generate(cli.target, cursor)
    expect(result).toMatchObject({ success: true, rawOutput: 'Add probe.txt' })
    expect(cli.calls.map((args) => args.includes('--trust'))).toEqual([true, false])
    expect(cli.calls[1]).toEqual(cli.calls[0].filter((arg) => arg !== '--trust'))
  })

  it('does not retry when the user also passed --trust', async () => {
    const cli = preTrustCursor()
    const result = await generate(cli.target, { ...cursor, agentArgs: '--trust' })
    expect(result).toMatchObject({ success: false })
    expect(cli.calls).toHaveLength(1)
  })

  it('names the workspace from the answer following the model-routing notice', async () => {
    const result = await generateBranchName({
      params: cursor,
      context: { firstPrompt: 'Fix chat autonaming' },
      target: {
        kind: 'remote',
        cwd: '/repo',
        missingBinaryLocation: 'remote host',
        execute: async () => ({
          stdout: '> Auto routed to Claude Haiku 5.5\n\nfix-chat-autonaming\n',
          stderr: '',
          exitCode: 0,
          timedOut: false
        })
      },
      spawnAgent: () => {
        throw new Error('remote targets never spawn locally')
      }
    })
    expect(result).toMatchObject({ success: true, slug: 'fix-chat-autonaming' })
  })
})

describe('runGenerationRequest on a pre-dontAsk Claude CLI under an enterprise MCP config', () => {
  function enterpriseOldClaude() {
    const calls: string[][] = []
    const target: CommitMessageGenerationTarget = {
      kind: 'remote',
      cwd: '/repo',
      missingBinaryLocation: 'remote host',
      execute: async (plan) => {
        calls.push(plan.args)
        const refusal = plan.args.includes('--strict-mcp-config')
          ? 'You cannot use --strict-mcp-config when an enterprise MCP config is present'
          : plan.args.includes('dontAsk')
            ? "error: option '--permission-mode <mode>' argument 'dontAsk' is invalid."
            : null
        return refusal
          ? { stdout: '', stderr: refusal, exitCode: 1, timedOut: false }
          : { stdout: 'Cleaned.', stderr: '', exitCode: 0, timedOut: false }
      }
    }
    return { calls, target }
  }

  it('stops tool-free dictation cleanup with a coded failure instead of loading MCP tools', async () => {
    const cli = enterpriseOldClaude()
    const result = await runGenerationRequest({
      params: { agentId: 'claude', model: 'haiku' },
      prompt: 'Clean this up.',
      target: cli.target,
      operation: 'dictation-cleanup',
      spawnAgent: () => {
        throw new Error('remote targets never spawn locally')
      }
    })
    expect(result).toMatchObject({ success: false, errorCode: 'claudeCliCannotRunToolFree' })
    expect(cli.calls).toHaveLength(2)
  })

  it('runs other operations on the legacy tool policy', async () => {
    const cli = enterpriseOldClaude()
    const result = await generate(cli.target, {})
    expect(result).toMatchObject({ success: true, rawOutput: 'Cleaned.' })
    expect(cli.calls).toHaveLength(3)
  })
})
