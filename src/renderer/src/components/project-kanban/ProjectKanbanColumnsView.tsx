import { useState } from 'react'
import { Download, FolderKanban, Plus } from 'lucide-react'
import type {
  DashboardCard,
  DashboardRevealAgentArgs
} from '../../../../shared/agent-status/presentation/dashboard-snapshot'
import type {
  KanbanTicket,
  ProjectKanbanBoard
} from '../../../../shared/project-kanban/project-kanban-types'
import { AgentStateDot } from '@/components/agent/status/AgentStateDot'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { KanbanTicketCard } from './KanbanTicketCard'

type ProjectKanbanColumnsViewProps = {
  board: ProjectKanbanBoard
  projectName: string
  ticketsByStage: ReadonlyMap<string, KanbanTicket[]>
  hasSearchQuery: boolean
  hasConnectedSources: boolean
  liveCardsByPaneKey: ReadonlyMap<string, DashboardCard>
  liveCardsByTabId: ReadonlyMap<string, DashboardCard>
  worktreeBranchById: ReadonlyMap<string, string>
  onOpenSources: (tab: 'jira' | 'notion') => void
  onOpenImport: () => void
  onOpenCreate: (stageId: string) => void
  onSelectTicket: (ticket: KanbanTicket) => void
  onCopyContext: (ticket: KanbanTicket) => void
  onMoveStage: (ticketId: string, stageId: string) => void
  onDeleteTicket: (ticketId: string) => void
  onRevealSession: (args: DashboardRevealAgentArgs) => void
}

export function ProjectKanbanColumnsView({
  board,
  projectName,
  ticketsByStage,
  hasSearchQuery,
  hasConnectedSources,
  liveCardsByPaneKey,
  liveCardsByTabId,
  worktreeBranchById,
  onOpenSources,
  onOpenImport,
  onOpenCreate,
  onSelectTicket,
  onCopyContext,
  onMoveStage,
  onDeleteTicket,
  onRevealSession
}: ProjectKanbanColumnsViewProps): React.JSX.Element {
  const t = useTranslate()
  const [draggedTicketId, setDraggedTicketId] = useState<string | null>(null)
  const [dragOverStageId, setDragOverStageId] = useState<string | null>(null)

  if (board.tickets.length === 0 && !hasSearchQuery) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
        <div className="flex size-10 items-center justify-center rounded-xl border border-border bg-muted/40">
          <FolderKanban className="size-5 text-muted-foreground" />
        </div>
        <div className="space-y-1">
          <h2 className="text-sm font-semibold">
            {t('projectKanban.empty.setupTitle', 'Set up Kanban for {{project}}', {
              project: projectName
            })}
          </h2>
          <p className="max-w-md text-xs text-muted-foreground">
            {t(
              'projectKanban.empty.setupBody',
              'Configure Jira or Notion filters for this project, pick tickets to import, or create a task directly — then group Coding, Review, QA, Critique, and E2E sessions inside each ticket.'
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          {hasConnectedSources ? (
            <Button type="button" variant="secondary" size="sm" onClick={onOpenImport}>
              <Download className="size-3.5" />
              {t('projectKanban.empty.browseImport', 'Browse & Import Tickets')}
            </Button>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onOpenSources('jira')}
              >
                {t('projectKanban.empty.connectJira', 'Connect Jira')}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onOpenSources('notion')}
              >
                {t('projectKanban.empty.connectNotion', 'Connect Notion')}
              </Button>
            </>
          )}
          <Button
            type="button"
            size="sm"
            onClick={() => onOpenCreate(board.stages[0]?.id ?? 'todo')}
          >
            <Plus className="size-3.5" />
            {t('projectKanban.empty.createFirst', 'Create First Ticket')}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="scrollbar-sleek flex min-h-0 flex-1 gap-3 overflow-x-auto overflow-y-hidden p-3">
      {board.stages.map((stage) => {
        const stageTickets = ticketsByStage.get(stage.id) ?? []
        const isDropTarget = dragOverStageId === stage.id
        let activeSessionsInStage = 0
        for (const ticket of stageTickets) {
          for (const session of ticket.sessions) {
            const card =
              (session.paneKey ? liveCardsByPaneKey.get(session.paneKey) : undefined) ??
              liveCardsByTabId.get(session.tabId)
            if (card?.bucket === 'working' || card?.bucket === 'attention') {
              activeSessionsInStage += 1
            }
          }
        }

        return (
          <section
            key={stage.id}
            aria-label={stage.label}
            onDragOver={(event) => {
              event.preventDefault()
              event.dataTransfer.dropEffect = 'move'
              if (dragOverStageId !== stage.id) {
                setDragOverStageId(stage.id)
              }
            }}
            onDragLeave={(event) => {
              const related = event.relatedTarget instanceof Node ? event.relatedTarget : null
              if (!event.currentTarget.contains(related)) {
                setDragOverStageId((curr) => (curr === stage.id ? null : curr))
              }
            }}
            onDrop={(event) => {
              event.preventDefault()
              const ticketId = event.dataTransfer.getData('text/plain') || draggedTicketId
              setDragOverStageId(null)
              setDraggedTicketId(null)
              if (ticketId) {
                onMoveStage(ticketId, stage.id)
              }
            }}
            className={cn(
              'flex min-w-[276px] flex-1 flex-col rounded-xl border bg-muted/30 transition-colors',
              isDropTarget ? 'border-foreground/40 bg-accent/40' : 'border-border/60'
            )}
          >
            <header className="flex items-center gap-2 border-b border-border/40 px-3 py-2">
              <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                {stage.label}
              </span>
              {activeSessionsInStage > 0 ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-background px-1.5 py-px text-3xs tabular-nums text-foreground/80">
                  <AgentStateDot state="working" className="size-1.5" />
                  {activeSessionsInStage}
                </span>
              ) : null}
              <span className="ml-auto rounded-full bg-background px-1.5 text-2xs tabular-nums text-muted-foreground">
                {stageTickets.length}
              </span>
              <Button
                type="button"
                variant="ghost-muted"
                size="icon-xs"
                aria-label={t('projectKanban.column.addToStage', 'Add ticket to {{stage}}', {
                  stage: stage.label
                })}
                onClick={() => onOpenCreate(stage.id)}
              >
                <Plus className="size-3" />
              </Button>
            </header>

            <div className="scrollbar-sleek min-h-0 flex-1 space-y-2 overflow-y-auto p-2">
              {stageTickets.length === 0 ? (
                <p className="px-1.5 py-2 text-2xs text-muted-foreground">
                  {t('dashboardPopout.bucket.empty', 'None')}
                </p>
              ) : (
                stageTickets.map((ticket) => (
                  <KanbanTicketCard
                    key={ticket.id}
                    ticket={ticket}
                    stages={board.stages}
                    liveCardsByPaneKey={liveCardsByPaneKey}
                    liveCardsByTabId={liveCardsByTabId}
                    worktreeBranch={
                      ticket.worktreeId ? worktreeBranchById.get(ticket.worktreeId) : undefined
                    }
                    onSelect={onSelectTicket}
                    onCopyContext={onCopyContext}
                    onMoveStage={onMoveStage}
                    onDelete={onDeleteTicket}
                    onRevealSession={onRevealSession}
                    onDragStartTicket={setDraggedTicketId}
                  />
                ))
              )}
            </div>
          </section>
        )
      })}
    </div>
  )
}
