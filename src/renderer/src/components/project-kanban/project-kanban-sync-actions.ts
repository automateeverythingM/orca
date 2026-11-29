import { toast } from 'sonner'
import {
  mergePulledExternalTickets,
  type ExternalTicketUpsertInput
} from '../../../../shared/project-kanban/project-kanban-board-model'
import {
  buildJiraPullJql,
  filterNotionPulledTickets
} from '../../../../shared/project-kanban/project-kanban-pull-filters'
import type {
  ProjectJiraSourceConfig,
  ProjectKanbanBoard,
  ProjectNotionSourceConfig
} from '../../../../shared/project-kanban/project-kanban-types'
import { translate } from '@/i18n/i18n'
import { persistProjectBoard } from './use-project-kanban-store'

export type ExternalTicketCandidatesResult =
  | {
      ok: true
      candidates: ExternalTicketUpsertInput[]
      querySummary?: string
      notionMeta?: {
        databaseTitle: string
        statusProperty?: string
        statusPropertyType?: 'status' | 'select'
        statusOptions: string[]
      }
    }
  | { ok: false; error: string }

export async function fetchJiraCandidates(
  jira: ProjectJiraSourceConfig
): Promise<ExternalTicketCandidatesResult> {
  const jql = buildJiraPullJql(jira)
  try {
    const issues = await window.api.jira.searchIssues({
      jql,
      limit: 50,
      ...(jira.siteId ? { siteId: jira.siteId } : {})
    })
    return {
      ok: true,
      querySummary: jql,
      candidates: issues.map((issue) => ({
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
    }
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : translate('projectKanban.toast.jiraSyncFailed', 'Jira sync failed.')
    }
  }
}

export async function fetchNotionCandidates(
  notion: ProjectNotionSourceConfig,
  applyProjectFilters = true
): Promise<ExternalTicketCandidatesResult> {
  if (!notion.databaseId.trim()) {
    return {
      ok: false,
      error: translate('projectKanban.toast.notionNoDatabase', 'Select a Notion database first.')
    }
  }
  if (!window.api.projectKanban) {
    return {
      ok: false,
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
    return { ok: false, error: result.error }
  }
  const rows = applyProjectFilters
    ? filterNotionPulledTickets(result.tickets, notion)
    : result.tickets
  return {
    ok: true,
    notionMeta: {
      databaseTitle: result.databaseTitle,
      statusProperty: result.statusProperty,
      statusPropertyType: result.statusPropertyType,
      statusOptions: result.statusOptions
    },
    candidates: rows.map((ticket) => ({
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
  }
}

export async function importSelectedExternalTickets(
  board: ProjectKanbanBoard,
  selected: readonly ExternalTicketUpsertInput[],
  source: 'jira' | 'notion'
): Promise<{ board: ProjectKanbanBoard; added: number; updated: number }> {
  const statusMap = source === 'jira' ? board.jiraSource?.statusMap : board.notionSource?.statusMap
  const merged = mergePulledExternalTickets(board, selected, statusMap, Date.now(), {
    respectDismissed: false
  })
  const saved = await persistProjectBoard(merged.board)
  return { board: saved, added: merged.added, updated: merged.updated }
}

export async function syncJiraTicketsIntoBoard(
  board: ProjectKanbanBoard
): Promise<{ board: ProjectKanbanBoard; added: number; updated: number; error?: string }> {
  const jira = board.jiraSource
  if (!jira?.enabled) {
    return { board, added: 0, updated: 0 }
  }
  const res = await fetchJiraCandidates(jira)
  if (!res.ok) {
    return { board, added: 0, updated: 0, error: res.error }
  }
  const now = Date.now()
  const merged = mergePulledExternalTickets(board, res.candidates, jira.statusMap, now, {
    respectDismissed: true
  })
  const saved = await persistProjectBoard({
    ...merged.board,
    jiraSource: { ...jira, lastSyncedAt: now }
  })
  return { board: saved, added: merged.added, updated: merged.updated }
}

export async function syncNotionTicketsIntoBoard(
  board: ProjectKanbanBoard
): Promise<{ board: ProjectKanbanBoard; added: number; updated: number; error?: string }> {
  const notion = board.notionSource
  if (!notion?.enabled || !notion.databaseId.trim()) {
    return { board, added: 0, updated: 0 }
  }
  const res = await fetchNotionCandidates(notion, true)
  if (!res.ok) {
    return { board, added: 0, updated: 0, error: res.error }
  }
  const now = Date.now()
  const merged = mergePulledExternalTickets(board, res.candidates, notion.statusMap, now, {
    respectDismissed: true
  })
  const saved = await persistProjectBoard({
    ...merged.board,
    notionSource: {
      ...notion,
      databaseTitle: res.notionMeta?.databaseTitle || notion.databaseTitle,
      statusProperty: res.notionMeta?.statusProperty ?? notion.statusProperty,
      statusPropertyType: res.notionMeta?.statusPropertyType ?? notion.statusPropertyType,
      availableStatuses:
        res.notionMeta && res.notionMeta.statusOptions.length > 0
          ? res.notionMeta.statusOptions
          : notion.availableStatuses,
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
      const saved = await persistProjectBoard({
        ...board,
        tickets: board.tickets.map((item) =>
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
      })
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
