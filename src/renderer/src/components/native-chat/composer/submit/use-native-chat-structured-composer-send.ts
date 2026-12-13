import { useCallback, useRef } from 'react'
import { translate } from '@/i18n/i18n'
import { parseAgentSessionInteractionCommand } from '../../../../../../shared/agent-session/options/permissions/agent-session-interaction-mode'
import * as composerCommands from '../../../../../../shared/agent-session/view/structured-agent-session-composer'
import type { AgentType } from '../../../../../../shared/agent-status/contracts/agent-status-types'
import { formatAgentTypeLabel } from '../../../../../../shared/agent-status/presentation/agent-type-label'
import { mayHoldAgentReferences } from '../../../../../../shared/orchestration/mailbox/orchestration-agent-reference'
import type { NativeChatComposerImageAttachment } from '../../attachments/chips/native-chat-image-attachment'
import { nativeChatAttachImagesAgainReason } from '../../attachments/chips/native-chat-image-reattach'
import { nativeChatComposerDraftLeftAfterSend } from '../../drafts/native-chat-composer-draft-comparison'
import * as draftMemory from '../../drafts/native-chat-composer-draft-memory'
import * as draftStore from '../../drafts/native-chat-composer-draft-store'
import * as draftStaging from '../../drafts/native-chat-draft-attachment-staging'
import * as pastedText from '../../paste/native-chat-composer-pasted-text-references'
import { prepareNativeChatCompressedSend } from '../controls/native-chat-compression-state'
import * as promptDoc from '../editor/native-chat-prompt-document'
import { serializeNativeChatAgentReferences } from '../pickers/native-chat-agent-reference-send'
import type { NativeChatPickerState } from '../pickers/use-native-chat-picker-state'
import { withNativeChatReplyContext } from '../reply/native-chat-reply-quote'
import * as replyTarget from '../reply/native-chat-reply-target'
import type { NativeChatComposerSendIntent } from './native-chat-composer-send-intent'
import {
  classifyNativeChatStructuredSubmission,
  dispatchNativeChatStructuredComposerText,
  nativeChatStructuredSendFailureNotice
} from './native-chat-structured-composer-dispatch'
import type { NativeChatStructuredComposerTransport } from './native-chat-structured-composer-transport'
import { completeNativeChatStructuredUserAction } from './native-chat-structured-user-action'

export type UseNativeChatStructuredComposerSendArgs = {
  agent: AgentType
  draftScopeKey: string
  imageAttachments: readonly NativeChatComposerImageAttachment[]
  structuredTransport?: NativeChatStructuredComposerTransport
  isComposing: () => boolean
  /** The picker's reading of the text: a command, the chat's or the agent's, never carries a reply. */
  classifySend: NativeChatPickerState['classifySend']
  clearSkillOrigin: () => void
  setDraft: (value: string) => void
  setCaret: (caret: number) => void
}

export type NativeChatStructuredComposerSend = (
  text: string,
  attachments?: readonly NativeChatComposerImageAttachment[],
  intent?: NativeChatComposerSendIntent
) => Promise<boolean>

