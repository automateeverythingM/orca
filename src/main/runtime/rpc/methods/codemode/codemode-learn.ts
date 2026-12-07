import { rm, stat } from 'node:fs/promises'
import type {
  CodemodeLearnListView,
  CodemodeLearnStats,
  CodemodeLearnStatusView,
  CodemodeRepeatedChain
} from '../../../../../shared/codemode/codemode-learn-types'
import { CodemodeLearnDismiss } from '../../../../../shared/rpc-contract/codemode/codemode-learn-params'
import { installedCodemodeService } from '../../../../codemode/codemode-process-service'
import type { CodemodeService } from '../../../../codemode/codemode-service'
import {
  chainsAreFresh,
  refreshChains,
  type LearnChainJournal,
  type LearnChainLog
} from '../../../../codemode/learn/codemode-learn-journal-source'
import { learnStorePath } from '../../../../codemode/learn/codemode-learn-recorder'
import type { CodemodeLearnRemote } from '../../../../codemode/learn/store/codemode-learn-ops'
import { getStructuredAgentSessionHost } from '../../../../native-chat/agent-session-wire/host/structured-agent-session-registry'
import { defineMethod, type RpcContext } from '../../core'

/** Most repeated scripts listed. */
const LEARN_LIST_LIMIT = 50
const NO_STATS: CodemodeLearnStats = { runs: 0, calls: 0, bytes: 0, oldest: null }

type LearnService = Pick<
  CodemodeService,
  'learnEnabled' | 'learnStore' | 'closeLearnStore' | 'learnRunner'
>

/** Deletes a Learn store file with its write-ahead log and shared-memory files; missing ones are fine. */
export async function removeLearnStoreFiles(path: string): Promise<void> {
  await Promise.all([path, `${path}-wal`, `${path}-shm`].map((file) => rm(file, { force: true })))
}

export type CodemodeLearnMethodDeps = {
  /** Code mode runs only in the desktop app (its worker and WASM ship only there). */
  desktop: () => boolean
  /** The process's one code-mode service: the Learn switch and the store its recorder writes. */
  service: (ctx: RpcContext) => Promise<LearnService>
  /** Whether the profile has a Learn store file; with the switch off, no worker starts without one. */
  storeExists: () => Promise<boolean>
  /** Deletes the store file (and its -wal/-shm); called only after the worker is closed. */
  removeStoreFiles: () => Promise<void>
  /** The chats' records and journal readers; null when no chat host is installed. */
  journal: (ctx: RpcContext) => Promise<LearnChainJournal | null>
  now: () => number
  log: LearnChainLog
}

/** The Learn switch as the settings say now; read off, a Learn run going is stopped (as Clear stops
 *  it), so its writer request or replay ends now rather than at the run's next step. Settings reads
 *  status as soon as the switch is saved, so switching off stops the run at once. */
export function learnSwitch(
  service: Pick<CodemodeService, 'learnEnabled' | 'learnRunner'>
): boolean {
  const enabled = service.learnEnabled()
  if (!enabled) {
    service.learnRunner().stop()
  }
  return enabled
}

/** The process's code-mode service, which the session host installs. */
export async function installedService(ctx: RpcContext): Promise<CodemodeService> {
  // Why: the host's install creates the service; Settings must share its store, never open another.
  await ctx.runtime.ensureStructuredAgentSessionHost()
  const service = installedCodemodeService()
  if (!service) {
    throw new Error('Learn unavailable')
  }
  return service
}

export async function runtimeJournal(ctx: RpcContext): Promise<LearnChainJournal | null> {
  await ctx.runtime.ensureStructuredAgentSessionHost()
  const host = getStructuredAgentSessionHost()
  if (!host) {
    return null
  }
  return {
    records: () => host.deps.store.listRecords(),
    readers: host.deps.journalDatabase.readers
  }
}

const RUNTIME_DEPS: CodemodeLearnMethodDeps = {
  desktop: () => process.versions.electron !== undefined,
  service: installedService,
  storeExists: () =>
    stat(learnStorePath()).then(
      () => true,
      () => false
    ),
  removeStoreFiles: () => removeLearnStoreFiles(learnStorePath()),
  journal: runtimeJournal,
  now: Date.now,
  log: (message, error) => console.warn(`[codemode] ${message}`, error ?? '')
}

export type LearnChainSource = {
  journal: (ctx: RpcContext) => Promise<LearnChainJournal | null>
  now: () => number
  log: LearnChainLog
}

