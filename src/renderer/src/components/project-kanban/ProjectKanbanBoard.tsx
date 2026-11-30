import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FolderKanban } from 'lucide-react'
import { toast } from 'sonner'
import type {
  DashboardRevealAgentArgs,
  DashboardSnapshot
} from '../../../../shared/agent-status/presentation/dashboard-snapshot'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import { TUI_AGENT_CONFIG } from '../../../../shared/agent-launch/catalog/tui-agent-config'
import { externalTicketKey } from '../../../../shared/project-kanban/project-kanban-pull-filters'
import type {
  KanbanTicket,
  TicketSessionRole
} from '../../../../shared/project-kanban/project-kanban-types'
import { useAppStore } from '@/store/index'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { CreateTicketDialog } from './CreateTicketDialog'
import { ImportTicketsDialog } from './ImportTicketsDialog'
import { KanbanTicketDetailDialog } from './KanbanTicketDetailDialog'
import { ProjectKanbanColumnsView } from './ProjectKanbanColumnsView'
import { ProjectKanbanHeader } from './ProjectKanbanHeader'
import { ProjectKanbanProjectStrip } from './ProjectKanbanProjectStrip'
import { ProjectKanbanSourcesDialog } from './ProjectKanbanSourcesDialog'
import { ProjectKanbanToolbar } from './ProjectKanbanToolbar'
import { refreshSingleTicketContext } from './project-kanban-sync-actions'
import {
  copyTicketContextToClipboard,
  launchTaggedSessionForTicket,
  moveTicketToStage
} from './project-kanban-ticket-actions'
import { useProjectKanbanBoardController } from './use-project-kanban-board-controller'

type ProjectKanbanBoardViewProps = {
  snapshot: DashboardSnapshot
  headerLeading?: React.ReactNode
  headerActions?: React.ReactNode
  onClose?: () => void
  onRevealAgent: (args: DashboardRevealAgentArgs) => void
}

