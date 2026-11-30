import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import {
  DEFAULT_KANBAN_STAGES,
  isTicketSessionRole,
  type KanbanStage,
  type KanbanTicket,
  type ProjectKanbanBoard,
  type ProjectKanbanState,
  type TicketSessionLink,
  type TicketSessionRole
} from '../../shared/project-kanban/project-kanban-types'
import { isJiraPullScope } from '../../shared/project-kanban/project-kanban-pull-filters'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function getStoreFilePath(): string {
  return join(homedir(), '.orca', 'project-kanban.json')
}

function emptyState(): ProjectKanbanState {
  return { version: 1, boards: {} }
}

function sanitizeStages(raw: unknown): KanbanStage[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return DEFAULT_KANBAN_STAGES.map((stage) => ({ ...stage }))
  }
  const seen = new Set<string>()
  const stages: KanbanStage[] = []
  for (const item of raw) {
    if (!isRecord(item)) {
      continue
    }
    const id = typeof item.id === 'string' ? item.id.trim() : ''
    const label = typeof item.label === 'string' ? item.label.trim() : ''
    if (!id || !label || seen.has(id)) {
      continue
    }
    seen.add(id)
    stages.push({
      id,
      label,
      ...(typeof item.color === 'string' ? { color: item.color } : {})
    })
  }
  return stages.length > 0 ? stages : DEFAULT_KANBAN_STAGES.map((stage) => ({ ...stage }))
}

function sanitizeSessionLink(raw: unknown): TicketSessionLink | null {
  if (!isRecord(raw)) {
    return null
  }
  if (
    typeof raw.id !== 'string' ||
    typeof raw.worktreeId !== 'string' ||
    typeof raw.tabId !== 'string' ||
    typeof raw.label !== 'string'
  ) {
    return null
  }
  const role: TicketSessionRole = isTicketSessionRole(raw.role) ? raw.role : 'coding'
  return {
    id: raw.id,
    role,
    ...(typeof raw.customRoleLabel === 'string' ? { customRoleLabel: raw.customRoleLabel } : {}),
    label: raw.label,
    ...(typeof raw.paneKey === 'string' ? { paneKey: raw.paneKey } : {}),
    worktreeId: raw.worktreeId,
    tabId: raw.tabId,
    ...(raw.leafId === null || typeof raw.leafId === 'string' ? { leafId: raw.leafId } : {}),
    ...(typeof raw.agentType === 'string' ? { agentType: raw.agentType } : {}),
    addedAt: typeof raw.addedAt === 'number' ? raw.addedAt : Date.now()
  }
}

function sanitizeTicket(
  raw: unknown,
  repoId: string,
  validStageIds: Set<string>,
  fallbackStageId: string
): KanbanTicket | null {
  if (!isRecord(raw)) {
    return null
  }
  if (typeof raw.id !== 'string' || typeof raw.title !== 'string') {
    return null
  }
  const source =
    raw.source === 'jira' || raw.source === 'notion' || raw.source === 'manual'
      ? raw.source
      : 'manual'
  const stageId =
    typeof raw.stageId === 'string' && validStageIds.has(raw.stageId)
      ? raw.stageId
      : fallbackStageId
  const sessions = Array.isArray(raw.sessions)
    ? raw.sessions
        .map((entry) => sanitizeSessionLink(entry))
        .filter((entry): entry is TicketSessionLink => entry !== null)
    : []
  const labels = Array.isArray(raw.labels)
    ? raw.labels.filter((item): item is string => typeof item === 'string')
    : []
  const now = Date.now()
  return {
    id: raw.id,
    repoId,
    stageId,
    order: typeof raw.order === 'number' && Number.isFinite(raw.order) ? raw.order : 0,
    source,
    ...(typeof raw.externalId === 'string' ? { externalId: raw.externalId } : {}),
    ...(typeof raw.externalKey === 'string' ? { externalKey: raw.externalKey } : {}),
    ...(typeof raw.externalUrl === 'string' ? { externalUrl: raw.externalUrl } : {}),
    ...(typeof raw.externalStatus === 'string' ? { externalStatus: raw.externalStatus } : {}),
    title: raw.title,
    description: typeof raw.description === 'string' ? raw.description : '',
    contextNotes: typeof raw.contextNotes === 'string' ? raw.contextNotes : '',
    ...(typeof raw.priority === 'string' ? { priority: raw.priority } : {}),
    ...(typeof raw.issueType === 'string' ? { issueType: raw.issueType } : {}),
    ...(typeof raw.epicKey === 'string' ? { epicKey: raw.epicKey } : {}),
    ...(typeof raw.epicTitle === 'string' ? { epicTitle: raw.epicTitle } : {}),
    labels,
    ...(typeof raw.assignee === 'string' ? { assignee: raw.assignee } : {}),
    ...(typeof raw.worktreeId === 'string' ? { worktreeId: raw.worktreeId } : {}),
    sessions,
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : now,
    ...(typeof raw.lastSyncedAt === 'number' ? { lastSyncedAt: raw.lastSyncedAt } : {})
  }
}

function sanitizeStringRecord(raw: unknown): Record<string, string> {
  if (!isRecord(raw)) {
    return {}
  }
  const result: Record<string, string> = {}
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === 'string') {
      result[key] = value
    }
  }
  return result
}

function sanitizeStringArray(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) {
    return undefined
  }
  const values = raw.filter(
    (item): item is string => typeof item === 'string' && item.trim().length > 0
  )
  return values.length > 0 ? [...new Set(values)] : undefined
}

