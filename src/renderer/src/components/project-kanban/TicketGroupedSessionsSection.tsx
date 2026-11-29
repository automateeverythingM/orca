import { useMemo, useState } from 'react'
import { ArrowUpRight, Layers, Link2, Plus, Unlink } from 'lucide-react'
import type {
  DashboardCard,
  DashboardRevealAgentArgs
} from '../../../../shared/agent-status/presentation/dashboard-snapshot'
import { dashboardCardDisplayState } from '../../../../shared/agent-status/presentation/dashboard-snapshot'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import {
  isTicketSessionRole,
  TICKET_SESSION_ROLES,
  TICKET_SESSION_ROLE_LABELS,
  type KanbanTicket,
  type TicketSessionLink,
  type TicketSessionRole
} from '../../../../shared/project-kanban/project-kanban-types'
import { sessionRoleDisplayLabel } from '../../../../shared/project-kanban/project-kanban-board-model'
import type { Worktree } from '../../../../shared/worktree/types'
import { AgentTypeIcon } from '@/components/agent/icons/agent-type-icon'
import { AgentQuestionIcon } from '@/components/agent/status/AgentQuestionIcon'
import { AgentStateDot } from '@/components/agent/status/AgentStateDot'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { useTranslate } from '@/i18n/use-translate'
import { TicketSessionLaunchBar } from './TicketSessionLaunchBar'

type TicketGroupedSessionsSectionProps = {
  ticket: KanbanTicket
  projectWorktrees: readonly Worktree[]
  projectAgentCards: readonly DashboardCard[]
  liveCardsByPaneKey: ReadonlyMap<string, DashboardCard>
  liveCardsByTabId: ReadonlyMap<string, DashboardCard>
  defaultAgent: TuiAgent
  launchWorktreeId: string
  onLaunchWorktreeChange: (worktreeId: string) => void
  onUpdateTicket: (updater: (current: KanbanTicket) => KanbanTicket) => void
  onRevealSession: (args: DashboardRevealAgentArgs) => void
  onCloseDialog: () => void
  onLaunchSession: (args: {
    role: TicketSessionRole
    customRoleLabel?: string
    agent: TuiAgent
    worktreeId: string
    autoSubmit: boolean
  }) => Promise<void>
}

