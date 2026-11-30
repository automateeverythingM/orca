import {
  TICKET_SESSION_ROLE_LABELS,
  type KanbanTicket,
  type TicketSessionRole
} from './project-kanban-types'

export function sessionRoleDisplayLabel(role: TicketSessionRole, customRoleLabel?: string): string {
  if (role === 'custom') {
    const trimmed = customRoleLabel?.trim()
    return trimmed && trimmed.length > 0 ? trimmed : 'Session'
  }
  return TICKET_SESSION_ROLE_LABELS[role]
}

export type TicketContextFormatOptions = {
  projectName?: string
  stageLabel?: string
  worktreeName?: string
  branchName?: string
  sessionRole?: TicketSessionRole
  customRoleLabel?: string
}

/** Build a clean Markdown context packet for clipboard copy or seeding a new agent session. */
export function formatTicketContextMarkdown(
  ticket: KanbanTicket,
  options: TicketContextFormatOptions = {}
): string {
  const lines: string[] = []
  const keyPrefix = ticket.externalKey ? `[${ticket.externalKey}] ` : ''
  lines.push(`# ${keyPrefix}${ticket.title}`, '')

  const meta: string[] = []
  if (options.projectName) {
    meta.push(`- **Project:** ${options.projectName}`)
  }
  meta.push(
    `- **Source:** ${ticket.source.toUpperCase()}${ticket.externalKey ? ` (${ticket.externalKey})` : ''}`
  )
  if (options.stageLabel) {
    meta.push(
      `- **Stage:** ${options.stageLabel}${ticket.externalStatus ? ` (external: ${ticket.externalStatus})` : ''}`
    )
  } else if (ticket.externalStatus) {
    meta.push(`- **External Status:** ${ticket.externalStatus}`)
  }
  if (ticket.priority) {
    meta.push(`- **Priority:** ${ticket.priority}`)
  }
  if (ticket.issueType) {
    meta.push(`- **Type:** ${ticket.issueType}`)
  }
  if (ticket.epicKey) {
    meta.push(`- **Epic:** ${ticket.epicKey}${ticket.epicTitle ? ` — ${ticket.epicTitle}` : ''}`)
  }
  if (ticket.assignee) {
    meta.push(`- **Assignee:** ${ticket.assignee}`)
  }
  if (ticket.labels.length > 0) {
    meta.push(`- **Labels:** ${ticket.labels.join(', ')}`)
  }
  if (ticket.externalUrl) {
    meta.push(`- **URL:** ${ticket.externalUrl}`)
  }
  if (options.worktreeName || options.branchName) {
    const wt = [options.worktreeName, options.branchName ? `(\`${options.branchName}\`)` : null]
      .filter(Boolean)
      .join(' ')
    meta.push(`- **Workspace:** ${wt}`)
  }
  lines.push(...meta)

  if (ticket.description.trim()) {
    lines.push('', '## Description', '', ticket.description.trim())
  }

  if (ticket.contextNotes.trim()) {
    lines.push('', '## Local Context & Notes', '', ticket.contextNotes.trim())
  }

  if (ticket.sessions.length > 0) {
    lines.push('', '## Related Sessions', '')
    for (const session of ticket.sessions) {
      const role = sessionRoleDisplayLabel(session.role, session.customRoleLabel)
      const agent = session.agentType ? ` · ${session.agentType}` : ''
      lines.push(`- **${role}:** ${session.label}${agent}`)
    }
  }

  return lines.join('\n')
}

const ROLE_PROMPT_DIRECTIVES: Record<TicketSessionRole, string> = {
  coding:
    'Focus on implementing this task cleanly in the codebase. Check existing patterns and verify your changes.',
  review:
    'Perform a thorough code review of the current changes for this task. Look for bugs, regressions, edge cases, and architectural fit.',
  qa: 'Run QA verification for this task: test happy paths, edge cases, error states, and verify all acceptance criteria.',
  critique:
    'Critically evaluate the design, UX, and implementation approach for this task. Call out weaknesses, over-engineering, and concrete improvements.',
  e2e: 'Write and/or run end-to-end verification covering the full user workflow for this task.',
  planning:
    'Analyze the requirements and codebase for this task and propose a concise, actionable implementation plan before editing code.',
  custom: 'Work on this task using the ticket context below.'
}

export function buildSessionLaunchPrompt(
  ticket: KanbanTicket,
  role: TicketSessionRole,
  options: TicketContextFormatOptions = {}
): string {
  const roleLabel = sessionRoleDisplayLabel(role, options.customRoleLabel)
  const directive = ROLE_PROMPT_DIRECTIVES[role]
  const context = formatTicketContextMarkdown(ticket, options)
  return `You are running the **${roleLabel}** session for this task.\n${directive}\n\n---\n\n${context}`
}
