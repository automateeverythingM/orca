import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { createEmptyProjectBoard } from '../../../../shared/project-kanban/project-kanban-board-model'
import type {
  NotionConnectionStatus,
  ProjectKanbanBoard,
  ProjectKanbanState
} from '../../../../shared/project-kanban/project-kanban-types'
import { translate } from '@/i18n/i18n'

type Listener = () => void

let cachedState: ProjectKanbanState = { version: 1, boards: {} }
let loadedOnce = false
let loadingPromise: Promise<ProjectKanbanState> | null = null
const listeners = new Set<Listener>()

function notifyListeners(): void {
  for (const listener of listeners) {
    listener()
  }
}

export async function ensureProjectKanbanLoaded(): Promise<ProjectKanbanState> {
  if (loadedOnce) {
    return cachedState
  }
  if (!window.api.projectKanban) {
    loadedOnce = true
    return cachedState
  }
  if (!loadingPromise) {
    loadingPromise = window.api.projectKanban
      .loadState()
      .then((state) => {
        cachedState = state
        loadedOnce = true
        notifyListeners()
        return state
      })
      .catch((error) => {
        console.warn('[project-kanban] failed to load state', error)
        loadedOnce = true
        return cachedState
      })
      .finally(() => {
        loadingPromise = null
      })
  }
  return loadingPromise
}

export async function persistProjectBoard(board: ProjectKanbanBoard): Promise<ProjectKanbanBoard> {
  const optimistic: ProjectKanbanBoard = { ...board, updatedAt: Date.now() }
  cachedState = {
    version: 1,
    boards: {
      ...cachedState.boards,
      [board.repoId]: optimistic
    }
  }
  notifyListeners()

  if (!window.api.projectKanban) {
    return optimistic
  }
  try {
    const saved = await window.api.projectKanban.saveBoard({ board: optimistic })
    cachedState = {
      version: 1,
      boards: {
        ...cachedState.boards,
        [saved.repoId]: saved
      }
    }
    notifyListeners()
    return saved
  } catch (error) {
    toast.error(
      error instanceof Error
        ? error.message
        : translate('projectKanban.toast.saveFailed', 'Failed to save Kanban board.')
    )
    return optimistic
  }
}

export function useProjectKanbanBoards(): {
  boards: Record<string, ProjectKanbanBoard>
  loaded: boolean
  saveBoard: (board: ProjectKanbanBoard) => Promise<ProjectKanbanBoard>
  getBoard: (repoId: string) => ProjectKanbanBoard
} {
  const [, setTick] = useState(0)

  useEffect(() => {
    const listener = (): void => setTick((t) => t + 1)
    listeners.add(listener)
    void ensureProjectKanbanLoaded().then(() => setTick((t) => t + 1))
    return () => {
      listeners.delete(listener)
    }
  }, [])

  const getBoard = useCallback((repoId: string): ProjectKanbanBoard => {
    return cachedState.boards[repoId] ?? createEmptyProjectBoard(repoId)
  }, [])

  return {
    boards: cachedState.boards,
    loaded: loadedOnce,
    saveBoard: persistProjectBoard,
    getBoard
  }
}

export function useNotionStatus(): {
  status: NotionConnectionStatus
  refresh: () => Promise<NotionConnectionStatus>
} {
  const [status, setStatus] = useState<NotionConnectionStatus>({ connected: false })

  const refresh = useCallback(async (): Promise<NotionConnectionStatus> => {
    if (!window.api.projectKanban) {
      return { connected: false }
    }
    const next = await window.api.projectKanban.notionStatus()
    setStatus(next)
    return next
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  return { status, refresh }
}