/** Clear submitted composer content only after structured transport acceptance. */
export function useNativeChatStructuredComposerSend({
  agent,
  draftScopeKey,
  imageAttachments,
  structuredTransport,
  isComposing,
  classifySend,
  clearSkillOrigin,
  setDraft,
  setCaret
}: UseNativeChatStructuredComposerSendArgs): NativeChatStructuredComposerSend {
  const pendingModeScopeRef = useRef<string | null>(null)
  return useCallback<NativeChatStructuredComposerSend>(
    async (text, attachments = imageAttachments, intent): Promise<boolean> => {
      // Picked commands must also wait for pending attachments to acquire paths.
      if (!structuredTransport || attachments.some((attachment) => attachment.pending)) {
        return false
      }
      if (!pastedText.admitNativeChatPastedText(draftScopeKey, text, structuredTransport.onError)) {
        return false
      }
      const submitted = draftStore.readNativeChatComposerDraft(draftScopeKey)
      const submittedText = text
      text = pastedText.projectNativeChatPastedText(text, submitted.pastedTextFiles)
      const pickedModeSkill = promptDoc.promptHasInteractionModeSkill(
        agent,
        text,
        submitted.document
      )
      const { hostCommand, interactionPrefix } = classifyNativeChatStructuredSubmission(
        agent,
        text,
        pickedModeSkill,
        structuredTransport
      )
      if (interactionPrefix && pendingModeScopeRef.current === draftScopeKey) {
        return false
      }
      // Blocked hosts cannot take turns/conversation commands; option commands only configure later turns.
      if (
        structuredTransport.sendBlockedReason !== undefined &&
        (!hostCommand ||
          composerCommands.structuredAgentSessionCommandChangesConversation(text, agent))
      ) {
        structuredTransport.onError(structuredTransport.sendBlockedReason)
        return false
      }
      // A command picked while images await re-attaching would send them without a file.
      const attachAgain = nativeChatAttachImagesAgainReason(attachments)
      if (attachAgain) {
        structuredTransport.onError(attachAgain)
        return false
      }
      if (attachments.length > 0 && hostCommand) {
        structuredTransport.onError(
          translate(
            'components.native-chat.composer.commandAttachmentsUnsupported',
            'Remove attachments before using a chat-session command.'
          )
        )
        return false
      }
      // A conversation command reveals at the press, not after its round trip; options move nothing.
      if (
        hostCommand &&
        composerCommands.structuredAgentSessionCommandChangesConversation(text, agent)
      ) {
        structuredTransport.onSubmitted?.()
      }
      const isCurrent = structuredTransport.capturePresentation()
      const revealAdmitted =
        structuredTransport.captureAdmittedReveal?.() ?? structuredTransport.onSubmitted
      if (
        mayHoldAgentReferences(submittedText) &&
        (!hostCommand ||
          (structuredTransport.threadGoal &&
            composerCommands.isStructuredAgentSessionGoalCommand(text)))
      ) {
        text = serializeNativeChatAgentReferences(
          submittedText,
          submitted.document,
          submitted.pastedTextFiles,
          hostCommand ? 'goal' : 'message'
        )
      }
      if (interactionPrefix) {
        text = parseAgentSessionInteractionCommand(agent, text)?.prompt ?? interactionPrefix.prompt
      }
      // A reply is part of the message, quoted once here. Only a listed command (the chat's own or
      // the agent's, such as /review) and a picked mode skill go without it, keeping it for the next
      // message: words that merely start like one, such as a path or $HOME, are a message.
      const reply =
        !hostCommand && !pickedModeSkill && classifySend(text) !== 'command'
          ? replyTarget.readNativeChatReplyTarget(draftScopeKey)
          : null
      if (reply) {
        const body = structuredTransport.addressReply?.(text, reply.groupBotId) ?? { text }
        if ('error' in body) {
          structuredTransport.onError(body.error)
          return false
        }
        text = withNativeChatReplyContext(body.text, reply, formatAgentTypeLabel(agent))
      }
      const submission = draftMemory.captureNativeChatComposerSubmission(draftScopeKey)
      let consumed = false
      let replyTakenAt: number | undefined
      let completeAddition = false
      submission.stopObserving = draftMemory.subscribeToNativeChatComposerDraftAppend(
        draftScopeKey,
        (addition) => {
          if (typeof addition !== 'function' && addition.document !== undefined) {
            completeAddition = true
          }
        }
      )
      const stagedInput =
        !hostCommand &&
        !structuredTransport.attachmentStagingScope &&
        (draftStaging.hasNativeChatStagedFiles(draftScopeKey) ||
          (structuredTransport.runtimeEnvironmentId !== null &&
            draftStaging.hasRestoredNativeChatDraftPaths(draftScopeKey)))
          ? draftStaging.captureNativeChatStagedInput(draftScopeKey, { text, attachments })
          : undefined
      let transferred = false
      const consume = () => {
        // A round trip may outlast edits in any composer for this conversation; remove only the submitted content.
        const submitted = submission.draft
        if (!submitted || consumed) {
          return
        }
        consumed = true
        // Only the reply this send captured; a newer Reply picked meanwhile stays.
        // Custody only if this send really took its reply; one picked meanwhile stays the user's.
        if (replyTarget.settleNativeChatReplySend(draftScopeKey, reply?.id) && reply) {
          replyTakenAt = replyTarget.nativeChatReplyCustody(draftScopeKey)
        }
        const left = nativeChatComposerDraftLeftAfterSend(
          draftStore.readNativeChatComposerDraft(draftScopeKey),
          submitted
        )
        if (!left) {
          return
        }
        const updateDraft = (
          patch: Parameters<typeof draftStore.updateNativeChatComposerDraft>[1]
        ) => draftStore.updateNativeChatComposerDraft(draftScopeKey, patch, 'immediate')
        if (completeAddition) {
          updateDraft({ ...left, document: left.document })
        }
        if (hostCommand && !isCurrent()) {
          if (!completeAddition) {
            updateDraft({ text: left.text, document: undefined, images: left.images })
          }
          return
        }
        updateDraft({ images: left.images })
        // A live composition owns the field, which keeps only what it composed once cleared.
        const composing = isComposing()
        setDraft(composing ? '' : left.text)
        setCaret(composing ? 0 : left.text.length)
        clearSkillOrigin()
      }
      // A refused command returns only to an empty composer; a lone command typed since would be replaced.
      const recoversDraft = () => {
        const current = draftStore.readNativeChatComposerDraft(draftScopeKey)
        return (
          consumed &&
          (!hostCommand || (current.text.trim() === '' && (current.images?.length ?? 0) === 0))
        )
      }
      const compressed = prepareNativeChatCompressedSend({
        scopeKey: draftScopeKey,
        text,
        hasAttachments: attachments.length > 0,
        isCommand: hostCommand,
        agent,
        sessionCommands: structuredTransport.sessionCommands,
        existingSkills: promptDoc.promptSkillRefs(submission.draft?.document)
      })
      // A refusal after the pending hand-off restores the draft; the reply it carried comes back with it.
      const returnReply = () => {
        if (reply && replyTakenAt !== undefined) {
          replyTarget.restoreNativeChatReplyTarget(draftScopeKey, reply, replyTakenAt)
        }
      }
      const targetSelection = structuredTransport.harnessSwitch?.targetSelection
      if (interactionPrefix) {
        pendingModeScopeRef.current = draftScopeKey
      }
      return dispatchNativeChatStructuredComposerText(
        structuredTransport,
        compressed.text,
        attachments,
        compressed.skills,
        {
          ...intent,
          ...(interactionPrefix ? { interactionModeCommand: interactionPrefix.token } : {}),
          ...(targetSelection ? { targetSelection } : {}),
          ...(stagedInput && {
            prepareAttachments: (input, _, controls) =>
              stagedInput.prepare(input, structuredTransport, controls),
            onSettled: () => stagedInput.release()
          }),
          // Read if the message comes back: only a reply this send took, still undecided since, returns.
          ...(reply ? { replyCustody: () => replyTakenAt ?? null } : {})
        },
        consume
      )
        .then(({ accepted, error, refusedWhile, revealsTranscript }) => {
          if (!hostCommand || isCurrent()) {
            structuredTransport.onError(error, refusedWhile ? { refusedWhile } : undefined)
          }
          if (!accepted) {
            draftStore.finishNativeChatComposerSubmission(
              draftScopeKey,
              submission,
              recoversDraft()
            )
            returnReply()
            return false
          }
          compressed.commit()
          transferred = true
          completeNativeChatStructuredUserAction(
            agent,
            structuredTransport,
            revealsTranscript && (!hostCommand || isCurrent()) ? revealAdmitted : undefined
          )
          consume()
          return true
        })
        .catch((error) => {
          draftStore.finishNativeChatComposerSubmission(draftScopeKey, submission, recoversDraft())
          returnReply()
          if (hostCommand && !isCurrent()) {
            return false
          }
          const notice = nativeChatStructuredSendFailureNotice(agent, hostCommand, error)
          structuredTransport.onError(notice.text, { errorText: notice.errorText })
          return false
        })
        .finally(() => {
          if (interactionPrefix && pendingModeScopeRef.current === draftScopeKey) {
            pendingModeScopeRef.current = null
          }
          if (!transferred) {
            stagedInput?.release()
          }
          draftStore.finishNativeChatComposerSubmission(draftScopeKey, submission)
        })
    },
    [
      agent,
      classifySend,
      clearSkillOrigin,
      draftScopeKey,
      imageAttachments,
      isComposing,
      setCaret,
      setDraft,
      structuredTransport
    ]
  )
}