export function ProjectKanbanBoardView({
  snapshot,
  headerLeading,
  headerActions,
  onClose,
  onRevealAgent
}: ProjectKanbanBoardViewProps): React.JSX.Element {
  const t = useTranslate()
  const defaultAgentSetting = useAppStore((s) => s.settings?.defaultTuiAgent)
  const defaultAgent: TuiAgent =
    defaultAgentSetting &&
    defaultAgentSetting !== 'blank' &&
    defaultAgentSetting in TUI_AGENT_CONFIG
      ? defaultAgentSetting
      : 'claude'

  const [createDialogOpen, setCreateDialogOpen] = useState(false)
  const [createDefaultStageId, setCreateDefaultStageId] = useState('todo')
  const [importDialogOpen, setImportDialogOpen] = useState(false)
  const [sourcesDialogOpen, setSourcesDialogOpen] = useState(false)
  const [sourcesInitialTab, setSourcesInitialTab] = useState<'jira' | 'notion' | 'stages'>('jira')
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null)

  const openSourcesTab = useCallback((tab: 'jira' | 'notion' | 'stages' = 'jira') => {
    setSourcesInitialTab(tab)
    setSourcesDialogOpen(true)
  }, [])

  const {
    projectScopes,
    activeWorkspaceScopeId,
    selectedScope,
    setSelectedScopeId,
    boards,
    board,
    saveBoard,
    query,
    setQuery,
    sourceFilter,
    setSourceFilter,
    epicOptions,
    epicFilter,
    setEpicFilter,
    syncing,
    handleSyncAll,
    liveCardsByPaneKey,
    liveCardsByTabId,
    projectWorktrees,
    worktreeBranchById,
    projectAgentCards,
    ticketsByStage
  } = useProjectKanbanBoardController(snapshot, openSourcesTab)

  const searchInputRef = useRef<HTMLInputElement>(null)
  const isMac = navigator.userAgent.includes('Mac')

  useEffect(() => {
    const handleSearchShortcut = (event: KeyboardEvent): void => {
      const usesPlatformModifier = isMac ? event.metaKey : event.ctrlKey
      if (!usesPlatformModifier || event.key.toLowerCase() !== 'k') {
        return
      }
      if (
        event.target instanceof Element &&
        event.target.closest('input, textarea, [contenteditable="true"], .xterm')
      ) {
        return
      }
      event.preventDefault()
      searchInputRef.current?.focus()
    }
    document.addEventListener('keydown', handleSearchShortcut)
    return () => document.removeEventListener('keydown', handleSearchShortcut)
  }, [isMac])

  const selectedTicket = useMemo(
    () =>
      board && selectedTicketId
        ? (board.tickets.find((item) => item.id === selectedTicketId) ?? null)
        : null,
    [board, selectedTicketId]
  )

  const handleMoveStage = useCallback(
    (ticketId: string, stageId: string) => {
      if (board) {
        void moveTicketToStage(board, ticketId, stageId)
      }
    },
    [board]
  )

  const handleDeleteTicket = useCallback(
    (ticketId: string) => {
      if (!board) {
        return
      }
      const target = board.tickets.find((item) => item.id === ticketId)
      const dismissed = new Set(board.dismissedExternalIds ?? [])
      if (target?.externalId && (target.source === 'jira' || target.source === 'notion')) {
        dismissed.add(externalTicketKey(target.source, target.externalId))
      }
      void saveBoard({
        ...board,
        tickets: board.tickets.filter((item) => item.id !== ticketId),
        ...(dismissed.size > 0 ? { dismissedExternalIds: [...dismissed] } : {})
      })
      toast.success(t('projectKanban.toast.removed', 'Removed ticket from board'))
    },
    [board, saveBoard, t]
  )

  const handleCreateTicket = useCallback(
    (ticket: KanbanTicket) => {
      if (!board) {
        return
      }
      const minOrder = board.tickets
        .filter((item) => item.stageId === ticket.stageId)
        .reduce((min, item) => Math.min(min, item.order), 1)
      void saveBoard({
        ...board,
        tickets: [{ ...ticket, order: minOrder - 1 }, ...board.tickets]
      })
    },
    [board, saveBoard]
  )

  const handleUpdateTicket = useCallback(
    (updater: (current: KanbanTicket) => KanbanTicket) => {
      if (!board || !selectedTicketId) {
        return
      }
      void saveBoard({
        ...board,
        tickets: board.tickets.map((item) => (item.id === selectedTicketId ? updater(item) : item))
      })
    },
    [board, selectedTicketId, saveBoard]
  )

  const handleCopyContext = useCallback(
    (ticket: KanbanTicket) => {
      if (board) {
        void copyTicketContextToClipboard(ticket, board, selectedScope?.displayName)
      }
    },
    [board, selectedScope?.displayName]
  )

  const handleRefreshTicket = useCallback(
    async (ticketId: string) => {
      if (board) {
        await refreshSingleTicketContext(board, ticketId)
      }
    },
    [board]
  )

  const handleLaunchSession = useCallback(
    async (args: {
      ticket: KanbanTicket
      role: TicketSessionRole
      customRoleLabel?: string
      agent: TuiAgent
      worktreeId: string
      autoSubmit: boolean
    }) => {
      if (!board) {
        return
      }
      const res = await launchTaggedSessionForTicket({
        board,
        ...args,
        projectName: selectedScope?.displayName
      })
      if (res.launched) {
        setSelectedTicketId(null)
        onClose?.()
      }
    },
    [board, selectedScope?.displayName, onClose]
  )

  const hasConnectedSources =
    board?.jiraSource?.enabled === true ||
    (board?.notionSource?.enabled === true && Boolean(board.notionSource.databaseId))

  return (
    <TooltipProvider>
      <div className="relative flex h-full w-full flex-col bg-transparent text-foreground">
        <ProjectKanbanHeader
          headerLeading={headerLeading}
          headerActions={headerActions}
          selectedScope={selectedScope}
          board={board}
          syncing={syncing}
          hasConnectedSources={hasConnectedSources}
          onImport={() => setImportDialogOpen(true)}
          onSync={() => void handleSyncAll()}
          onOpenSources={() => openSourcesTab('jira')}
          onOpenCreate={() => {
            setCreateDefaultStageId(board?.stages[0]?.id ?? 'todo')
            setCreateDialogOpen(true)
          }}
          onClose={onClose}
        />

        <ProjectKanbanProjectStrip
          scopes={projectScopes}
          selectedScopeId={selectedScope?.id ?? null}
          activeWorkspaceScopeId={activeWorkspaceScopeId}
          boards={boards}
          agentCards={snapshot.cards}
          onSelectScope={setSelectedScopeId}
        />

        {board ? (
          <ProjectKanbanToolbar
            board={board}
            query={query}
            onQueryChange={setQuery}
            sourceFilter={sourceFilter}
            onSourceFilterChange={setSourceFilter}
            epicOptions={epicOptions}
            epicFilter={epicFilter}
            onEpicFilterChange={setEpicFilter}
            searchInputRef={searchInputRef}
            isMac={isMac}
          />
        ) : null}

        {!selectedScope || !board ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
            <FolderKanban className="size-8 text-muted-foreground/50" />
            <p className="text-sm font-medium">
              {t('projectKanban.empty.noRepoTitle', 'Add a project to start a Kanban board')}
            </p>
            <p className="max-w-sm text-xs text-muted-foreground">
              {t(
                'projectKanban.empty.noRepoBody',
                'Each repository or folder workspace gets its own board with Jira/Notion sync and grouped agent sessions per ticket.'
              )}
            </p>
          </div>
        ) : (
          <ProjectKanbanColumnsView
            board={board}
            projectName={selectedScope.displayName}
            ticketsByStage={ticketsByStage}
            hasSearchQuery={query.trim().length > 0}
            hasConnectedSources={hasConnectedSources}
            liveCardsByPaneKey={liveCardsByPaneKey}
            liveCardsByTabId={liveCardsByTabId}
            worktreeBranchById={worktreeBranchById}
            onOpenSources={(tab) => openSourcesTab(tab)}
            onOpenImport={() => setImportDialogOpen(true)}
            onOpenCreate={(stageId) => {
              setCreateDefaultStageId(stageId)
              setCreateDialogOpen(true)
            }}
            onSelectTicket={(chosen) => setSelectedTicketId(chosen.id)}
            onCopyContext={handleCopyContext}
            onMoveStage={handleMoveStage}
            onDeleteTicket={handleDeleteTicket}
            onRevealSession={onRevealAgent}
          />
        )}

        {selectedScope && board ? (
          <>
            <CreateTicketDialog
              open={createDialogOpen}
              onOpenChange={setCreateDialogOpen}
              repoId={selectedScope.id}
              stages={board.stages}
              defaultStageId={createDefaultStageId}
              onCreate={handleCreateTicket}
            />
            <ImportTicketsDialog
              open={importDialogOpen}
              onOpenChange={setImportDialogOpen}
              board={board}
              projectName={selectedScope.displayName}
              onOpenSources={(tab) => openSourcesTab(tab)}
            />
            <ProjectKanbanSourcesDialog
              open={sourcesDialogOpen}
              onOpenChange={setSourcesDialogOpen}
              board={board}
              projectName={selectedScope.displayName}
              defaultJiraProjectKey={selectedScope.defaultJiraProjectKey}
              initialTab={sourcesInitialTab}
              onSaveBoard={saveBoard}
              onSyncAfterSave={handleSyncAll}
            />
            <KanbanTicketDetailDialog
              ticket={selectedTicket}
              board={board}
              projectName={selectedScope.displayName}
              projectWorktrees={projectWorktrees}
              projectAgentCards={projectAgentCards}
              liveCardsByPaneKey={liveCardsByPaneKey}
              liveCardsByTabId={liveCardsByTabId}
              defaultAgent={defaultAgent}
              onClose={() => setSelectedTicketId(null)}
              onUpdateTicket={handleUpdateTicket}
              onMoveStage={handleMoveStage}
              onCopyContext={handleCopyContext}
              onRefreshContext={handleRefreshTicket}
              onDeleteTicket={handleDeleteTicket}
              onRevealSession={onRevealAgent}
              onLaunchSession={handleLaunchSession}
            />
          </>
        ) : null}
      </div>
    </TooltipProvider>
  )
}
