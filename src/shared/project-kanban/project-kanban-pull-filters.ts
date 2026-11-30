import type {
  JiraPullScope,
  KanbanTicket,
  NotionPulledTicket,
  ProjectJiraSourceConfig,
  ProjectNotionSourceConfig
} from './project-kanban-types'

export type KanbanEpicOption = {
  key: string
  title: string
  ticketCount: number
}

export const JIRA_PULL_SCOPES: readonly JiraPullScope[] = [
  'assigned',
  'active_sprint',
  'epic',
  'open',
  'custom_jql'
]

export function isJiraPullScope(value: unknown): value is JiraPullScope {
  return typeof value === 'string' && JIRA_PULL_SCOPES.some((scope) => scope === value)
}

function escapeJqlString(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll('"', '\\"')
}

/** Build a transparent JQL query from the project's Jira pull filter settings. */
export function buildJiraPullJql(config: ProjectJiraSourceConfig): string {
  const scope: JiraPullScope = config.pullScope ?? (config.jql?.trim() ? 'custom_jql' : 'assigned')
  if (scope === 'custom_jql' && config.jql?.trim()) {
    return config.jql.trim()
  }

  const clauses: string[] = []
  const projectKey = config.projectKey.trim()
  const epicKey = config.epicKey?.trim().toUpperCase() ?? ''

  if (scope === 'epic' && epicKey) {
    const escapedEpic = escapeJqlString(epicKey)
    clauses.push(`(key = "${escapedEpic}" OR parent = "${escapedEpic}")`)
  } else if (projectKey) {
    clauses.push(`project = "${escapeJqlString(projectKey)}"`)
  }

  if (scope === 'assigned') {
    clauses.push('assignee = currentUser()')
  } else if (scope === 'active_sprint') {
    clauses.push('sprint in openSprints()')
  }

  const excludeDone = config.excludeDone ?? true
  if (excludeDone) {
    clauses.push('statusCategory != Done')
  }

  const label = config.labelFilter?.trim()
  if (label) {
    clauses.push(`labels = "${escapeJqlString(label)}"`)
  }

  if (clauses.length === 0) {
    return 'ORDER BY updated DESC'
  }
  return `${clauses.join(' AND ')} ORDER BY updated DESC`
}

export function buildJiraEpicsListJql(projectKey: string): string {
  const key = projectKey.trim()
  if (!key) {
    return 'issuetype = Epic ORDER BY updated DESC'
  }
  return `project = "${escapeJqlString(key)}" AND issuetype = Epic ORDER BY updated DESC`
}

/** Filter pulled Notion database rows according to the project's Notion pull filter settings. */
export function filterNotionPulledTickets(
  tickets: readonly NotionPulledTicket[],
  config: ProjectNotionSourceConfig
): NotionPulledTicket[] {
  const includedSet =
    config.includedStatuses && config.includedStatuses.length > 0
      ? new Set(config.includedStatuses.map((s) => s.trim().toLowerCase()))
      : null
  const assigneeQuery = config.assigneeFilter?.trim().toLowerCase() ?? ''
  const labelQuery = config.labelFilter?.trim().toLowerCase() ?? ''

  return tickets.filter((ticket) => {
    if (includedSet) {
      const status = ticket.externalStatus?.trim().toLowerCase() ?? ''
      if (!status || !includedSet.has(status)) {
        return false
      }
    }
    if (assigneeQuery) {
      const assignee = ticket.assignee?.trim().toLowerCase() ?? ''
      if (!assignee.includes(assigneeQuery)) {
        return false
      }
    }
    if (labelQuery) {
      const hasLabel = ticket.labels.some((l) => l.trim().toLowerCase().includes(labelQuery))
      if (!hasLabel) {
        return false
      }
    }
    return true
  })
}

export function externalTicketKey(source: 'jira' | 'notion', externalId: string): string {
  return `${source}:${externalId}`
}

export function isEpicTicket(ticket: KanbanTicket): boolean {
  return ticket.issueType?.trim().toLowerCase() === 'epic'
}

export function collectBoardEpics(tickets: readonly KanbanTicket[]): KanbanEpicOption[] {
  const byKey = new Map<string, KanbanEpicOption>()
  for (const ticket of tickets) {
    const epicKey = isEpicTicket(ticket)
      ? ticket.externalKey?.trim().toUpperCase()
      : ticket.epicKey?.trim().toUpperCase()
    if (!epicKey) {
      continue
    }
    const existing = byKey.get(epicKey)
    const inferredTitle = isEpicTicket(ticket) ? ticket.title : (ticket.epicTitle ?? epicKey)
    if (existing) {
      existing.ticketCount += 1
      if (existing.title === epicKey && inferredTitle && inferredTitle !== epicKey) {
        existing.title = inferredTitle
      }
    } else {
      byKey.set(epicKey, {
        key: epicKey,
        title: inferredTitle || epicKey,
        ticketCount: 1
      })
    }
  }
  return [...byKey.values()].sort(
    (a, b) => b.ticketCount - a.ticketCount || a.key.localeCompare(b.key)
  )
}

export function ticketMatchesEpicFilter(ticket: KanbanTicket, epicKey: string | null): boolean {
  if (!epicKey) {
    return true
  }
  const normalized = epicKey.trim().toUpperCase()
  return (
    ticket.externalKey?.trim().toUpperCase() === normalized ||
    ticket.epicKey?.trim().toUpperCase() === normalized
  )
}