function sanitizeBoard(repoId: string, raw: unknown): ProjectKanbanBoard | null {
  if (!isRecord(raw)) {
    return null
  }
  const stages = sanitizeStages(raw.stages)
  const validStageIds = new Set(stages.map((s) => s.id))
  const fallbackStageId = stages[0].id
  const tickets = Array.isArray(raw.tickets)
    ? raw.tickets
        .map((item) => sanitizeTicket(item, repoId, validStageIds, fallbackStageId))
        .filter((item): item is KanbanTicket => item !== null)
    : []

  let jiraSource: ProjectKanbanBoard['jiraSource']
  if (isRecord(raw.jiraSource)) {
    const src = raw.jiraSource
    jiraSource = {
      enabled: src.enabled === true,
      ...(typeof src.siteId === 'string' ? { siteId: src.siteId } : {}),
      projectKey: typeof src.projectKey === 'string' ? src.projectKey : '',
      ...(isJiraPullScope(src.pullScope) ? { pullScope: src.pullScope } : {}),
      ...(typeof src.epicKey === 'string' && src.epicKey.trim()
        ? { epicKey: src.epicKey.trim().toUpperCase() }
        : {}),
      ...(typeof src.excludeDone === 'boolean' ? { excludeDone: src.excludeDone } : {}),
      ...(typeof src.labelFilter === 'string' && src.labelFilter.trim()
        ? { labelFilter: src.labelFilter.trim() }
        : {}),
      ...(typeof src.jql === 'string' ? { jql: src.jql } : {}),
      statusMap: sanitizeStringRecord(src.statusMap),
      syncStatusBack: src.syncStatusBack === true,
      ...(typeof src.lastSyncedAt === 'number' ? { lastSyncedAt: src.lastSyncedAt } : {})
    }
  }

  let notionSource: ProjectKanbanBoard['notionSource']
  if (isRecord(raw.notionSource)) {
    const src = raw.notionSource
    const availableStatuses = sanitizeStringArray(src.availableStatuses)
    const includedStatuses = sanitizeStringArray(src.includedStatuses)
    notionSource = {
      enabled: src.enabled === true,
      databaseId: typeof src.databaseId === 'string' ? src.databaseId : '',
      ...(typeof src.databaseTitle === 'string' ? { databaseTitle: src.databaseTitle } : {}),
      ...(typeof src.statusProperty === 'string' ? { statusProperty: src.statusProperty } : {}),
      ...(src.statusPropertyType === 'status' || src.statusPropertyType === 'select'
        ? { statusPropertyType: src.statusPropertyType }
        : {}),
      ...(availableStatuses ? { availableStatuses } : {}),
      ...(includedStatuses ? { includedStatuses } : {}),
      ...(typeof src.assigneeFilter === 'string' && src.assigneeFilter.trim()
        ? { assigneeFilter: src.assigneeFilter.trim() }
        : {}),
      ...(typeof src.labelFilter === 'string' && src.labelFilter.trim()
        ? { labelFilter: src.labelFilter.trim() }
        : {}),
      statusMap: sanitizeStringRecord(src.statusMap),
      syncStatusBack: src.syncStatusBack === true,
      ...(typeof src.lastSyncedAt === 'number' ? { lastSyncedAt: src.lastSyncedAt } : {})
    }
  }

  const dismissedExternalIds = sanitizeStringArray(raw.dismissedExternalIds)

  return {
    repoId,
    stages,
    ...(jiraSource ? { jiraSource } : {}),
    ...(notionSource ? { notionSource } : {}),
    tickets,
    ...(dismissedExternalIds ? { dismissedExternalIds } : {}),
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now()
  }
}

let writeQueue: Promise<unknown> = Promise.resolve()

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const next = writeQueue.then(task, task)
  writeQueue = next.then(
    () => undefined,
    () => undefined
  )
  return next
}

export async function readProjectKanbanState(): Promise<ProjectKanbanState> {
  try {
    const raw = await readFile(getStoreFilePath(), 'utf-8')
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed) || !isRecord(parsed.boards)) {
      return emptyState()
    }
    const boards: Record<string, ProjectKanbanBoard> = {}
    for (const [repoId, value] of Object.entries(parsed.boards)) {
      const sanitized = sanitizeBoard(repoId, value)
      if (sanitized) {
        boards[repoId] = sanitized
      }
    }
    return { version: 1, boards }
  } catch {
    return emptyState()
  }
}

async function writeProjectKanbanStateAtomic(state: ProjectKanbanState): Promise<void> {
  const filePath = getStoreFilePath()
  await mkdir(dirname(filePath), { recursive: true })
  const tmpPath = `${filePath}.${randomUUID()}.tmp`
  await writeFile(tmpPath, `${JSON.stringify(state, null, 2)}\n`, 'utf-8')
  await rename(tmpPath, filePath)
}

export function saveProjectKanbanBoard(board: ProjectKanbanBoard): Promise<ProjectKanbanBoard> {
  return enqueue(async () => {
    const state = await readProjectKanbanState()
    const sanitized = sanitizeBoard(board.repoId, { ...board, updatedAt: Date.now() })
    if (!sanitized) {
      throw new Error('Invalid project kanban board payload')
    }
    state.boards[board.repoId] = sanitized
    await writeProjectKanbanStateAtomic(state)
    return sanitized
  })
}
