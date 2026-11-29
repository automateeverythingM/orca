import { toast } from 'sonner'
import {
  mergePulledExternalTickets,
  type ExternalTicketUpsertInput
} from '../../../../shared/project-kanban/project-kanban-board-model'
import type { ProjectKanbanBoard } from '../../../../shared/project-kanban/project-kanban-types'
import { translate } from '@/i18n/i18n'
import { persistProjectBoard } from './use-project-kanban-store'

export async function syncJiraTicketsIntoBoard(
  board: ProjectKanbanBoard
): Promise<{ board: ProjectKanbanBoard; added: number; updated: number; error?: string }> {
  const jira = board.jiraSource
  if (!jira?.enabled) {
    return { board, added: 0, updated: 0 }
  }
  const jql =
    jira.jql?.trim() ||
    (jira.projectKey.trim()
      ? `project = "${jira.projectKey.trim().replaceAll('"', '\\"')}" ORDER BY updated DESC`
      : 'ORDER BY updated DESC')
  try {
    const issues = await window.api.jira.searchIssues({
      jql,
      limit: 50,
      ...(jira.siteId ? { siteId: jira.siteId } : {})
    })
    const incoming: ExternalTicketUpsertInput[] = issues.map((issue) => ({
      source: 'jira',
      externalId: issue.key,
      externalKey: issue.key,
      externalUrl: issue.url,
      externalStatus: issue.status?.name,
      title: issue.title,
      description: issue.description ?? '',
      priority: issue.priority?.name,
      labels: issue.labels ?? [],
      assignee: issue.assignee?.displayName,
      updatedAt: Date.parse(issue.updatedAt) || Date.now()
    }))
    const now = Date.now()
    const merged = mergePulledExternalTickets(board, incoming, jira.statusMap, now)
    const saved = await persistProjectBoard({
      ...merged.board,
      jiraSource: { ...jira, lastSyncedAt: now }
    })
    return { board: saved, added: merged.added, updated: merged.updated }
  } catch (error) {
    return {
      board,
      added: 0,
      updated: 0,
      error:
        error instanceof Error
          ? error.message
          : translate('projectKanban.toast.jiraSyncFailed', 'Jira sync failed.')
    }
  }
}

export async function syncNotionTicketsIntoBoard(
  board: ProjectKanbanBoard
): Promise<{ board: ProjectKanbanBoard; added: number; updated: number; error?: string }> {
  const notion = board.notionSource
  if (!notion?.enabled || !notion.databaseId.trim()) {
    return { board, added: 0, updated: 0 }
  }
  if (!window.api.projectKanban) {
    return {
      board,
      added: 0,
      updated: 0,
      error: translate(
        'projectKanban.toast.notionUnavailable',
        'Notion sync is unavailable on this client.'
      )
    }
  }
  const result = await window.api.projectKanban.notionPullTickets({
    databaseId: notion.databaseId,
    ...(notion.statusProperty ? { statusProperty: notion.statusProperty } : {})
  })
  if (!result.ok) {
    return { board, added: 0, updated: 0, error: result.error }
  }
  const incoming: ExternalTicketUpsertInput[] = result.tickets.map((ticket) => ({
    source: 'notion',
    externalId: ticket.externalId,
    externalKey: ticket.externalKey,
    externalUrl: ticket.externalUrl,
    externalStatus: ticket.externalStatus,
    title: ticket.title,
    description: ticket.description,
    priority: ticket.priority,
    labels: ticket.labels,
    assignee: ticket.assignee,
    updatedAt: ticket.updatedAt
  }))
  const now = Date.now()
  const merged = mergePulledExternalTickets(board, incoming, notion.statusMap, now)
  const saved = await persistProjectBoard({
    ...merged.board,
    notionSource: {
      ...notion,
      databaseTitle: result.databaseTitle || notion.databaseTitle,
      statusProperty: result.statusProperty ?? notion.statusProperty,
      statusPropertyType: result.statusPropertyType ?? notion.statusPropertyType,
      lastSyncedAt: now
    }
  })
  return { board: saved, added: merged.added, updated: merged.updated }
}

/** Pull fresh full description + recent comments for a single Jira ticket or re-pull a Notion page. */
export async function refreshSingleTicketContext(
  board: ProjectKanbanBoard,
  ticketId: string
): Promise<ProjectKanbanBoard> {
  const ticket = board.tickets.find((item) => item.id === ticketId)
  if (!ticket) {
    return board
  }
  if (ticket.source === 'jira' && ticket.externalKey) {
    try {
      const siteId = board.jiraSource?.siteId
      const [issue, comments] = await Promise.all([
        window.api.jira.getIssue({ key: ticket.externalKey, ...(siteId ? { siteId } : {}) }),
        window.api.jira
          .issueComments({ key: ticket.externalKey, ...(siteId ? { siteId } : {}) })
          .catch(() => [])
      ])
      if (!issue) {
        toast.error(
          translate(
            'projectKanban.toast.jiraIssueNotFound',
            'Jira issue {{key}} could not be fetched.',
            { key: ticket.externalKey }
          )
        )
        return board
      }
      const sections: string[] = []
      if (issue.description?.trim()) {
        sections.push(issue.description.trim())
      }
      if (comments.length > 0) {
        const recent = comments.slice(-6)
        const formattedComments = recent
          .map((c) => `**${c.user?.displayName ?? 'Comment'}:**\n${c.body.trim()}`)
          .join('\n\n')
        sections.push(`### Recent Comments\n\n${formattedComments}`)
      }
      const nextTickets = board.tickets.map((item) =>
        item.id === ticket.id
          ? {
              ...item,
              title: issue.title || item.title,
              description: sections.join('\n\n') || item.description,
              externalStatus: issue.status?.name ?? item.externalStatus,
              priority: issue.priority?.name ?? item.priority,
              assignee: issue.assignee?.displayName ?? item.assignee,
              labels: issue.labels ?? item.labels,
              lastSyncedAt: Date.now(),
              updatedAt: Date.now()
            }
          : item
      )
      const saved = await persistProjectBoard({ ...board, tickets: nextTickets })
      toast.success(
        translate('projectKanban.toast.jiraRefreshed', 'Refreshed {{key}} from Jira', {
          key: ticket.externalKey
        })
      )
      return saved
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : translate('projectKanban.toast.jiraRefreshFailed', 'Failed to refresh Jira issue.')
      )
      return board
    }
  }
  if (ticket.source === 'notion') {
    const res = await syncNotionTicketsIntoBoard(board)
    if (res.error) {
      toast.error(res.error)
    } else {
      toast.success(
        translate('projectKanban.toast.notionRefreshed', 'Refreshed ticket from Notion')
      )
    }
    return res.board
  }
  return board
}
