import { memo, useMemo } from 'react'
import {
  ArrowRight,
  Copy,
  ExternalLink,
  FileText,
  GitBranch,
  Layers,
  MoreHorizontal,
  Trash2
} from 'lucide-react'
import type {
  DashboardCard,
  DashboardRevealAgentArgs
} from '../../../../shared/agent-status/presentation/dashboard-snapshot'
import { dashboardCardDisplayState } from '../../../../shared/agent-status/presentation/dashboard-snapshot'
import { sessionRoleDisplayLabel } from '../../../../shared/project-kanban/project-kanban-board-model'
import type {
  KanbanStage,
  KanbanTicket,
  TicketSessionLink
} from '../../../../shared/project-kanban/project-kanban-types'
import { AgentQuestionIcon } from '@/components/agent/status/AgentQuestionIcon'
import { AgentStateDot } from '@/components/agent/status/AgentStateDot'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'
import { cn } from '@/lib/class-names'

type KanbanTicketCardProps = {
  ticket: KanbanTicket
  stages: readonly KanbanStage[]
  liveCardsByPaneKey: ReadonlyMap<string, DashboardCard>
  liveCardsByTabId: ReadonlyMap<string, DashboardCard>
  worktreeBranch?: string
  onSelect: (ticket: KanbanTicket) => void
  onCopyContext: (ticket: KanbanTicket) => void
  onMoveStage: (ticketId: string, stageId: string) => void
  onDelete: (ticketId: string) => void
  onRevealSession: (args: DashboardRevealAgentArgs) => void
  onDragStartTicket: (ticketId: string) => void
}

function resolveLiveCard(
  session: TicketSessionLink,
  byPaneKey: ReadonlyMap<string, DashboardCard>,
  byTabId: ReadonlyMap<string, DashboardCard>
): DashboardCard | undefined {
  if (session.paneKey) {
    const exact = byPaneKey.get(session.paneKey)
    if (exact) {
      return exact
    }
  }
  return byTabId.get(session.tabId)
}

function sourceBadgeLabel(ticket: KanbanTicket): string {
  if (ticket.externalKey) {
    return ticket.externalKey
  }
  if (ticket.source === 'jira') {
    return 'JIRA'
  }
  if (ticket.source === 'notion') {
    return 'NOTION'
  }
  return 'TASK'
}

