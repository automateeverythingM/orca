import { registerLazyIpcHandleGroup } from '../ipc/lazy-ipc-handle-group'

export const PROJECT_KANBAN_IPC_CHANNELS = [
  'projectKanban:loadState',
  'projectKanban:saveBoard',
  'projectKanban:notionStatus',
  'projectKanban:notionConnect',
  'projectKanban:notionDisconnect',
  'projectKanban:notionListDatabases',
  'projectKanban:notionPullTickets',
  'projectKanban:notionUpdateStatus'
] as const

export function registerLazyProjectKanbanHandlers(): void {
  registerLazyIpcHandleGroup(PROJECT_KANBAN_IPC_CHANNELS, async (ipc) => {
    const { registerProjectKanbanHandlers } = await import('./project-kanban-ipc-handlers')
    registerProjectKanbanHandlers(ipc)
  })
}