export function TicketGroupedSessionsSection({
  ticket,
  projectWorktrees,
  projectAgentCards,
  liveCardsByPaneKey,
  liveCardsByTabId,
  defaultAgent,
  launchWorktreeId,
  onLaunchWorktreeChange,
  onUpdateTicket,
  onRevealSession,
  onCloseDialog,
  onLaunchSession
}: TicketGroupedSessionsSectionProps): React.JSX.Element {
  const t = useTranslate()
  const [linkPopoverOpen, setLinkPopoverOpen] = useState(false)
  const [linkRole, setLinkRole] = useState<TicketSessionRole>('coding')

  const linkedPaneKeys = useMemo(() => {
    const set = new Set<string>()
    for (const s of ticket.sessions) {
      if (s.paneKey) {
        set.add(s.paneKey)
      }
      set.add(s.tabId)
    }
    return set
  }, [ticket.sessions])

  const availableSessionsToLink = useMemo(
    () =>
      projectAgentCards.filter(
        (card) => !linkedPaneKeys.has(card.paneKey) && !linkedPaneKeys.has(card.tabId)
      ),
    [projectAgentCards, linkedPaneKeys]
  )

  const handleLinkExistingCard = (card: DashboardCard): void => {
    const newLink: TicketSessionLink = {
      id: `sess-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      role: linkRole,
      label: card.conversationName || card.task || card.worktreeName || 'Agent session',
      paneKey: card.paneKey,
      worktreeId: card.worktreeId,
      tabId: card.tabId,
      leafId: card.leafId,
      agentType: card.agentType,
      addedAt: Date.now()
    }
    onUpdateTicket((current) => ({
      ...current,
      worktreeId: current.worktreeId ?? card.worktreeId,
      sessions: [...current.sessions, newLink],
      updatedAt: Date.now()
    }))
    setLinkPopoverOpen(false)
  }

  return (
    <section className="space-y-3">
      <div className="flex items-center gap-2">
        <Layers className="size-3.5 text-muted-foreground" />
        <h3 className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
          {t('projectKanban.sessions.heading', 'Grouped Sessions ({{count}})', {
            count: ticket.sessions.length
          })}
        </h3>
        <Popover open={linkPopoverOpen} onOpenChange={setLinkPopoverOpen}>
          <PopoverTrigger asChild>
            <Button type="button" variant="outline" size="xs" className="ml-auto">
              <Link2 className="size-3" />
              {t('projectKanban.sessions.linkExisting', 'Link existing session')}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-80">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium">
                  {t('projectKanban.sessions.attachAs', 'Attach session as')}
                </span>
                <Select
                  value={linkRole}
                  onValueChange={(v) => {
                    if (isTicketSessionRole(v)) {
                      setLinkRole(v)
                    }
                  }}
                >
                  <SelectTrigger size="xs" className="w-32">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TICKET_SESSION_ROLES.filter((r) => r !== 'custom').map((role) => (
                      <SelectItem key={role} value={role}>
                        {TICKET_SESSION_ROLE_LABELS[role]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Separator />
              {availableSessionsToLink.length === 0 ? (
                <p className="py-2 text-xs text-muted-foreground">
                  {t(
                    'projectKanban.sessions.noneToLink',
                    'No unlinked live sessions in this project. Launch one below or start a chat tab first.'
                  )}
                </p>
              ) : (
                <div className="scrollbar-sleek max-h-56 space-y-1 overflow-y-auto">
                  {availableSessionsToLink.map((card) => (
                    <button
                      key={card.paneKey}
                      type="button"
                      onClick={() => handleLinkExistingCard(card)}
                      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors hover:bg-accent"
                    >
                      <AgentStateDot
                        state={dashboardCardDisplayState(card)}
                        className="size-2 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium">
                          {card.conversationName || card.task || card.worktreeName}
                        </div>
                        <div className="truncate text-3xs text-muted-foreground">
                          {card.worktreeName} · {card.agentType}
                        </div>
                      </div>
                      <Plus className="size-3.5 shrink-0 text-muted-foreground" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </PopoverContent>
        </Popover>
      </div>

      {ticket.sessions.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border/80 bg-muted/20 px-3.5 py-3 text-xs text-muted-foreground">
          {t(
            'projectKanban.sessions.empty',
            'Group related sessions for this task — Coding, Review, QA, Critique, or E2E Testing. Launch one below or link an existing session.'
          )}
        </div>
      ) : (
        <div className="space-y-1.5">
          {ticket.sessions.map((session) => {
            const liveCard =
              (session.paneKey ? liveCardsByPaneKey.get(session.paneKey) : undefined) ??
              liveCardsByTabId.get(session.tabId)
            const displayState = liveCard ? dashboardCardDisplayState(liveCard) : null
            return (
              <div
                key={session.id}
                className="flex items-center gap-2 rounded-lg border border-border/70 bg-card px-2.5 py-2"
              >
                {liveCard?.bucket === 'attention' ? (
                  <AgentQuestionIcon className="size-3.5 shrink-0" />
                ) : displayState ? (
                  <AgentStateDot state={displayState} className="size-2 shrink-0" />
                ) : (
                  <span className="size-2 shrink-0 rounded-full bg-muted-foreground/35" />
                )}

                {liveCard ? (
                  <AgentTypeIcon agentType={liveCard.agentType} className="size-3.5 shrink-0" />
                ) : null}

                <Select
                  value={session.role}
                  onValueChange={(nextRole) => {
                    if (!isTicketSessionRole(nextRole)) {
                      return
                    }
                    onUpdateTicket((current) => ({
                      ...current,
                      sessions: current.sessions.map((s) =>
                        s.id === session.id ? { ...s, role: nextRole } : s
                      ),
                      updatedAt: Date.now()
                    }))
                  }}
                >
                  <SelectTrigger size="xs" className="w-[112px] shrink-0">
                    <SelectValue>
                      {sessionRoleDisplayLabel(session.role, session.customRoleLabel)}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {TICKET_SESSION_ROLES.map((role) => (
                      <SelectItem key={role} value={role}>
                        {TICKET_SESSION_ROLE_LABELS[role]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-medium text-foreground">
                    {liveCard?.conversationName || session.label}
                  </div>
                  <div className="truncate text-3xs text-muted-foreground">
                    {liveCard?.lastAgentMessage ||
                      liveCard?.task ||
                      t('projectKanban.sessions.savedLabel', '{{agent}} · saved session', {
                        agent: session.agentType ?? 'agent'
                      })}
                  </div>
                </div>

                <Button
                  type="button"
                  variant="secondary"
                  size="xs"
                  onClick={() => {
                    onRevealSession({
                      repoId: liveCard?.repoId ?? ticket.repoId,
                      worktreeId: liveCard?.worktreeId ?? session.worktreeId,
                      tabId: liveCard?.tabId ?? session.tabId,
                      leafId: liveCard?.leafId ?? session.leafId ?? null,
                      executionHostId: liveCard?.executionHostId
                    })
                    onCloseDialog()
                  }}
                >
                  {t('projectKanban.sessions.open', 'Open')}
                  <ArrowUpRight className="size-3" />
                </Button>

                <Button
                  type="button"
                  variant="ghost-muted-destructive"
                  size="icon-xs"
                  aria-label={t('projectKanban.sessions.unlink', 'Unlink session')}
                  onClick={() =>
                    onUpdateTicket((current) => ({
                      ...current,
                      sessions: current.sessions.filter((s) => s.id !== session.id),
                      updatedAt: Date.now()
                    }))
                  }
                >
                  <Unlink className="size-3" />
                </Button>
              </div>
            )
          })}
        </div>
      )}

      <TicketSessionLaunchBar
        projectWorktrees={projectWorktrees}
        defaultAgent={defaultAgent}
        launchWorktreeId={launchWorktreeId}
        onLaunchWorktreeChange={onLaunchWorktreeChange}
        onLaunchSession={onLaunchSession}
      />
    </section>
  )
}
