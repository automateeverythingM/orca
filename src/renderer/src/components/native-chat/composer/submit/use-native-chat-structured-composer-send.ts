import { useCallback } from 'react'
import { translate } from '@/i18n/i18n'
import { getAgentLabel } from '@/lib/agent-catalog/agent-catalog'
import { isTuiAgent } from '../../../../../../shared/agent-launch/catalog/tui-agent-config'
import { SkillRefLimitError } from '../../../../../../shared/agent-session/requests/structured-agent-session-send-mutation'
import * as composerCommands from '../../../../../../shared/agent-session/view/structured-agent-session-composer'
import type { AgentType } from '../../../../../../shared/agent-status/contracts/agent-status-types'
import { formatAgentTypeLabel } from '../../../../../../shared/agent-status/presentation/agent-type-label'
import { mayHoldAgentReferences } from '../../../../../../shared/orchestration/mailbox/orchestration-agent-reference'
import { MAX_SKILL_REFS } from '../../../../../../shared/rpc-contract/structured-agent-session/structured-agent-session-message-params'
import type { NativeChatComposerImageAttachment } from '../../attachments/chips/native-chat-image-attachment'
import { nativeChatAttachImagesAgainReason } from '../../attachments/chips/native-chat-image-reattach'
import { nativeChatComposerDraftLeftAfterSend } from '../../drafts/native-chat-composer-draft-comparison'
import * as draftMemory from '../../drafts/native-chat-composer-draft-memory'
import * as draftStore from '../../drafts/native-chat-composer-draft-store'
import * as draftStaging from '../../drafts/native-chat-draft-attachment-staging'
import { agentSessionWriteNoticeText } from '../../messages/notices/agent-session-write-notice-text'
import * as pastedText from '../../paste/native-chat-composer-pasted-text-references'
import type { StructuredAgentSessionAttachmentPreparation } from '../../session/structured/delivery/structured-agent-session-send-slot'
import { nativeChatNoticeFromError } from '../controls/native-chat-composer-notice'
import { prepareNativeChatCompressedSend } from '../controls/native-chat-compression-state'
import * as promptDoc from '../editor/native-chat-prompt-document'
import { serializeNativeChatAgentReferences } from '../pickers/native-chat-agent-reference-send'
import type { NativeChatPickerState } from '../pickers/use-native-chat-picker-state'
import { withNativeChatReplyContext } from '../reply/native-chat-reply-quote'
import * as replyTarget from '../reply/native-chat-reply-target'
import type { NativeChatComposerSendIntent } from './native-chat-composer-send-intent'
import { dispatchNativeChatStructuredComposerText } from './native-chat-structured-composer-dispatch'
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
      const classification = classifySend(text)
      const hostCommand =
        !pickedModeSkill &&
        composerCommands.isStructuredAgentSessionHostCommand(
          text,
          structuredTransport.threadGoal !== undefined,
          agent,
          structuredTransport.optionSnapshot,
          structuredTransport.mcpPanel !== undefined
        )
      // Blocked hosts cannot take turns/conversation commands; option commands only configure later turns.
      if (
        structuredTransport.sendBlockedReason !== undefined &&
        (!hostCommand ||
          composerCommands.structuredAgentSessionCommandChangesConversation(text, agent))
      ) {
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
      // A reply is part of the message, quoted once here. Only a listed command (the chat's own or
      // the agent's, such as /review) and a picked mode skill go without it, keeping it for the next
      // message: words that merely start like one, such as a path or $HOME, are a message.
      const reply =
        !hostCommand && !pickedModeSkill && classification !== 'command'
          ? replyTarget.readNativeChatReplyTarget(draftScopeKey)
          : null
      if (reply) {
        text = withNativeChatReplyContext(text, reply, formatAgentTypeLabel(agent))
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
        draftStaging.hasNativeChatStagedFiles(draftScopeKey)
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
        if (completeAddition) {
          draftStore.updateNativeChatComposerDraft(
            draftScopeKey,
            { ...left, document: left.document },
            'immediate'
          )
        }
        if (hostCommand && !isCurrent()) {
          if (!completeAddition) {
            draftStore.updateNativeChatComposerDraft(
              draftScopeKey,
              { text: left.text, document: undefined, images: left.images },
              'immediate'
            )
          }
          return
        }
        draftStore.updateNativeChatComposerDraft(
          draftScopeKey,
          { images: left.images },
          'immediate'
        )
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
      const prepareAttachments: StructuredAgentSessionAttachmentPreparation | undefined =
        stagedInput ? (input) => stagedInput.prepare(input, structuredTransport) : undefined
      return dispatchNativeChatStructuredComposerText(
        structuredTransport,
        compressed.text,
        attachments,
        compressed.skills,
        {
          ...intent,
          ...(targetSelection ? { targetSelection } : {}),
          ...(prepareAttachments
            ? { prepareAttachments, onSettled: () => stagedInput?.release() }
            : {}),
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
          const notice = nativeChatNoticeFromError(
            error,
            error instanceof SkillRefLimitError
              ? translate(
                  'components.native-chat.composer.tooManySkills',
                  'Your message was not sent to {{agent}}. Keep at most {{limit}} selected skill files and try again.',
                  {
                    agent: isTuiAgent(agent) ? getAgentLabel(agent) : formatAgentTypeLabel(agent),
                    limit: MAX_SKILL_REFS
                  }
                )
              : agentSessionWriteNoticeText([hostCommand ? 'notDoneCommand' : 'notDoneSend'])
          )
          structuredTransport.onError(notice.text, { errorText: notice.errorText })
          return false
        })
        .finally(() => {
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
