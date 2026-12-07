import { useCallback, useMemo } from 'react'
import { useNativeChatViewGuard } from '../pane/ownership/native-chat-view-memory'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import { persistAgentLaunchTabOrder } from '@/lib/agent-session/launch/pane/launch-agent-tab-order'
import { createWebRuntimeSessionTerminalOnHost } from '@/runtime/hosted-terminals/creation/web-runtime-terminal-creation'
import { notifyWebRuntimeTerminalCreateFailure } from '@/runtime/hosted-terminals/creation/web-runtime-terminal-create-failure-notice'
import { startStoppedWslHostForUserAct } from '@/runtime/hosts/wsl/wsl-host-user-start'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'

export type NativeChatHostCommandTerminal = {
  opening: boolean
  /** `readEnv` runs once the press is admitted and its host is up. */
  open: (
    command: string,
    readEnv?: () => Promise<Record<string, string> | undefined>
  ) => Promise<boolean>
}

/** Opens a visible terminal on the chat's own host running a command; null without a workspace. */
export function useNativeChatHostCommandTerminal(input: {
  target: RuntimeClientTarget
  worktreeId: string | null
  groupId?: string
  /** Chat tab to look up its tab group when `groupId` is not supplied explicitly. */
  sourceTabId?: string
  /** Working directory for subfolder chats; omitted uses the workspace root. */
  cwd?: string
}): NativeChatHostCommandTerminal | null {
  const { worktreeId, groupId, sourceTabId, cwd } = input
  const environmentId = input.target.kind === 'environment' ? input.target.environmentId : null
  // Kept with the chat tab, read synchronously: a notice and a transcript row can both press, and a view that
  // replaced a released one must not open a second terminal.
  const [opening, setOpening, readOpening] = useNativeChatViewGuard('host-command-terminal', false)
  const open = useCallback(
    (command: string, readEnv?: () => Promise<Record<string, string> | undefined>) => {
      if (!worktreeId || readOpening()) {
        return Promise.resolve(false)
      }
      setOpening(true)
      return (async () => {
        if (environmentId && !(await startStoppedWslHostForUserAct(environmentId))) {
          return false
        }
        const env = await readEnv?.()
        const store = useAppStore.getState()
        const resolvedGroupId =
          groupId ??
          (sourceTabId
            ? store.unifiedTabsByWorktree[worktreeId]?.find(
                (entry) => entry.entityId === sourceTabId
              )?.groupId
            : undefined)
        if (environmentId) {
          const outcome = await createWebRuntimeSessionTerminalOnHost(
            {
              worktreeId,
              environmentId,
              targetGroupId: resolvedGroupId,
              command,
              ...(cwd && { cwd }),
              ...(env && { env }),
              viewMode: 'terminal',
              activate: true
            },
            { notifyFailure: false }
          )
          if (outcome.status === 'failed') {
            notifyWebRuntimeTerminalCreateFailure(outcome.message, { environmentId, worktreeId })
            return false
          }
        } else {
          const tab = store.createTab(worktreeId, resolvedGroupId, undefined, {
            ...(cwd && { startupCwd: cwd }),
            pendingStartup: { command, ...(env && { env }) },
            viewMode: 'terminal'
          })
          store.setActiveTabType('terminal', worktreeId)
          persistAgentLaunchTabOrder(worktreeId, tab.id)
        }
        return true
      })()
        .catch(() => {
          toast.error(
            translate(
              'auto.store.slices.worktrees.localBaseRefUnshallowFailed',
              'Could not open a terminal for this workspace'
            )
          )
          return false
        })
        .finally(() => setOpening(false))
    },
    [worktreeId, groupId, sourceTabId, cwd, environmentId, readOpening, setOpening]
  )
  return useMemo(() => (worktreeId ? { opening, open } : null), [worktreeId, opening, open])
}
