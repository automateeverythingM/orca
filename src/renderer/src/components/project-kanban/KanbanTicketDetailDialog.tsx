import { useEffect, useState } from 'react'
import { Copy, ExternalLink, GitBranch, RefreshCw, Trash2 } from 'lucide-react'
import type {
  DashboardCard,
  DashboardRevealAgentArgs
} from '../../../../shared/agent-status/presentation/dashboard-snapshot'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import type {
  KanbanTicket,
  ProjectKanbanBoard,
  TicketSessionRole
} from '../../../../shared/project-kanban/project-kanban-types'
import type { Worktree } from '../../../../shared/worktree/types'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Textarea } from '@/components/ui/textarea'
import { useTranslate } from '@/i18n/use-translate'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'
import { cn } from '@/lib/class-names'
import { TicketGroupedSessionsSection } from './TicketGroupedSessionsSection'

type KanbanTicketDetailDialogProps = {
  ticket: KanbanTicket | null
  board: ProjectKanbanBoard
  projectName?: string
  projectWorktrees: readonly Worktree[]
  projectAgentCards: readonly DashboardCard[]
  liveCardsByPaneKey: ReadonlyMap<string, DashboardCard>
  liveCardsByTabId: ReadonlyMap<string, DashboardCard>
  defaultAgent: TuiAgent
  onClose: () => void
  onUpdateTicket: (updater: (current: KanbanTicket) => KanbanTicket) => void
  onMoveStage: (ticketId: string, stageId: string) => void
  onCopyContext: (ticket: KanbanTicket) => void
  onRefreshContext: (ticketId: string) => Promise<void>
  onDeleteTicket: (ticketId: string) => void
  onRevealSession: (args: DashboardRevealAgentArgs) => void
  onLaunchSession: (args: {
    ticket: KanbanTicket
    role: TicketSessionRole
    customRoleLabel?: string
    agent: TuiAgent
    worktreeId: string
    autoSubmit: boolean
  }) => Promise<void>
}

