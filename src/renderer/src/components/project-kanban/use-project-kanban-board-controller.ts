import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import type {
  DashboardCard,
  DashboardSnapshot
} from '../../../../shared/agent-status/presentation/dashboard-snapshot'
import type {
  KanbanTicket,
  ProjectKanbanBoard
} from '../../../../shared/project-kanban/project-kanban-types'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store/index'
import { syncJiraTicketsIntoBoard, syncNotionTicketsIntoBoard } from './project-kanban-sync-actions'
import type { KanbanSourceFilter } from './ProjectKanbanToolbar'
import { useProjectKanbanBoards } from './use-project-kanban-store'

const SELECTED_PROJECT_STORAGE_KEY = 'orca.projectKanban.selectedRepoId'

export function useProjectKanbanBoardController(
  snapshot: DashboardSnapshot,
  onOpenSourcesFallback: () => void
) {
  const t = useTranslate()
  const repos = useAppStore((s) => s.repos)
  const activeWorktreeId = useAppStore((s) => s.activeWorktreeId)
  const allWorktrees = useAppStore((s) => s.allWorktrees)
  const visibleRepos = useMemo(() => repos.filter((r) => !r.hiddenAt), [repos])
  const worktrees = useMemo(() => allWorktrees(), [allWorktrees])

  const activeWorktreeRepoId = useMemo(
    () =>
      activeWorktreeId ? (worktrees.find((w) => w.id === activeWorktreeId)?.repoId ?? null) : null,
    [activeWorktreeId, worktrees]
  )

  const [selectedRepoId, setSelectedRepoId] = useState<string>(() => {
    if (activeWorktreeRepoId) {
      return activeWorktreeRepoId
    }
    try {
      const saved = window.localStorage.getItem(SELECTED_PROJECT_STORAGE_KEY)
      if (saved) {
        return saved
      }
    } catch {
      // Ignore storage errors.
    }
    return visibleRepos[0]?.id ?? ''
  })

  useEffect(() => {
    if (visibleRepos.length > 0 && !visibleRepos.some((r) => r.id === selectedRepoId)) {
      setSelectedRepoId(activeWorktreeRepoId ?? visibleRepos[0].id)
    }
  }, [visibleRepos, selectedRepoId, activeWorktreeRepoId])

  useEffect(() => {
    if (!selectedRepoId) {
      return
    }
    try {
      window.localStorage.setItem(SELECTED_PROJECT_STORAGE_KEY, selectedRepoId)
    } catch {
      // Ignore storage errors.
    }
  }, [selectedRepoId])

  const selectedRepo = useMemo(
    () => visibleRepos.find((r) => r.id === selectedRepoId) ?? visibleRepos[0] ?? null,
    [visibleRepos, selectedRepoId]
  )

  const { boards, getBoard, saveBoard } = useProjectKanbanBoards()
  const board = useMemo(
    () => (selectedRepo ? getBoard(selectedRepo.id) : null),
    [selectedRepo, getBoard]
  )

  const [query, setQuery] = useState('')
  const [sourceFilter, setSourceFilter] = useState<KanbanSourceFilter>('all')
  const [syncing, setSyncing] = useState(false)

  const liveCardsByPaneKey = useMemo(
    () => new Map(snapshot.cards.map((card) => [card.paneKey, card])),
    [snapshot.cards]
  )

  const liveCardsByTabId = useMemo(() => {
    const map = new Map<string, DashboardCard>()
    for (const card of snapshot.cards) {
      if (!map.has(card.tabId)) {
        map.set(card.tabId, card)
      }
    }
    return map
  }, [snapshot.cards])

  const projectWorktrees = useMemo(
    () => (selectedRepo ? worktrees.filter((w) => w.repoId === selectedRepo.id) : []),
    [worktrees, selectedRepo]
  )

  const worktreeBranchById = useMemo(
    () => new Map(projectWorktrees.map((wt) => [wt.id, wt.branch || wt.displayName])),
    [projectWorktrees]
  )

  const projectAgentCards = useMemo(
    () => (selectedRepo ? snapshot.cards.filter((card) => card.repoId === selectedRepo.id) : []),
    [snapshot.cards, selectedRepo]
  )

  const ticketsByStage = useMemo(() => {
    const map = new Map<string, KanbanTicket[]>()
    if (!board) {
      return map
    }
    for (const stage of board.stages) {
      map.set(stage.id, [])
    }
    const q = query.trim().toLowerCase()
    const fallbackStage = board.stages[0]?.id
    for (const ticket of board.tickets) {
      if (sourceFilter === 'active_sessions') {
        const hasLive = ticket.sessions.some((s) => {
          const card =
            (s.paneKey ? liveCardsByPaneKey.get(s.paneKey) : undefined) ??
            liveCardsByTabId.get(s.tabId)
          return card?.bucket === 'working' || card?.bucket === 'attention'
        })
        if (!hasLive) {
          continue
        }
      } else if (sourceFilter !== 'all' && ticket.source !== sourceFilter) {
        continue
      }
      if (
        q &&
        !(
          ticket.title.toLowerCase().includes(q) ||
          (ticket.externalKey?.toLowerCase().includes(q) ?? false) ||
          ticket.description.toLowerCase().includes(q) ||
          ticket.contextNotes.toLowerCase().includes(q) ||
          ticket.labels.some((l) => l.toLowerCase().includes(q)) ||
          ticket.sessions.some((s) => s.label.toLowerCase().includes(q))
        )
      ) {
        continue
      }
      const bucket = map.get(ticket.stageId) ?? (fallbackStage ? map.get(fallbackStage) : undefined)
      bucket?.push(ticket)
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.order - b.order || b.updatedAt - a.updatedAt)
    }
    return map
  }, [board, query, sourceFilter, liveCardsByPaneKey, liveCardsByTabId])

  const handleSyncAll = useCallback(
    async (targetBoard?: ProjectKanbanBoard) => {
      const activeBoard = targetBoard ?? board
      if (!activeBoard) {
        return
      }
      const hasJira = activeBoard.jiraSource?.enabled === true
      const hasNotion =
        activeBoard.notionSource?.enabled === true && Boolean(activeBoard.notionSource.databaseId)
      if (!hasJira && !hasNotion) {
        onOpenSourcesFallback()
        return
      }
      setSyncing(true)
      const runSync = async (): Promise<void> => {
        let current = activeBoard
        let totalAdded = 0
        let totalUpdated = 0
        const errors: string[] = []
        if (hasJira) {
          const jiraRes = await syncJiraTicketsIntoBoard(current)
          current = jiraRes.board
          totalAdded += jiraRes.added
          totalUpdated += jiraRes.updated
          if (jiraRes.error) {
            errors.push(`Jira: ${jiraRes.error}`)
          }
        }
        if (hasNotion) {
          const notionRes = await syncNotionTicketsIntoBoard(current)
          current = notionRes.board
          totalAdded += notionRes.added
          totalUpdated += notionRes.updated
          if (notionRes.error) {
            errors.push(`Notion: ${notionRes.error}`)
          }
        }
        if (errors.length > 0) {
          toast.error(errors.join(' · '))
        } else {
          toast.success(
            t(
              'projectKanban.toast.synced',
              'Synced tickets ({{added}} added, {{updated}} updated)',
              {
                added: totalAdded,
                updated: totalUpdated
              }
            )
          )
        }
      }
      await runSync().finally(() => setSyncing(false))
    },
    [board, onOpenSourcesFallback, t]
  )

  return {
    visibleRepos,
    activeWorktreeRepoId,
    selectedRepo,
    setSelectedRepoId,
    boards,
    board,
    saveBoard,
    query,
    setQuery,
    sourceFilter,
    setSourceFilter,
    syncing,
    handleSyncAll,
    liveCardsByPaneKey,
    liveCardsByTabId,
    projectWorktrees,
    worktreeBranchById,
    projectAgentCards,
    ticketsByStage
  }
}
