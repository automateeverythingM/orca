import { useCallback, useMemo, useSyncExternalStore } from 'react'
import type { AgentSessionSlashCommand } from '../../../../../../shared/agent-session/agent-session-wire'
import type { AgentJournalSkillRef } from '../../../../../../shared/agent-session/journal/agent-session-journal-types'
import type { AgentType } from '../../../../../../shared/agent-status/contracts/agent-status-types'
import { nativeChatSessionSkills } from '../../../../../../shared/native-chat/input/commands/native-chat-skill-visibility'
import {
  applyNativeChatCompressionToSend,
  isCompressionResetCommand,
  type NativeChatCompressionMode
} from '../../../../../../shared/native-chat/input/composer/native-chat-compression'

type CompressionEntry = {
  selected: NativeChatCompressionMode
  applied: NativeChatCompressionMode
}

const DEFAULT_ENTRY: CompressionEntry = { selected: 'off', applied: 'off' }

const entries = new Map<string, CompressionEntry>()
const listeners = new Map<string, Set<() => void>>()

export function readNativeChatCompression(scopeKey: string): CompressionEntry {
  return entries.get(scopeKey) ?? DEFAULT_ENTRY
}

function writeEntry(scopeKey: string, next: CompressionEntry): void {
  const current = readNativeChatCompression(scopeKey)
  if (current.selected === next.selected && current.applied === next.applied) {
    return
  }
  if (next.selected === 'off' && next.applied === 'off') {
    entries.delete(scopeKey)
  } else {
    entries.set(scopeKey, next)
  }
  const scoped = listeners.get(scopeKey)
  if (!scoped) {
    return
  }
  for (const listener of scoped) {
    listener()
  }
}

export function markNativeChatCompressionApplied(
  scopeKey: string,
  mode: NativeChatCompressionMode
): void {
  writeEntry(scopeKey, { ...readNativeChatCompression(scopeKey), applied: mode })
}

export function resetNativeChatCompressionApplied(scopeKey: string): void {
  writeEntry(scopeKey, { ...readNativeChatCompression(scopeKey), applied: 'off' })
}

export function prepareNativeChatCompressedSend(input: {
  scopeKey: string
  text: string
  hasAttachments: boolean
  isCommand: boolean
  agent: AgentType
  sessionCommands?: readonly AgentSessionSlashCommand[]
  existingSkills?: readonly AgentJournalSkillRef[]
}): { text: string; skills: readonly AgentJournalSkillRef[]; commit: () => void } {
  const current = readNativeChatCompression(input.scopeKey)
  const compressed = applyNativeChatCompressionToSend({
    mode: current.selected,
    appliedMode: current.applied,
    text: input.text,
    hasAttachments: input.hasAttachments,
    isCommand: input.isCommand,
    agent: input.agent,
    sessionSkills: nativeChatSessionSkills(input.agent, input.sessionCommands),
    existingSkills: input.existingSkills
  })
  return {
    text: compressed.text,
    skills: compressed.skills,
    commit: () => {
      if (input.isCommand && isCompressionResetCommand(input.text, input.agent)) {
        resetNativeChatCompressionApplied(input.scopeKey)
      } else if (!input.isCommand && compressed.nextAppliedMode !== current.applied) {
        markNativeChatCompressionApplied(input.scopeKey, compressed.nextAppliedMode)
      }
    }
  }
}

function subscribeScope(scopeKey: string, listener: () => void): () => void {
  let scoped = listeners.get(scopeKey)
  if (!scoped) {
    scoped = new Set()
    listeners.set(scopeKey, scoped)
  }
  scoped.add(listener)
  return () => {
    scoped.delete(listener)
    if (scoped.size === 0) {
      listeners.delete(scopeKey)
    }
  }
}

/** Per-chat compression control for the composer toolbar; hidden in edit sessions and launch prompts. */
export function useNativeChatComposerCompression(
  scopeKey: string,
  hidden: boolean
):
  | { mode: NativeChatCompressionMode; onSelect: (mode: NativeChatCompressionMode) => void }
  | undefined {
  const entry = useSyncExternalStore(
    useCallback((listener) => subscribeScope(scopeKey, listener), [scopeKey]),
    () => readNativeChatCompression(scopeKey),
    () => DEFAULT_ENTRY
  )
  const onSelect = useCallback(
    (mode: NativeChatCompressionMode) => {
      writeEntry(scopeKey, { ...readNativeChatCompression(scopeKey), selected: mode })
    },
    [scopeKey]
  )
  return useMemo(
    () => (hidden ? undefined : { mode: entry.selected, onSelect }),
    [entry.selected, hidden, onSelect]
  )
}
