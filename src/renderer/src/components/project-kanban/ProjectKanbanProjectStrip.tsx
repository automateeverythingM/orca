import { useMemo } from 'react'
import { FolderTree } from 'lucide-react'
import type { DashboardCard } from '../../../../shared/agent-status/presentation/dashboard-snapshot'
import type { KanbanProjectScope } from '../../../../shared/project-kanban/project-kanban-project-scopes'
import type { ProjectKanbanBoard } from '../../../../shared/project-kanban/project-kanban-types'
import { AgentQuestionIcon } from '@/components/agent/status/AgentQuestionIcon'
import { AgentStateDot } from '@/components/agent/status/AgentStateDot'
import { RepoIconGlyph } from '@/components/repo/repo-icon'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'

type ProjectKanbanProjectStripProps = {
  scopes: readonly KanbanProjectScope[]
  selectedScopeId: string | null
  activeWorkspaceScopeId: string | null
  boards: Record<string, ProjectKanbanBoard>
  agentCards: readonly DashboardCard[]
  onSelectScope: (scopeId: string) => void
}

export function ProjectKanbanProjectStrip({
  scopes,
  selectedScopeId,
  activeWorkspaceScopeId,
  boards,
  agentCards,
  onSelectScope
}: ProjectKanbanProjectStripProps): React.JSX.Element | null {
  const t = useTranslate()

  const agentActivityByScope = useMemo(() => {
    const scopeIdByRepo = new Map<string, string>()
    for (const scope of scopes) {
      for (const repoId of scope.memberRepoIds) {
        scopeIdByRepo.set(repoId, scope.id)
      }
    }
    const map = new Map<string, { working: number; attention: number }>()
    for (const card of agentCards) {
      if (card.bucket !== 'working' && card.bucket !== 'attention') {
        continue
      }
      const scopeId = scopeIdByRepo.get(card.repoId)
      if (!scopeId) {
        continue
      }
      const entry = map.get(scopeId) ?? { working: 0, attention: 0 }
      if (card.bucket === 'working') {
        entry.working += 1
      } else {
        entry.attention += 1
      }
      map.set(scopeId, entry)
    }
    return map
  }, [scopes, agentCards])

  if (scopes.length === 0) {
    return null
  }

  return (
    <div
      role="tablist"
      aria-label={t('projectKanban.projects.stripLabel', 'Project boards')}
      className="scrollbar-sleek flex shrink-0 items-center gap-1 overflow-x-auto border-b border-border bg-muted/20 px-3 py-1.5"
    >
      {scopes.map((scope) => {
        const isSelected = scope.id === selectedScopeId
        const isCurrentWorkspace = scope.id === activeWorkspaceScopeId
        const board = boards[scope.id]
        const ticketCount = board?.tickets.length ?? 0
        const activity = agentActivityByScope.get(scope.id)
        const hasSource =
          board?.jiraSource?.enabled === true ||
          (board?.notionSource?.enabled === true && Boolean(board.notionSource.databaseId))

        return (
          <button
            key={scope.id}
            type="button"
            role="tab"
            aria-selected={isSelected}
            onClick={() => onSelectScope(scope.id)}
            className={cn(
              'inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border px-2 text-xs transition-colors',
              'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
              isSelected
                ? 'border-border bg-background font-medium text-foreground shadow-xs'
                : 'border-transparent text-muted-foreground hover:bg-accent/60 hover:text-foreground'
            )}
          >
            {scope.kind === 'group' ? (
              <FolderTree className="size-3.5 shrink-0 text-muted-foreground" />
            ) : (
              <RepoIconGlyph
                repoIcon={scope.repoIcon}
                className="size-3.5 shrink-0"
                iconClassName="size-3.5"
              />
            )}
            <span className="max-w-[150px] truncate">{scope.displayName}</span>

            {isCurrentWorkspace ? (
              <span className="rounded bg-muted px-1 py-px text-3xs font-normal text-muted-foreground">
                {t('projectKanban.projects.activeBadge', 'Active')}
              </span>
            ) : null}

            {activity?.attention ? (
              <AgentQuestionIcon className="size-3 shrink-0" />
            ) : activity?.working ? (
              <AgentStateDot state="working" className="size-1.5 shrink-0" />
            ) : null}

            {ticketCount > 0 || hasSource ? (
              <span
                className={cn(
                  'rounded-full px-1.5 py-px text-3xs tabular-nums',
                  isSelected ? 'bg-muted text-foreground/80' : 'bg-muted/70 text-muted-foreground'
                )}
              >
                {ticketCount}
              </span>
            ) : null}
          </button>
        )
      })}
    </div>
  )
}
