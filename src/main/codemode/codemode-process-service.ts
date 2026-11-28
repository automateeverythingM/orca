import { CodemodeService } from './codemode-service'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import type {
  CodemodeConnectorWiring,
  CodemodeOrcaRpc,
  CodemodeOrcaRpcSource,
  CodemodeServiceOptions
} from './codemode-service-types'
import { CodemodeConnectorAuth } from './connectors/codemode-connector-auth'
import { CodemodeConnectorPool } from './connectors/codemode-connector-pool'
import { CodemodeConnectorStore } from './connectors/codemode-connector-store'

let processService: CodemodeService | null = null
let processOrcaRpc: CodemodeOrcaRpcSource | undefined

async function openDefaultConnectors(): Promise<CodemodeConnectorWiring> {
  const store = await CodemodeConnectorStore.open()
  const auth = new CodemodeConnectorAuth(store)
  return { store, auth, pool: new CodemodeConnectorPool(store, auth) }
}

/** The process's service once the runtime created it; null before. */
export const installedCodemodeService = (): CodemodeService | null => processService

/** The process's one service, with the user's connector list; the first caller's options win. */
export function processCodemodeService(opts?: CodemodeServiceOptions): CodemodeService {
  return (processService ??= new CodemodeService({
    connectors: openDefaultConnectors,
    ...(processOrcaRpc ? { orcaRpc: processOrcaRpc } : {}),
    ...opts
  }))
}

/** Orca's runtime for the process's service, whether or not a chat has created it yet. */
export function setProcessCodemodeOrcaRpc(orcaRpc: CodemodeOrcaRpcSource): void {
  processOrcaRpc = orcaRpc
  processService?.setOrcaRpc(orcaRpc)
}

/**
 * Gives code-mode chats `orca.*` over this process's runtime; called where the runtime is composed.
 * Every method's module loads on the first code-mode launch, not at startup (upstream lazy-loads
 * most RPC groups).
 */
export function connectCodemodeToOrcaRuntime(runtime: OrcaRuntimeService): void {
  let loading: Promise<CodemodeOrcaRpc> | undefined
  setProcessCodemodeOrcaRpc(() => {
    loading ??= import('./orca/codemode-orca-runtime-wiring')
      .then(({ codemodeOrcaRuntimeRpc }) => codemodeOrcaRuntimeRpc(runtime))
      .catch((error: unknown) => {
        // A later launch tries again.
        loading = undefined
        throw error
      })
    return loading
  })
}
