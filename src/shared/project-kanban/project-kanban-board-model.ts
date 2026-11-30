import {
  DEFAULT_KANBAN_STAGES,
  type KanbanStage,
  type KanbanTicket,
  type ProjectKanbanBoard,
  type TicketSessionLink
} from './project-kanban-types'

export {
  buildSessionLaunchPrompt,
  formatTicketContextMarkdown,
  sessionRoleDisplayLabel,
  type TicketContextFormatOptions
} from './project-kanban-context-formatter'

export function createEmptyProjectBoard(repoId: string): ProjectKanbanBoard {
  return {
    repoId,
    stages: DEFAULT_KANBAN_STAGES.map((stage) => ({ ...stage })),
    tickets: [],
    updatedAt: Date.now()
  }
}

/** Infer a local Kanban stage from a Jira or Notion status label when no explicit statusMap rule matches. */
export function inferStageIdFromExternalStatus(
  externalStatus: string | undefined,
  stages: readonly KanbanStage[],
  statusMap?: Record<string, string>
): string {
  const validStageIds = new Set(stages.map((s) => s.id))
  const fallback = stages[0]?.id ?? 'todo'
  if (!externalStatus?.trim()) {
    return fallback
  }

  const exactMapped = statusMap?.[externalStatus]
  if (exactMapped && validStageIds.has(exactMapped)) {
    return exactMapped
  }

  const normalized = externalStatus.trim().toLowerCase()
  if (statusMap) {
    for (const [key, value] of Object.entries(statusMap)) {
      if (key.trim().toLowerCase() === normalized && validStageIds.has(value)) {
        return value
      }
    }
  }

  const labelMatch = stages.find((s) => s.label.trim().toLowerCase() === normalized)
  if (labelMatch) {
    return labelMatch.id
  }

  const pickByHint = (hints: readonly string[]): string | undefined =>
    stages.find((stage) => {
      const idAndLabel = `${stage.id} ${stage.label}`.toLowerCase()
      return hints.some((hint) => idAndLabel.includes(hint))
    })?.id

  if (
    /\b(deploy|deployed|released|release|prod|production|shipped|done|closed|complete|completed|resolved)\b/.test(
      normalized
    )
  ) {
    return pickByHint(['deploy', 'done', 'ship', 'complete']) ?? stages.at(-1)?.id ?? fallback
  }

  if (/\b(test|testing|qa|verify|verification|review|staging|uat|critique)\b/.test(normalized)) {
    return (
      pickByHint(['test', 'qa', 'review', 'stag']) ??
      stages[Math.min(2, stages.length - 1)]?.id ??
      fallback
    )
  }

  if (
    /\b(progress|doing|active|dev|develop|working|started|wip|building|implement)\b/.test(
      normalized
    )
  ) {
    return (
      pickByHint(['progress', 'doing', 'work', 'active']) ??
      stages[Math.min(1, stages.length - 1)]?.id ??
      fallback
    )
  }

  return fallback
}

/** Reverse-lookup a preferred external status name for a given local stage ID (for optional status write-back). */
export function findExternalStatusForStage(
  stageId: string,
  stages: readonly KanbanStage[],
  statusMap?: Record<string, string>,
  availableExternalStatuses?: readonly string[]
): string | null {
  if (statusMap) {
    for (const [external, mappedStageId] of Object.entries(statusMap)) {
      if (mappedStageId === stageId) {
        if (
          !availableExternalStatuses ||
          availableExternalStatuses.some((s) => s.toLowerCase() === external.toLowerCase())
        ) {
          return external
        }
      }
    }
  }
  const stage = stages.find((s) => s.id === stageId)
  if (!stage || !availableExternalStatuses || availableExternalStatuses.length === 0) {
    return null
  }
  const exact = availableExternalStatuses.find(
    (s) => s.trim().toLowerCase() === stage.label.trim().toLowerCase()
  )
  if (exact) {
    return exact
  }
  return (
    availableExternalStatuses.find(
      (candidate) => inferStageIdFromExternalStatus(candidate, stages) === stageId
    ) ?? null
  )
}

