import { StructuredAgentSessionAdapterRouter } from '../../../native-chat/agent-session-wire/providers/structured-agent-session-adapter-router'
import type { StructuredAgentRegistry } from '../../../native-chat/agent-session-wire/providers/structured-agent-registry'
import type { StructuredAgentSessionLifecycleEvent } from '../../../native-chat/agent-session-wire/providers/structured-agent-session-adapter'
import type { CodemodeService } from '../../../codemode/codemode-service'
import { processCodemodeService } from '../../../codemode/codemode-process-service'
import type { AgentSessionRecordStore } from '../records/agent-session-record-store'
import {
  codemodeRecordContext,
  codemodeRecordOptions
} from '../launch/structured-agent-codemode-launch'
import type { StructuredAgentSessionRuntimeDeps } from './structured-agent-session-runtime-contract'

type AcquireInput = Parameters<StructuredAgentSessionAdapterRouter['acquire']>[0]

/** Wires code mode into the host's adapter context, lifecycle teardown, and acquisition router. */
export function createHostCodemodeBinding(
  deps: Pick<
    StructuredAgentSessionRuntimeDeps,
    'codemodeEnabled' | 'codemodeTrustedServers' | 'codemodeLearnEnabled' | 'logger'
  >,
  store: AgentSessionRecordStore,
  deliver: (event: StructuredAgentSessionLifecycleEvent) => void
) {
  const codemode = deps.codemodeEnabled
    ? {
        enabled: deps.codemodeEnabled,
        service: processCodemodeService({
          log: (message, error) => deps.logger.warn(message, { scope: 'codemode', error }),
          ...(deps.codemodeTrustedServers ? { trustedServers: deps.codemodeTrustedServers } : {}),
          ...(deps.codemodeLearnEnabled ? { learnEnabled: deps.codemodeLearnEnabled } : {}),
          sessionOptions: codemodeRecordOptions(store),
          sessionContext: codemodeRecordContext(store)
        })
      }
    : undefined
  return {
    contextFields: codemode ? { codemode } : {},
    // Every child's end, requested or not, before the host reacts: its code-mode token dies first.
    deliverLifecycle: (event: StructuredAgentSessionLifecycleEvent) => {
      if (event.type === 'ended') {
        void codemode?.service.endChild(event.sessionId, event.acquisitionGeneration)
      }
      deliver(event)
    },
    createRouter: (agents: StructuredAgentRegistry, closeAdapters: () => Promise<void>) =>
      codemode
        ? new CodemodeAcquisitionRouter(agents, closeAdapters, codemode.service)
        : new StructuredAgentSessionAdapterRouter(agents, closeAdapters),
    teardownFields: codemode ? { stopCodemode: () => codemode.service.stop() } : {}
  }
}

/** The router, telling code mode which child each attempt's launch spawned; a failed attempt ends its own. */
export class CodemodeAcquisitionRouter extends StructuredAgentSessionAdapterRouter {
  constructor(
    agents: StructuredAgentRegistry,
    closeAdapters: () => Promise<void>,
    private readonly codemode: Pick<CodemodeService, 'bindChild' | 'endSession'>
  ) {
    super(agents, closeAdapters)
  }

  override async acquire(
    input: AcquireInput
  ): ReturnType<StructuredAgentSessionAdapterRouter['acquire']> {
    const { sessionId } = input.identity
    try {
      const acquired = await super.acquire(input)
      if (input.attemptId) {
        this.codemode.bindChild(sessionId, input.attemptId, acquired.acquisitionGeneration)
      }
      return acquired
    } catch (error) {
      if (input.attemptId) {
        void this.codemode.endSession(sessionId, input.attemptId)
      }
      throw error
    }
  }
}
