export type KanbanTicketSource = 'manual' | 'jira' | 'notion'

export type TicketSessionRole =
  | 'coding'
  | 'review'
  | 'qa'
  | 'critique'
  | 'e2e'
  | 'planning'
  | 'custom'

export type KanbanStage = {
  id: string
  label: string
  color?: string
}

export const DEFAULT_KANBAN_STAGES: readonly KanbanStage[] = [
  { id: 'todo', label: 'To Do', color: 'neutral' },
  { id: 'in_progress', label: 'In Progress', color: 'amber' },
  { id: 'testing', label: 'Testing', color: 'sky' },
  { id: 'deployed', label: 'Deployed', color: 'emerald' }
]

export const TICKET_SESSION_ROLE_LABELS: Record<TicketSessionRole, string> = {
  coding: 'Coding',
  review: 'Review',
  qa: 'QA',
  critique: 'Critique',
  e2e: 'E2E Testing',
  planning: 'Planning',
  custom: 'Custom'
}

export const TICKET_SESSION_ROLES: readonly TicketSessionRole[] = [
  'coding',
  'review',
  'qa',
  'critique',
  'e2e',
  'planning',
  'custom'
]

export function isTicketSessionRole(value: unknown): value is TicketSessionRole {
  return typeof value === 'string' && TICKET_SESSION_ROLES.some((role) => role === value)
}

export type TicketSessionLink = {
  id: string
  role: TicketSessionRole
  customRoleLabel?: string
  label: string
  paneKey?: string
  worktreeId: string
  tabId: string
  leafId?: string | null
  agentType?: string
  addedAt: number
}

export type KanbanTicket = {
  id: string
  repoId: string
  stageId: string
  order: number
  source: KanbanTicketSource
  externalId?: string
  externalKey?: string
  externalUrl?: string
  externalStatus?: string
  title: string
  description: string
  contextNotes: string
  priority?: string
  issueType?: string
  epicKey?: string
  epicTitle?: string
  labels: string[]
  assignee?: string
  worktreeId?: string
  sessions: TicketSessionLink[]
  createdAt: number
  updatedAt: number
  lastSyncedAt?: number
}

export type JiraPullScope = 'assigned' | 'active_sprint' | 'epic' | 'open' | 'custom_jql'

export type ProjectJiraSourceConfig = {
  enabled: boolean
  siteId?: string
  projectKey: string
  pullScope?: JiraPullScope
  epicKey?: string
  excludeDone?: boolean
  labelFilter?: string
  jql?: string
  statusMap: Record<string, string>
  syncStatusBack: boolean
  lastSyncedAt?: number
}

export type ProjectNotionSourceConfig = {
  enabled: boolean
  databaseId: string
  databaseTitle?: string
  statusProperty?: string
  statusPropertyType?: 'status' | 'select'
  availableStatuses?: string[]
  includedStatuses?: string[]
  assigneeFilter?: string
  labelFilter?: string
  statusMap: Record<string, string>
  syncStatusBack: boolean
  lastSyncedAt?: number
}

export type ProjectKanbanBoard = {
  repoId: string
  stages: KanbanStage[]
  jiraSource?: ProjectJiraSourceConfig
  notionSource?: ProjectNotionSourceConfig
  tickets: KanbanTicket[]
  /** External ticket keys (`jira:PROJ-12`, `notion:<id>`) dismissed from auto-sync. */
  dismissedExternalIds?: string[]
  updatedAt: number
}

export type ProjectKanbanState = {
  version: 1
  boards: Record<string, ProjectKanbanBoard>
}

export type NotionConnectionStatus = {
  connected: boolean
  workspaceName?: string
  botName?: string
  error?: string
}

export type NotionDatabaseSummary = {
  id: string
  title: string
  url: string
  statusProperty?: string
  statusPropertyType?: 'status' | 'select'
  statusOptions: string[]
}

export type NotionPulledTicket = {
  externalId: string
  externalKey: string
  externalUrl: string
  title: string
  description: string
  externalStatus?: string
  priority?: string
  issueType?: string
  epicKey?: string
  epicTitle?: string
  labels: string[]
  assignee?: string
  updatedAt: number
}

export type NotionPullResult =
  | {
      ok: true
      databaseTitle: string
      statusProperty?: string
      statusPropertyType?: 'status' | 'select'
      statusOptions: string[]
      tickets: NotionPulledTicket[]
    }
  | {
      ok: false
      error: string
    }