/** Normalize a Notion database URL or raw 32-char hex string into a hyphenated UUID. */
export function normalizeNotionDatabaseId(input: string): string | null {
  const trimmed = input.trim()
  if (!trimmed) {
    return null
  }
  const hyphenated = trimmed.match(
    /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i
  )
  if (hyphenated) {
    return hyphenated[1].toLowerCase()
  }
  const cleanedPath = trimmed.split('?')[0].split('#')[0]
  const raw32 = cleanedPath.match(/([0-9a-f]{32})/i)
  if (!raw32) {
    return null
  }
  const hex = raw32[1].toLowerCase()
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export type ExternalTicketUpsertInput = {
  source: 'jira' | 'notion'
  externalId: string
  externalKey: string
  externalUrl?: string
  externalStatus?: string
  title: string
  description: string
  priority?: string
  issueType?: string
  epicKey?: string
  epicTitle?: string
  labels: string[]
  assignee?: string
  updatedAt?: number
}

/** Merge newly pulled Jira/Notion tickets into a board while preserving local sessions, contextNotes, worktree links, and custom stages. */
export function mergePulledExternalTickets(
  board: ProjectKanbanBoard,
  incoming: readonly ExternalTicketUpsertInput[],
  statusMap?: Record<string, string>,
  now = Date.now(),
  options: { respectDismissed?: boolean } = {}
): { board: ProjectKanbanBoard; added: number; updated: number; skippedDismissed: number } {
  const existingByExternal = new Map<string, KanbanTicket>()
  for (const ticket of board.tickets) {
    if (ticket.externalId) {
      existingByExternal.set(`${ticket.source}:${ticket.externalId}`, ticket)
    }
  }
  const dismissedSet = new Set(board.dismissedExternalIds ?? [])
  const respectDismissed = options.respectDismissed === true

  const stageMaxOrder = new Map<string, number>()
  for (const ticket of board.tickets) {
    const current = stageMaxOrder.get(ticket.stageId) ?? -1
    if (ticket.order > current) {
      stageMaxOrder.set(ticket.stageId, ticket.order)
    }
  }

  let added = 0
  let updated = 0
  let skippedDismissed = 0
  const nextTickets = [...board.tickets]

  for (const item of incoming) {
    const lookupKey = `${item.source}:${item.externalId}`
    const existing = existingByExternal.get(lookupKey)
    if (!existing && respectDismissed && dismissedSet.has(lookupKey)) {
      skippedDismissed += 1
      continue
    }
    if (!respectDismissed && dismissedSet.has(lookupKey)) {
      dismissedSet.delete(lookupKey)
    }
    const inferredStageId = inferStageIdFromExternalStatus(
      item.externalStatus,
      board.stages,
      statusMap
    )

    if (existing) {
      const idx = nextTickets.findIndex((t) => t.id === existing.id)
      if (idx !== -1) {
        const statusChangedExternally =
          Boolean(item.externalStatus) && item.externalStatus !== existing.externalStatus
        nextTickets[idx] = {
          ...existing,
          externalKey: item.externalKey || existing.externalKey,
          externalUrl: item.externalUrl ?? existing.externalUrl,
          externalStatus: item.externalStatus ?? existing.externalStatus,
          stageId: statusChangedExternally ? inferredStageId : existing.stageId,
          title: item.title || existing.title,
          description: item.description || existing.description,
          priority: item.priority ?? existing.priority,
          issueType: item.issueType ?? existing.issueType,
          epicKey: item.epicKey ?? existing.epicKey,
          epicTitle: item.epicTitle ?? existing.epicTitle,
          labels: item.labels,
          assignee: item.assignee ?? existing.assignee,
          updatedAt: item.updatedAt ?? now,
          lastSyncedAt: now
        }
        updated += 1
      }
      continue
    }

    const nextOrder = (stageMaxOrder.get(inferredStageId) ?? -1) + 1
    stageMaxOrder.set(inferredStageId, nextOrder)
    const newTicket: KanbanTicket = {
      id: `${item.source}-${item.externalId}-${now.toString(36)}-${added}`,
      repoId: board.repoId,
      stageId: inferredStageId,
      order: nextOrder,
      source: item.source,
      externalId: item.externalId,
      externalKey: item.externalKey,
      externalUrl: item.externalUrl,
      externalStatus: item.externalStatus,
      title: item.title,
      description: item.description,
      contextNotes: '',
      priority: item.priority,
      issueType: item.issueType,
      epicKey: item.epicKey,
      epicTitle: item.epicTitle,
      labels: item.labels,
      assignee: item.assignee,
      sessions: [],
      createdAt: now,
      updatedAt: item.updatedAt ?? now,
      lastSyncedAt: now
    }
    nextTickets.push(newTicket)
    existingByExternal.set(lookupKey, newTicket)
    added += 1
  }

  return {
    board: {
      ...board,
      tickets: nextTickets,
      ...(dismissedSet.size > 0
        ? { dismissedExternalIds: [...dismissedSet] }
        : { dismissedExternalIds: undefined }),
      updatedAt: now
    },
    added,
    updated,
    skippedDismissed
  }
}

export function findTicketForSession(
  boards: Record<string, ProjectKanbanBoard>,
  paneKey: string,
  tabId?: string
): { ticket: KanbanTicket; session: TicketSessionLink } | null {
  for (const board of Object.values(boards)) {
    for (const ticket of board.tickets) {
      const match = ticket.sessions.find(
        (s) => (s.paneKey && s.paneKey === paneKey) || (tabId && s.tabId === tabId)
      )
      if (match) {
        return { ticket, session: match }
      }
    }
  }
  return null
}