export const KanbanTicketCard = memo(function KanbanTicketCard({
  ticket,
  stages,
  liveCardsByPaneKey,
  liveCardsByTabId,
  worktreeBranch,
  onSelect,
  onCopyContext,
  onMoveStage,
  onDelete,
  onRevealSession,
  onDragStartTicket
}: KanbanTicketCardProps): React.JSX.Element {
  const t = useTranslate()

  const sessionStates = useMemo(() => {
    let working = 0
    let attention = 0
    let done = 0
    const resolved: { session: TicketSessionLink; card: DashboardCard | undefined }[] = []
    for (const session of ticket.sessions) {
      const card = resolveLiveCard(session, liveCardsByPaneKey, liveCardsByTabId)
      if (card) {
        if (card.bucket === 'working') {
          working += 1
        } else if (card.bucket === 'attention') {
          attention += 1
        } else if (card.bucket === 'done') {
          done += 1
        }
      }
      resolved.push({ session, card })
    }
    return { resolved, working, attention, done }
  }, [ticket.sessions, liveCardsByPaneKey, liveCardsByTabId])

  const currentStageLabel = stages.find((s) => s.id === ticket.stageId)?.label
  const showExternalStatus =
    Boolean(ticket.externalStatus) &&
    ticket.externalStatus!.toLowerCase() !== (currentStageLabel ?? '').toLowerCase()

  return (
    <div
      draggable
      onDragStart={(event) => {
        event.dataTransfer.setData('text/plain', ticket.id)
        event.dataTransfer.effectAllowed = 'move'
        onDragStartTicket(ticket.id)
      }}
      onClick={() => onSelect(ticket)}
      role="button"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onSelect(ticket)
        }
      }}
      className={cn(
        'group relative flex cursor-pointer flex-col gap-2 rounded-lg border bg-card p-2.5 text-left transition-colors',
        'border-border/70 hover:border-foreground/25 hover:bg-accent/35 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
        sessionStates.attention > 0 && 'border-agent-question'
      )}
    >
      <div className="flex items-center gap-1.5">
        <span
          className={cn(
            'inline-flex items-center rounded-full border px-1.5 py-0.5 font-mono text-3xs leading-none font-medium',
            ticket.source === 'jira' && 'border-border bg-accent text-foreground',
            ticket.source === 'notion' && 'border-border bg-muted text-foreground/80',
            ticket.source === 'manual' && 'border-border/70 bg-muted/50 text-muted-foreground'
          )}
        >
          {sourceBadgeLabel(ticket)}
        </span>

        {ticket.issueType?.trim().toLowerCase() === 'epic' ? (
          <Badge variant="secondary">{t('projectKanban.epic.badge', 'Epic')}</Badge>
        ) : ticket.epicKey ? (
          <Badge variant="referenceLabel">↑ {ticket.epicKey}</Badge>
        ) : null}

        {ticket.priority ? (
          <span className="truncate text-3xs text-muted-foreground">{ticket.priority}</span>
        ) : null}

        {showExternalStatus ? (
          <Badge variant="referenceLabel">{ticket.externalStatus}</Badge>
        ) : null}

        <div
          className="ml-auto flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"
          onClick={(event) => event.stopPropagation()}
        >
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost-muted"
                size="icon-xs"
                aria-label={t('projectKanban.card.copyContext', 'Copy ticket context')}
                onClick={() => onCopyContext(ticket)}
              >
                <Copy className="size-3" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="top" sideOffset={4}>
              {t('projectKanban.card.copyContextTooltip', 'Copy context')}
            </TooltipContent>
          </Tooltip>

          {ticket.externalUrl ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost-muted"
                  size="icon-xs"
                  aria-label={t('projectKanban.card.openExternal', 'Open external ticket')}
                  onClick={(event) => {
                    if (ticket.externalUrl) {
                      void openAppHttpLink(ticket.externalUrl, {
                        worktreeId: ticket.worktreeId ?? null,
                        event: event.nativeEvent
                      })
                    }
                  }}
                >
                  <ExternalLink className="size-3" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="top" sideOffset={4}>
                {ticket.source === 'jira'
                  ? t('projectKanban.card.openInJira', 'Open in Jira')
                  : t('projectKanban.card.openInNotion', 'Open in Notion')}
              </TooltipContent>
            </Tooltip>
          ) : null}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost-muted"
                size="icon-xs"
                aria-label={t('projectKanban.card.actions', 'Ticket actions')}
              >
                <MoreHorizontal className="size-3.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuLabel>
                {t('projectKanban.card.moveToStage', 'Move to stage')}
              </DropdownMenuLabel>
              {stages
                .filter((stage) => stage.id !== ticket.stageId)
                .map((stage) => (
                  <DropdownMenuItem key={stage.id} onClick={() => onMoveStage(ticket.id, stage.id)}>
                    <ArrowRight className="size-3 text-muted-foreground" />
                    {stage.label}
                  </DropdownMenuItem>
                ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => onCopyContext(ticket)}>
                <Copy className="size-3 text-muted-foreground" />
                {t('projectKanban.card.copyContextTooltip', 'Copy context')}
              </DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onClick={() => onDelete(ticket.id)}>
                <Trash2 className="size-3" />
                {t('projectKanban.card.removeFromBoard', 'Remove from board')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <p className="line-clamp-2 text-[13px] leading-snug font-medium text-foreground">
        {ticket.title}
      </p>

      {ticket.labels.length > 0 ? (
        <div className="flex flex-wrap gap-1">
          {ticket.labels.slice(0, 3).map((label) => (
            <span
              key={label}
              className="rounded-full bg-muted px-1.5 py-0.5 text-3xs leading-none text-muted-foreground"
            >
              {label}
            </span>
          ))}
          {ticket.labels.length > 3 ? (
            <span className="text-3xs text-muted-foreground">+{ticket.labels.length - 3}</span>
          ) : null}
        </div>
      ) : null}

      {sessionStates.resolved.length > 0 ? (
        <div
          className="flex flex-wrap items-center gap-1 border-t border-border/50 pt-2"
          onClick={(event) => event.stopPropagation()}
        >
          {sessionStates.resolved.slice(0, 5).map(({ session, card }) => {
            const roleLabel = sessionRoleDisplayLabel(session.role, session.customRoleLabel)
            const displayState = card ? dashboardCardDisplayState(card) : null
            return (
              <Tooltip key={session.id}>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={() =>
                      onRevealSession({
                        repoId: card?.repoId ?? ticket.repoId,
                        worktreeId: card?.worktreeId ?? session.worktreeId,
                        tabId: card?.tabId ?? session.tabId,
                        leafId: card?.leafId ?? session.leafId ?? null,
                        executionHostId: card?.executionHostId
                      })
                    }
                    className={cn(
                      'inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-3xs leading-none transition-colors',
                      'border-border/70 bg-background/80 text-foreground/85 hover:border-foreground/30 hover:bg-accent'
                    )}
                  >
                    {card?.bucket === 'attention' ? (
                      <AgentQuestionIcon className="size-2.5 shrink-0" />
                    ) : displayState ? (
                      <AgentStateDot state={displayState} className="size-1.5 shrink-0" />
                    ) : (
                      <span className="size-1.5 shrink-0 rounded-full bg-muted-foreground/40" />
                    )}
                    <span className="max-w-[84px] truncate">{roleLabel}</span>
                  </button>
                </TooltipTrigger>
                <TooltipContent side="top" sideOffset={4}>
                  <div className="max-w-60 space-y-0.5">
                    <div className="font-medium">
                      {roleLabel} · {card?.conversationName || session.label}
                    </div>
                    {card?.lastAgentMessage ? (
                      <div className="line-clamp-2 text-2xs text-muted-foreground">
                        {card.lastAgentMessage}
                      </div>
                    ) : null}
                  </div>
                </TooltipContent>
              </Tooltip>
            )
          })}
          {sessionStates.resolved.length > 5 ? (
            <span className="text-3xs tabular-nums text-muted-foreground">
              +{sessionStates.resolved.length - 5}
            </span>
          ) : null}
        </div>
      ) : null}

      <div className="flex items-center gap-2 text-3xs text-muted-foreground">
        <span className="inline-flex items-center gap-1 tabular-nums">
          <Layers className="size-2.5" />
          {ticket.sessions.length === 0
            ? t('projectKanban.card.noSessions', 'No sessions')
            : t('projectKanban.card.sessionCount', '{{count}} sessions', {
                count: ticket.sessions.length,
                defaultValue_one: '{{count}} session'
              })}
        </span>
        {ticket.contextNotes.trim() ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="inline-flex items-center text-foreground/70">
                <FileText className="size-2.5" />
              </span>
            </TooltipTrigger>
            <TooltipContent side="top" sideOffset={4}>
              {t('projectKanban.card.hasLocalNotes', 'Has local context notes')}
            </TooltipContent>
          </Tooltip>
        ) : null}
        {sessionStates.working > 0 ? (
          <span className="text-foreground/80">
            {t('projectKanban.card.workingCount', '{{count}} working', {
              count: sessionStates.working
            })}
          </span>
        ) : null}
        {sessionStates.attention > 0 ? (
          <span className="font-medium text-agent-question-text">
            {t('projectKanban.card.needsYouCount', '{{count}} needs you', {
              count: sessionStates.attention
            })}
          </span>
        ) : null}
        {worktreeBranch ? (
          <span className="ml-auto inline-flex max-w-[110px] items-center gap-0.5 truncate font-mono">
            <GitBranch className="size-2.5 shrink-0" />
            <span className="truncate">{worktreeBranch}</span>
          </span>
        ) : ticket.assignee ? (
          <span className="ml-auto max-w-[96px] truncate">{ticket.assignee}</span>
        ) : null}
      </div>
    </div>
  )
})
