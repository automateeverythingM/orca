import { toast } from 'sonner'
import {
  buildSessionLaunchPrompt,
  findExternalStatusForStage,
  formatTicketContextMarkdown,
  sessionRoleDisplayLabel
} from '../../../../shared/project-kanban/project-kanban-board-model'
import type {
  KanbanTicket,
  ProjectKanbanBoard,
  TicketSessionLink,
  TicketSessionRole
} from '../../../../shared/project-kanban/project-kanban-types'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store/index'
import { launchAgentInNewTabWithOutcome } from '@/lib/agent-session/launch/new-tab/launch-agent-in-new-tab'
import { persistProjectBoard } from './use-project-kanban-store'

/** Move a ticket to a new stage and optionally write the stage change back to Jira or Notion. */
export async function moveTicketToStage(
  board: ProjectKanbanBoard,
  ticketId: string,
  targetStageId: string
): Promise<ProjectKanbanBoard> {
  const ticket = board.tickets.find((t) => t.id === ticketId)
  if (!ticket || ticket.stageId === targetStageId) {
    return board
  }
  const maxOrder = board.tickets
    .filter((t) => t.stageId === targetStageId)
    .reduce((max, t) => Math.max(max, t.order), -1)

  let saved = await persistProjectBoard({
    ...board,
    tickets: board.tickets.map((t) =>
      t.id === ticketId
        ? { ...t, stageId: targetStageId, order: maxOrder + 1, updatedAt: Date.now() }
        : t
    )
  })

  if (ticket.source === 'jira' && ticket.externalKey && board.jiraSource?.syncStatusBack) {
    try {
      const siteId = board.jiraSource.siteId
      const transitions = await window.api.jira.listTransitions({
        key: ticket.externalKey,
        ...(siteId ? { siteId } : {})
      })
      const targetName = findExternalStatusForStage(
        targetStageId,
        board.stages,
        board.jiraSource.statusMap,
        transitions.map((t) => t.to.name)
      )
      const match = targetName
        ? transitions.find((t) => t.to.name.toLowerCase() === targetName.toLowerCase())
        : null
      if (match) {
        const res = await window.api.jira.updateIssue({
          key: ticket.externalKey,
          updates: { transitionId: match.id },
          ...(siteId ? { siteId } : {})
        })
        if (res.ok) {
          saved = await persistProjectBoard({
            ...saved,
            tickets: saved.tickets.map((t) =>
              t.id === ticketId ? { ...t, externalStatus: match.to.name } : t
            )
          })
          toast.success(
            translate(
              'projectKanban.toast.jiraTransitioned',
              'Transitioned {{key}} to {{status}}',
              { key: ticket.externalKey, status: match.to.name }
            )
          )
        }
      }
    } catch {
      // Local move already succeeded.
    }
  }

  if (
    ticket.source === 'notion' &&
    ticket.externalId &&
    board.notionSource?.syncStatusBack &&
    board.notionSource.statusProperty &&
    board.notionSource.statusPropertyType &&
    window.api.projectKanban
  ) {
    const targetName = findExternalStatusForStage(
      targetStageId,
      board.stages,
      board.notionSource.statusMap
    )
    if (targetName) {
      const res = await window.api.projectKanban.notionUpdateStatus({
        pageId: ticket.externalId,
        statusProperty: board.notionSource.statusProperty,
        statusPropertyType: board.notionSource.statusPropertyType,
        statusName: targetName
      })
      if (res.ok) {
        saved = await persistProjectBoard({
          ...saved,
          tickets: saved.tickets.map((t) =>
            t.id === ticketId ? { ...t, externalStatus: targetName } : t
          )
        })
        toast.success(
          translate(
            'projectKanban.toast.notionStatusUpdated',
            'Updated Notion status to {{status}}',
            { status: targetName }
          )
        )
      }
    }
  }

  return saved
}

export async function copyTicketContextToClipboard(
  ticket: KanbanTicket,
  board: ProjectKanbanBoard,
  projectName?: string
): Promise<void> {
  const state = useAppStore.getState()
  const worktree = ticket.worktreeId
    ? state.allWorktrees().find((w) => w.id === ticket.worktreeId)
    : undefined
  const stageLabel = board.stages.find((s) => s.id === ticket.stageId)?.label
  const markdown = formatTicketContextMarkdown(ticket, {
    projectName,
    stageLabel,
    worktreeName: worktree?.displayName,
    branchName: worktree?.branch
  })
  try {
    await navigator.clipboard.writeText(markdown)
    toast.success(translate('projectKanban.toast.copied', 'Copied ticket context to clipboard'))
  } catch {
    toast.error(
      translate('projectKanban.toast.copyFailed', 'Could not copy ticket context to clipboard.')
    )
  }
}

export async function launchTaggedSessionForTicket(args: {
  board: ProjectKanbanBoard
  ticket: KanbanTicket
  role: TicketSessionRole
  customRoleLabel?: string
  agent: TuiAgent
  worktreeId: string
  projectName?: string
  autoSubmit?: boolean
}): Promise<{ board: ProjectKanbanBoard; launched: boolean }> {
  const { board, ticket, role, customRoleLabel, agent, worktreeId, projectName, autoSubmit } = args
  const state = useAppStore.getState()
  const worktree = state.allWorktrees().find((w) => w.id === worktreeId)
  const stageLabel = board.stages.find((s) => s.id === ticket.stageId)?.label
  const prompt = buildSessionLaunchPrompt(ticket, role, {
    projectName,
    stageLabel,
    worktreeName: worktree?.displayName,
    branchName: worktree?.branch,
    sessionRole: role,
    customRoleLabel
  })

  const outcome = launchAgentInNewTabWithOutcome({
    requestId: `kanban-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    agent,
    worktreeId,
    prompt,
    promptDelivery: autoSubmit ? 'auto-submit' : 'draft',
    activate: true
  })

  if (!outcome || ('refused' in outcome && outcome.refused)) {
    return { board, launched: false }
  }

  const tabId = 'tabId' in outcome && typeof outcome.tabId === 'string' ? outcome.tabId : ''
  const roleLabel = sessionRoleDisplayLabel(role, customRoleLabel)
  const newSession: TicketSessionLink = {
    id: `sess-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    role,
    ...(role === 'custom' && customRoleLabel?.trim()
      ? { customRoleLabel: customRoleLabel.trim() }
      : {}),
    label: `${roleLabel} · ${ticket.externalKey ?? ticket.title.slice(0, 28)}`,
    worktreeId,
    tabId: tabId || `pending-${Date.now()}`,
    agentType: agent,
    addedAt: Date.now()
  }

  const inProgressStage =
    ticket.stageId === board.stages[0]?.id && board.stages.length > 1
      ? board.stages[1].id
      : ticket.stageId

  const saved = await persistProjectBoard({
    ...board,
    tickets: board.tickets.map((t) =>
      t.id === ticket.id
        ? {
            ...t,
            stageId: inProgressStage,
            worktreeId: t.worktreeId ?? worktreeId,
            sessions: [...t.sessions, newSession],
            updatedAt: Date.now()
          }
        : t
    )
  })
  toast.success(
    translate('projectKanban.toast.sessionStarted', 'Started {{role}} session ({{agent}})', {
      role: roleLabel,
      agent
    })
  )
  return { board: saved, launched: true }
}
