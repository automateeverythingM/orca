import type { JiraIssue } from '../../../../shared/jira/jira-types'
import type { ExternalTicketUpsertInput } from '../../../../shared/project-kanban/project-kanban-board-model'
import { buildJiraEpicsListJql } from '../../../../shared/project-kanban/project-kanban-pull-filters'
import type { ProjectJiraSourceConfig } from '../../../../shared/project-kanban/project-kanban-types'
import { translate } from '@/i18n/i18n'

export type JiraEpicSummary = {
  key: string
  title: string
  status?: string
}

export type JiraEpicBundleResult =
  | {
      ok: true
      epic: ExternalTicketUpsertInput
      children: ExternalTicketUpsertInput[]
    }
  | { ok: false; error: string }

export function mapJiraIssueToCandidate(
  issue: JiraIssue,
  epicOverride?: { key: string; title: string }
): ExternalTicketUpsertInput {
  const isEpic = issue.issueType?.name?.toLowerCase() === 'epic'
  const epicKey = isEpic ? undefined : (epicOverride?.key ?? issue.parent?.key)
  const epicTitle = isEpic ? undefined : (epicOverride?.title ?? issue.parent?.title)
  return {
    source: 'jira',
    externalId: issue.key,
    externalKey: issue.key,
    externalUrl: issue.url,
    externalStatus: issue.status?.name,
    title: issue.title,
    description: issue.description ?? '',
    priority: issue.priority?.name,
    issueType: issue.issueType?.name,
    ...(epicKey ? { epicKey } : {}),
    ...(epicTitle ? { epicTitle } : {}),
    labels: issue.labels ?? [],
    assignee: issue.assignee?.displayName,
    updatedAt: Date.parse(issue.updatedAt) || Date.now()
  }
}

export async function fetchJiraEpicsForProject(
  jira: Pick<ProjectJiraSourceConfig, 'projectKey' | 'siteId'>
): Promise<JiraEpicSummary[]> {
  try {
    const issues = await window.api.jira.searchIssues({
      jql: buildJiraEpicsListJql(jira.projectKey),
      limit: 40,
      ...(jira.siteId ? { siteId: jira.siteId } : {})
    })
    return issues.map((issue) => ({
      key: issue.key,
      title: issue.title,
      status: issue.status?.name
    }))
  } catch {
    return []
  }
}

export async function fetchJiraEpicBundle(
  jira: Pick<ProjectJiraSourceConfig, 'siteId'>,
  rawEpicKey: string
): Promise<JiraEpicBundleResult> {
  const epicKey = rawEpicKey.trim().toUpperCase()
  if (!epicKey) {
    return {
      ok: false,
      error: translate('projectKanban.epic.enterKey', 'Enter or select an Epic key (e.g. ENG-100).')
    }
  }
  const siteOpt = jira.siteId ? { siteId: jira.siteId } : {}
  try {
    const epicIssue = await window.api.jira.getIssue({ key: epicKey, ...siteOpt })
    if (!epicIssue) {
      return {
        ok: false,
        error: translate('projectKanban.epic.notFound', 'Epic {{key}} was not found in Jira.', {
          key: epicKey
        })
      }
    }

    const escaped = epicKey.replaceAll('\\', '\\\\').replaceAll('"', '\\"')
    let childIssues: JiraIssue[] = []
    try {
      childIssues = await window.api.jira.searchIssues({
        jql: `parent = "${escaped}" ORDER BY updated DESC`,
        limit: 50,
        ...siteOpt
      })
    } catch {
      // Fallback for classic Jira Server / Data Center where Epic Link is used.
    }

    if (childIssues.length === 0) {
      try {
        childIssues = await window.api.jira.searchIssues({
          jql: `"Epic Link" = "${escaped}" ORDER BY updated DESC`,
          limit: 50,
          ...siteOpt
        })
      } catch {
        // Ignore if this Jira site has no Epic Link custom field.
      }
    }

    const epic = mapJiraIssueToCandidate(epicIssue)
    const children = childIssues
      .filter((child) => child.key !== epicIssue.key)
      .map((child) =>
        mapJiraIssueToCandidate(child, { key: epicIssue.key, title: epicIssue.title })
      )

    return { ok: true, epic, children }
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : translate('projectKanban.epic.loadFailed', 'Failed to fetch Epic from Jira.')
    }
  }
}

/** Combine an Epic and its child issues into one unified Epic task container with full sub-task context. */
export function buildConsolidatedEpicCandidate(
  epic: ExternalTicketUpsertInput,
  children: readonly ExternalTicketUpsertInput[]
): ExternalTicketUpsertInput {
  if (children.length === 0) {
    return epic
  }
  const checklist = children
    .map((child) => {
      const done = /\b(done|closed|resolved|deployed|released)\b/i.test(child.externalStatus ?? '')
      const status = child.externalStatus ? ` (${child.externalStatus})` : ''
      const assignee = child.assignee ? ` — ${child.assignee}` : ''
      return `- [${done ? 'x' : ' '}] **${child.externalKey}** ${child.title}${status}${assignee}`
    })
    .join('\n')

  const baseDesc = epic.description.trim()
  const description = baseDesc
    ? `${baseDesc}\n\n### Child Issues (${children.length})\n\n${checklist}`
    : `### Child Issues (${children.length})\n\n${checklist}`

  return {
    ...epic,
    description
  }
}