export function KanbanTicketDetailDialog({
  ticket,
  board,
  projectName,
  projectWorktrees,
  projectAgentCards,
  liveCardsByPaneKey,
  liveCardsByTabId,
  defaultAgent,
  onClose,
  onUpdateTicket,
  onMoveStage,
  onCopyContext,
  onRefreshContext,
  onDeleteTicket,
  onRevealSession,
  onLaunchSession
}: KanbanTicketDetailDialogProps): React.JSX.Element {
  const t = useTranslate()
  const [titleDraft, setTitleDraft] = useState('')
  const [descriptionDraft, setDescriptionDraft] = useState('')
  const [contextDraft, setContextDraft] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const [launchWorktreeId, setLaunchWorktreeId] = useState('')

  useEffect(() => {
    if (!ticket) {
      return
    }
    setTitleDraft(ticket.title)
    setDescriptionDraft(ticket.description)
    setContextDraft(ticket.contextNotes)
    setLaunchWorktreeId(ticket.worktreeId ?? projectWorktrees[0]?.id ?? '')
  }, [ticket, projectWorktrees])

  if (!ticket) {
    return <Dialog open={false} onOpenChange={() => undefined} />
  }

  const commitTitle = (): void => {
    const next = titleDraft.trim()
    if (next && next !== ticket.title) {
      onUpdateTicket((current) => ({ ...current, title: next, updatedAt: Date.now() }))
    }
  }

  const commitDescription = (): void => {
    if (descriptionDraft !== ticket.description) {
      onUpdateTicket((current) => ({
        ...current,
        description: descriptionDraft,
        updatedAt: Date.now()
      }))
    }
  }

  const commitContextNotes = (): void => {
    if (contextDraft !== ticket.contextNotes) {
      onUpdateTicket((current) => ({
        ...current,
        contextNotes: contextDraft,
        updatedAt: Date.now()
      }))
    }
  }

  const handleRefresh = (): void => {
    setRefreshing(true)
    void onRefreshContext(ticket.id).finally(() => setRefreshing(false))
  }

  return (
    <Dialog open={Boolean(ticket)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[88vh] flex-col overflow-hidden sm:max-w-[740px]">
        <DialogHeader>
          <div className="space-y-2 border-b border-border pb-3">
            <div className="flex flex-wrap items-center gap-2 pr-6">
              <Badge variant="outline">{ticket.externalKey ?? ticket.source.toUpperCase()}</Badge>
              {projectName ? (
                <span className="text-2xs text-muted-foreground">{projectName}</span>
              ) : null}
              {ticket.externalStatus ? (
                <Badge variant="secondary">
                  {t('projectKanban.detail.externalStatus', 'External: {{status}}', {
                    status: ticket.externalStatus
                  })}
                </Badge>
              ) : null}
              {ticket.priority ? <Badge variant="referenceLabel">{ticket.priority}</Badge> : null}
              <div className="ml-auto flex items-center gap-1">
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() =>
                    onCopyContext({
                      ...ticket,
                      title: titleDraft || ticket.title,
                      description: descriptionDraft,
                      contextNotes: contextDraft
                    })
                  }
                >
                  <Copy className="size-3" />
                  {t('projectKanban.detail.copyContext', 'Copy Context')}
                </Button>
                {ticket.source !== 'manual' ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    disabled={refreshing}
                    onClick={handleRefresh}
                  >
                    <RefreshCw className={cn('size-3', refreshing && 'animate-spin')} />
                    {t('projectKanban.detail.refresh', 'Refresh')}
                  </Button>
                ) : null}
                {ticket.externalUrl ? (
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
                    <ExternalLink className="size-3.5" />
                  </Button>
                ) : null}
              </div>
            </div>

            <DialogTitle className="sr-only">{ticket.title}</DialogTitle>
            <Input
              variant="identity"
              value={titleDraft}
              onChange={(event) => setTitleDraft(event.target.value)}
              onBlur={commitTitle}
            />

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <div className="flex items-center gap-1.5">
                <span className="text-2xs text-muted-foreground">
                  {t('projectKanban.detail.stage', 'Stage')}
                </span>
                <Select
                  value={ticket.stageId}
                  onValueChange={(nextStageId) => onMoveStage(ticket.id, nextStageId)}
                >
                  <SelectTrigger size="xs" className="w-[140px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {board.stages.map((stage) => (
                      <SelectItem key={stage.id} value={stage.id}>
                        {stage.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center gap-1.5">
                <GitBranch className="size-3.5 text-muted-foreground" />
                <span className="text-2xs text-muted-foreground">
                  {t('projectKanban.detail.workspace', 'Workspace')}
                </span>
                <Select
                  value={ticket.worktreeId ?? '__none__'}
                  onValueChange={(value) =>
                    onUpdateTicket((current) => ({
                      ...current,
                      worktreeId: value === '__none__' ? undefined : value,
                      updatedAt: Date.now()
                    }))
                  }
                >
                  <SelectTrigger size="xs" className="w-[200px]">
                    <SelectValue
                      placeholder={t('projectKanban.detail.selectWorktree', 'Select worktree')}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">
                      {t('projectKanban.detail.noWorktree', 'No linked worktree')}
                    </SelectItem>
                    {projectWorktrees.map((wt) => (
                      <SelectItem key={wt.id} value={wt.id}>
                        {wt.displayName || wt.branch}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <Button
                type="button"
                variant="ghost-muted-destructive"
                size="xs"
                className="ml-auto"
                onClick={() => {
                  onDeleteTicket(ticket.id)
                  onClose()
                }}
              >
                <Trash2 className="size-3" />
                {t('projectKanban.detail.remove', 'Remove')}
              </Button>
            </div>
          </div>
        </DialogHeader>

        <div className="scrollbar-sleek min-h-0 flex-1 space-y-5 overflow-y-auto pr-1">
          <TicketGroupedSessionsSection
            ticket={ticket}
            projectWorktrees={projectWorktrees}
            projectAgentCards={projectAgentCards}
            liveCardsByPaneKey={liveCardsByPaneKey}
            liveCardsByTabId={liveCardsByTabId}
            defaultAgent={defaultAgent}
            launchWorktreeId={launchWorktreeId}
            onLaunchWorktreeChange={setLaunchWorktreeId}
            onUpdateTicket={onUpdateTicket}
            onRevealSession={onRevealSession}
            onCloseDialog={onClose}
            onLaunchSession={(launchArgs) =>
              onLaunchSession({
                ...launchArgs,
                ticket: { ...ticket, description: descriptionDraft, contextNotes: contextDraft }
              })
            }
          />

          <Separator />

          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <Label variant="settings" htmlFor="kanban-local-context">
                {t(
                  'projectKanban.detail.localContextLabel',
                  'Local Context & Notes (copied & sent to new sessions)'
                )}
              </Label>
              <span className="text-3xs text-muted-foreground">
                {t('projectKanban.detail.autosaved', 'Auto-saved on blur')}
              </span>
            </div>
            <Textarea
              id="kanban-local-context"
              variant="code"
              rows={5}
              value={contextDraft}
              onChange={(event) => setContextDraft(event.target.value)}
              onBlur={commitContextNotes}
              placeholder={t(
                'projectKanban.detail.localContextPlaceholder',
                'Paste architecture decisions, acceptance criteria, test URLs, or local notes you want every Coding / Review / QA session to share...'
              )}
            />
          </section>

          <section className="space-y-2">
            <Label variant="settings" htmlFor="kanban-ticket-description">
              {ticket.source === 'manual'
                ? t('projectKanban.detail.descriptionManual', 'Ticket Description')
                : t('projectKanban.detail.descriptionSource', 'Ticket Description ({{source}})', {
                    source: ticket.source
                  })}
            </Label>
            <Textarea
              id="kanban-ticket-description"
              rows={6}
              value={descriptionDraft}
              onChange={(event) => setDescriptionDraft(event.target.value)}
              onBlur={commitDescription}
              placeholder={t(
                'projectKanban.detail.descriptionPlaceholder',
                'Ticket description (pulled from Jira/Notion or entered manually)...'
              )}
            />
          </section>
        </div>
      </DialogContent>
    </Dialog>
  )
}
