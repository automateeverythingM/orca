import { ipcRenderer } from 'electron'
import type { ProjectKanbanApi } from './project-kanban-api'

export const projectKanbanApi: ProjectKanbanApi = {
  loadState: () => ipcRenderer.invoke('projectKanban:loadState'),
  saveBoard: (args) => ipcRenderer.invoke('projectKanban:saveBoard', args),
  notionStatus: () => ipcRenderer.invoke('projectKanban:notionStatus'),
  notionConnect: (args) => ipcRenderer.invoke('projectKanban:notionConnect', args),
  notionDisconnect: () => ipcRenderer.invoke('projectKanban:notionDisconnect'),
  notionListDatabases: () => ipcRenderer.invoke('projectKanban:notionListDatabases'),
  notionPullTickets: (args) => ipcRenderer.invoke('projectKanban:notionPullTickets', args),
  notionUpdateStatus: (args) => ipcRenderer.invoke('projectKanban:notionUpdateStatus', args)
}
