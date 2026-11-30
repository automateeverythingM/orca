import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import type {
  DashboardCard,
  DashboardSnapshot
} from '../../../../shared/agent-status/presentation/dashboard-snapshot'
import { folderWorkspaceToWorktree } from '../../../../shared/folder-workspaces/folder-workspace-worktree'
import {
  collectBoardEpics,
  ticketMatchesEpicFilter
} from '../../../../shared/project-kanban/project-kanban-pull-filters'
import {
  buildKanbanProjectScopes,
  resolveScopeIdForRepoId,
  type KanbanProjectScope
} from '../../../../shared/project-kanban/project-kanban-project-scopes'
import type {
  KanbanTicket,
  ProjectKanbanBoard
} from '../../../../shared/project-kanban/project-kanban-types'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store/index'
import { selectFolderWorkspaces } from '@/store/workspaces/catalog/workspace-record-fields'
import { syncJiraTicketsIntoBoard, syncNotionTicketsIntoBoard } from './project-kanban-sync-actions'
import type { KanbanSourceFilter } from './ProjectKanbanToolbar'
import { useProjectKanbanBoards } from './use-project-kanban-store'

const SELECTED_PROJECT_STORAGE_KEY = 'orca.projectKanban.selectedScopeId'

export function useProjectKanbanBoardController(
  snapshot: DashboardSnapshot,
  onOpenSourcesFallback: () => void
) {
  const t = useTranslate()
  const repos = useAppStore((s) => s.repos)
  const projectGroups = useAppStore((s) => s.projectGroups)
  const folderWorkspaces = useAppStore(selectFolderWorkspaces)
  const activeWorktreeId = useAppStore((s) => s.activeWorktreeId)
  const allWorktrees = useAppStore((s) => s.allWorktrees)

  const projectScopes = useMemo(
    () => buildKanbanProjectScopes({ repos, projectGroups, folderWorkspaces }),
    [repos, projectGroups, folderWorkspaces]
  )

  const allCombinedWorktrees = useMemo(() => {
    const gitWorktrees = allWorktrees()
    const folderAsWorktrees = (folderWorkspaces ?? []).map(folderWorkspaceToWorktree)
    return [...gitWorktrees, ...folderAsWorktrees]
  }, [allWorktrees, folderWorkspaces])

  const activeWorkspaceScopeId = useMemo(() => {
    if (!activeWorktreeId) {
      return null
    }
    const activeWt = allCombinedWorktrees.find((w) => w.id === activeWorktreeId)
    return resolveScopeIdForRepoId(projectScopes, activeWt?.repoId)
  }, [activeWorktreeId, allCombinedWorktrees, projectScopes])

  const [selectedScopeId, setSelectedScopeId] = useState<string>(() => {
    if (activeWorkspaceScopeId) {
      return activeWorkspaceScopeId
    }
    try {
      const saved = window.localStorage.getItem(SELECTED_PROJECT_STORAGE_KEY)
      if (saved) {
        return saved
      }
    } catch {
      // Ignore storage errors.
    }
    return projectScopes[0]?.id ?? ''
  })

  useEffect(() => {
    if (projectScopes.length > 0 && !projectScopes.some((s) => s.id === selectedScopeId)) {
      setSelectedScopeId(activeWorkspaceScopeId ?? projectScopes[0].id)
    }
  }, [projectScopes, selectedScopeId, activeWorkspaceScopeId])

  useEffect(() => {
    if (!selectedScopeId) {
      return
    }
    try {
      window.localStorage.setItem(SELECTED_PROJECT_STORAGE_KEY, selectedScopeId)
    } catch {
      // Ignore storage errors.
    }
  }, [selectedScopeId])

  const selectedScope: KanbanProjectScope | null = useMemo(
    () => projectScopes.find((s) => s.id === selectedScopeId) ?? projectScopes[0] ?? null,
    [projectScopes, selectedScopeId]
  )

  const selectedMemberRepoIds = useMemo(
    () => new Set(selectedScope?.memberRepoIds ?? []),
    [selectedScope]
  )

  const repoDisplayNameById = useMemo(
    () => new Map(repos.map((r) => [r.id, r.displayName])),
    [repos]
  )

  const { boards, getBoard, saveBoard } = useProjectKanbanBoards()
  const board = useMemo(
    () => (selectedScope ? getBoard(selectedScope.id) : null),
    [selectedScope, getBoard]
  )

  const [query, setQuery] = useState('')
  const [sourceFilter, setSourceFilter] = useState<KanbanSourceFilter>('all')
  const [epicFilter, setEpicFilter] = useState<string | null>(null)
  const [syncing, setSyncing] = useState(false)

  const epicOptions = useMemo(() => (board ? collectBoardEpics(board.tickets) : []), [board])
  const activeEpicFilter = useMemo(
    () => (epicFilter && epicOptions.some((e) => e.key === epicFilter) ? epicFilter : null),
    [epicFilter, epicOptions]
  )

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

  const projectWorktrees = useMemo(() => {
    if (!selectedScope) {
      return []
    }
    const matching = allCombinedWorktrees.filter((w) => selectedMemberRepoIds.has(w.repoId))
    if (selectedScope.kind !== 'group') {
      return matching
    }
    return matching.map((wt) => {
      const repoLabel = repoDisplayNameById.get(wt.repoId)
      if (!repoLabel) {
        return wt
      }
      const baseName = wt.displayName || wt.branch
      return {
        ...wt,
        displayName: baseName === repoLabel ? repoLabel : `${repoLabel} / ${baseName}`
      }
    })
  }, [allCombinedWorktrees, selectedScope, selectedMemberRepoIds, repoDisplayNameById])

  const worktreeBranchById = useMemo(
    () =>
      new Map(
        projectWorktrees.map((wt) => {
          const repoLabel =
            selectedScope?.kind === 'group' ? repoDisplayNameById.get(wt.repoId) : undefined
          const branch = wt.branch || wt.displayName
          return [wt.id, repoLabel ? `${repoLabel}:${branch}` : branch]
        })
      ),
    [projectWorktrees, selectedScope?.kind, repoDisplayNameById]
  )

  const projectAgentCards = useMemo(
    () =>
      selectedScope ? snapshot.cards.filter((card) => selectedMemberRepoIds.has(card.repoId)) : [],
    [snapshot.cards, selectedScope, selectedMemberRepoIds]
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
      if (!ticketMatchesEpicFilter(ticket, activeEpicFilter)) {
        continue
      }
      if (
        q &&
        !(
          ticket.title.toLowerCase().includes(q) ||
          (ticket.externalKey?.toLowerCase().includes(q) ?? false) ||
          (ticket.epicKey?.toLowerCase().includes(q) ?? false) ||
          (ticket.epicTitle?.toLowerCase().includes(q) ?? false) ||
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
  }, [board, query, sourceFilter, activeEpicFilter, liveCardsByPaneKey, liveCardsByTabId])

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
    epicFilter: activeEpicFilter,
    setEpicFilter,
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
