import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import { OWNER_RPC_CALLER_SCOPE } from '../../runtime/rpc/callers/rpc-caller-scope'
import { RpcDispatcher } from '../../runtime/rpc/dispatcher'
import { DEFAULT_RPC_DISPATCH_CONFIG } from '../../runtime/rpc/methods/eager-rpc-method-registry'
import type { CodemodeOrcaRpc } from '../codemode-service-types'

/**
 * Every registered method over an in-process dispatcher on `runtime`, as the owner. Loads lazy RPC
 * groups dynamically on first code-mode launch so startup and misc chunks never statically import
 * isolated plugin or domain chunks.
 */
export async function codemodeOrcaRuntimeRpc(
  runtime: OrcaRuntimeService
): Promise<CodemodeOrcaRpc> {
  const loaded = await Promise.all(
    DEFAULT_RPC_DISPATCH_CONFIG.lazyGroups.map((group) => group.load())
  )
  const methods = [...DEFAULT_RPC_DISPATCH_CONFIG.methods, ...loaded.flat()]
  let dispatcher: RpcDispatcher | undefined
  return {
    methods,
    dispatch: (request, options) => {
      dispatcher ??= new RpcDispatcher({
        runtime,
        methods,
        callerScope: OWNER_RPC_CALLER_SCOPE
      })
      return dispatcher.dispatch(request, options)
    }
  }
}
