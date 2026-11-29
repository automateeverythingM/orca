import type {
  JiraPullScope,
  NotionPulledTicket,
  ProjectJiraSourceConfig,
  ProjectNotionSourceConfig
} from './project-kanban-types'

export const JIRA_PULL_SCOPES: readonly JiraPullScope[] = [
  'assigned',
  'active_sprint',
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
  if (projectKey) {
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