/** The saved chains not dismissed, computed again from the chats when older than 10 minutes. */
export async function listedChains(
  deps: LearnChainSource,
  ctx: RpcContext,
  store: CodemodeLearnRemote
): Promise<{ chains: CodemodeRepeatedChain[]; computedAt: number | null }> {
  let current = await store.chains()
  if (!chainsAreFresh(current.computedAt, deps.now())) {
    const journal = await deps.journal(ctx)
    if (journal) {
      try {
        await refreshChains({ journal, store, now: deps.now, log: deps.log })
        // Why: read back what was saved; a refresh that lost to Clear saved nothing and lists nothing.
        current = await store.chains()
      } catch (error) {
        deps.log('Learn could not compute repeated chains; showing the saved ones', error)
      }
    }
  }
  // Why: a dismiss applies at once, without computing the chains again.
  const dismissed = new Set(await store.dismissed())
  return {
    chains: current.chains.filter((chain) => !dismissed.has(chain.signature)),
    computedAt: current.computedAt
  }
}

/** `codemode.learn.*`: Settings › Code mode › Learn. Each call is the person's own action there. */
export function codemodeLearnMethods(deps: CodemodeLearnMethodDeps) {
  const open = async (ctx: RpcContext) => {
    if (!deps.desktop()) {
      throw new Error('code mode is only available in the desktop app')
    }
    return deps.service(ctx)
  }

  /** Stops the worker, then deletes the store file and its -wal/-shm. */
  const removeStore = async (service: LearnService) => {
    await service.closeLearnStore()
    await deps.removeStoreFiles()
  }

  return [
    defineMethod({
      name: 'codemode.learn.status',
      permission: 'workspace',
      share: 'not-shared',
      params: null,
      handler: async (_params, ctx): Promise<CodemodeLearnStatusView> => {
        const service = await open(ctx)
        const enabled = learnSwitch(service)
        // Why: with the switch off, report what an earlier session left (so Clear can remove it)
        // without starting the worker when there is nothing on disk.
        const stats =
          enabled || (await deps.storeExists()) ? await service.learnStore().stats() : NO_STATS
        return { enabled, stats }
      }
    }),
    defineMethod({
      name: 'codemode.learn.list',
      permission: 'workspace',
      share: 'not-shared',
      params: null,
      handler: async (_params, ctx): Promise<CodemodeLearnListView> => {
        const service = await open(ctx)
        if (!learnSwitch(service)) {
          return { scripts: [], chains: [], chainsComputedAt: null }
        }
        const store = service.learnStore()
        const scripts = await store.repeatedScripts(deps.now(), LEARN_LIST_LIMIT)
        const listed = await listedChains(deps, ctx, store)
        return { scripts, chains: listed.chains, chainsComputedAt: listed.computedAt }
      }
    }),
    defineMethod({
      name: 'codemode.learn.dismiss',
      permission: 'workspace',
      share: 'not-shared',
      params: CodemodeLearnDismiss,
      handler: async (params, ctx): Promise<Record<string, never>> => {
        const service = await open(ctx)
        if (!service.learnEnabled()) {
          throw new Error('Learn is off')
        }
        await service.learnStore().dismiss(params.key)
        return {}
      }
    }),
    defineMethod({
      name: 'codemode.learn.clear',
      permission: 'workspace',
      share: 'not-shared',
      params: null,
      handler: async (_params, ctx): Promise<Record<string, never>> => {
        const service = await open(ctx)
        // Why: a Learn run going now stops; whatever it would still write is refused anyway.
        service.learnRunner().stop()
        if (service.learnEnabled()) {
          const store = service.learnStore()
          try {
            await store.clear()
          } catch (error) {
            // Why: a store that will not open (a damaged file) or answer must still go when asked.
            deps.log('Learn could not empty its store; deleting the file instead', error)
            await removeStore(service)
            return {}
          }
          // Why: the rows are gone, so Clear has worked; VACUUM on a big store can outlast a call.
          void store
            .compact()
            .catch((error: unknown) =>
              deps.log('Learn could not shrink its file after Clear', error)
            )
        } else if (await deps.storeExists()) {
          // Why: with the switch off nothing should stay on disk, and a leftover file would start
          // the worker on every Settings visit; stop the worker first so the file is not in use.
          await removeStore(service)
        }
        return {}
      }
    })
  ]
}

export const CODEMODE_LEARN_METHODS = codemodeLearnMethods(RUNTIME_DEPS)
