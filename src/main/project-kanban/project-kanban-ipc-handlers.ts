import { ipcMain } from 'electron'
import type { IpcHandleRegistrar } from '../ipc/lazy-ipc-handle-group'
import type { ProjectKanbanBoard } from '../../shared/project-kanban/project-kanban-types'
import { deleteNotionToken, readNotionToken, saveNotionToken } from './notion-credential-store'
import {
  fetchNotionConnectionStatus,
  listNotionDatabases,
  pullNotionDatabaseTickets,
  updateNotionPageStatus
} from './notion-api-client'
import { readProjectKanbanState, saveProjectKanbanBoard } from './project-kanban-store'

export function registerProjectKanbanHandlers(ipc: IpcHandleRegistrar = ipcMain): void {
  ipc.handle('projectKanban:loadState', async () => {
    return readProjectKanbanState()
  })

  ipc.handle('projectKanban:saveBoard', async (_event, args: { board: ProjectKanbanBoard }) => {
    if (!args || typeof args !== 'object' || !args.board || typeof args.board.repoId !== 'string') {
      throw new Error('Invalid project kanban board save request.')
    }
    return saveProjectKanbanBoard(args.board)
  })

  ipc.handle('projectKanban:notionStatus', async () => {
    const token = await readNotionToken()
    if (!token) {
      return { connected: false }
    }
    return fetchNotionConnectionStatus(token)
  })

  ipc.handle('projectKanban:notionConnect', async (_event, args: { token: string }) => {
    const token = typeof args?.token === 'string' ? args.token.trim() : ''
    if (!token) {
      return { connected: false, error: 'Enter a Notion integration token.' }
    }
    const status = await fetchNotionConnectionStatus(token)
    if (!status.connected) {
      return status
    }
    await saveNotionToken(token)
    return status
  })

  ipc.handle('projectKanban:notionDisconnect', async () => {
    await deleteNotionToken()
  })

  ipc.handle('projectKanban:notionListDatabases', async () => {
    const token = await readNotionToken()
    if (!token) {
      return { ok: false as const, error: 'Notion is not connected.' }
    }
    try {
      const databases = await listNotionDatabases(token)
      return { ok: true as const, databases }
    } catch (error) {
      return {
        ok: false as const,
        error: error instanceof Error ? error.message : 'Failed to list Notion databases.'
      }
    }
  })

  ipc.handle(
    'projectKanban:notionPullTickets',
    async (_event, args: { databaseId: string; statusProperty?: string }) => {
      const token = await readNotionToken()
      if (!token) {
        return { ok: false as const, error: 'Notion is not connected.' }
      }
      return pullNotionDatabaseTickets(token, args?.databaseId ?? '', args?.statusProperty)
    }
  )

  ipc.handle(
    'projectKanban:notionUpdateStatus',
    async (
      _event,
      args: {
        pageId: string
        statusProperty: string
        statusPropertyType: 'status' | 'select'
        statusName: string
      }
    ) => {
      const token = await readNotionToken()
      if (!token) {
        return { ok: false as const, error: 'Notion is not connected.' }
      }
      return updateNotionPageStatus(
        token,
        args.pageId,
        args.statusProperty,
        args.statusPropertyType,
        args.statusName
      )
    }
  )
}
