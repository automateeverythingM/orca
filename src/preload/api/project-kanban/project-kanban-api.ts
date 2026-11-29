import type {
  NotionConnectionStatus,
  NotionDatabaseSummary,
  NotionPullResult,
  ProjectKanbanBoard,
  ProjectKanbanState
} from '../../../shared/project-kanban/project-kanban-types'

export type ProjectKanbanApi = {
  loadState: () => Promise<ProjectKanbanState>
  saveBoard: (args: { board: ProjectKanbanBoard }) => Promise<ProjectKanbanBoard>
  notionStatus: () => Promise<NotionConnectionStatus>
  notionConnect: (args: { token: string }) => Promise<NotionConnectionStatus>
  notionDisconnect: () => Promise<void>
  notionListDatabases: () => Promise<
    { ok: true; databases: NotionDatabaseSummary[] } | { ok: false; error: string }
  >
  notionPullTickets: (args: {
    databaseId: string
    statusProperty?: string
  }) => Promise<NotionPullResult>
  notionUpdateStatus: (args: {
    pageId: string
    statusProperty: string
    statusPropertyType: 'status' | 'select'
    statusName: string
  }) => Promise<{ ok: true } | { ok: false; error: string }>
}
