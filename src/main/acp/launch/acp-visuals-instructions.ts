// Agents that cannot load Orca's bundled skills learn of them from their standing instructions.

import type { StructuredAgentSessionLogger } from '../../native-chat/agent-session-wire/host/structured-agent-session-logger'
import {
  nativeChatVisualsSection,
  type NativeChatVisualsLaunch
} from '../../native-chat/conversation-files/native-chat-visuals-delivery'
import {
  nativeChatCompressionSection,
  type NativeChatCompressionSkillLocation
} from '../../native-chat/conversation-files/native-chat-compression-skill-location'
import type { AcpLaunchSpec } from './acp-launch-contract'
import { acpLaunchInstructions, type AcpInstructionsLaunch } from './acp-instructions'

/** Whether the visuals skill may reach this agent through its standing instructions. */
export function visualsByInstructions(spec: AcpLaunchSpec): boolean {
  return spec.instructions !== undefined && !spec.instructionsInWorkspace
}

export type AcpInstructionsLaunchFields = Pick<
  AcpInstructionsLaunch,
  | 'sessionMeta'
  | 'resumeSessionMeta'
  | 'takesSessionMeta'
  | 'sessionMetaOptional'
  | 'aroundSessionOpen'
  | 'release'
>

/** Picks the optional launch fields carried from delivered instructions onto AcpStructuredLaunch. */
export function acpInstructionsLaunchFields(
  instructions: AcpInstructionsLaunch | null
): AcpInstructionsLaunchFields {
  if (!instructions) {
    return {}
  }
  return {
    ...(instructions.sessionMeta
      ? {
          sessionMeta: instructions.sessionMeta,
          takesSessionMeta: instructions.takesSessionMeta,
          ...(instructions.resumeSessionMeta
            ? { resumeSessionMeta: instructions.resumeSessionMeta }
            : {}),
          ...(instructions.sessionMetaOptional ? { sessionMetaOptional: true as const } : {})
        }
      : {}),
    ...(instructions.aroundSessionOpen
      ? { aroundSessionOpen: instructions.aroundSessionOpen }
      : {}),
    ...(instructions.release ? { release: instructions.release } : {})
  }
}

/** Adds bundled skill sections for unloaded skills; they never stop a chat that would start without them. */
export async function acpInstructionsWithVisuals(
  spec: AcpLaunchSpec,
  deps: { dataDirectory: string; logger?: StructuredAgentSessionLogger },
  input: Parameters<typeof acpLaunchInstructions>[2],
  unloadedVisuals: NativeChatVisualsLaunch | null,
  unloadedCompressionSkill: NativeChatCompressionSkillLocation | null = null
): Promise<{ launch: AcpInstructionsLaunch | null; visuals: boolean }> {
  const sections = [
    ...(unloadedVisuals
      ? [
          nativeChatVisualsSection(
            unloadedVisuals.skill,
            spec.sharedServer ? unloadedVisuals.folder : undefined
          )
        ]
      : []),
    ...(unloadedCompressionSkill ? [nativeChatCompressionSection(unloadedCompressionSkill)] : [])
  ]
  if (sections.length > 0 && visualsByInstructions(spec)) {
    const added = sections.join('\n\n')
    const resumeSessionMeta =
      unloadedVisuals && spec.sharedServer
        ? spec.instructions?.resumeVisualsMeta?.(unloadedVisuals.folder)
        : undefined
    try {
      const launch = await acpLaunchInstructions(spec, deps.dataDirectory, {
        ...input,
        text: input.text ? `${input.text}\n\n${added}` : added
      })
      const withMeta = launch
        ? {
            ...launch,
            ...(!input.text ? { sessionMetaOptional: true as const } : {}),
            ...(resumeSessionMeta ? { resumeSessionMeta } : {})
          }
        : null
      return { launch: withMeta, visuals: unloadedVisuals !== null }
    } catch (error) {
      deps.logger?.warn(
        `${spec.agent} cannot take the bundled skill instructions; the chat starts without them`,
        {
          scope: 'nativeChatVisuals.acp',
          sessionId: input.sessionId,
          error
        }
      )
    }
  }
  return { launch: await acpLaunchInstructions(spec, deps.dataDirectory, input), visuals: false }
}
