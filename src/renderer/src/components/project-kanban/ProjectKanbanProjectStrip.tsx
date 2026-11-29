import { useMemo } from 'react'
import type { DashboardCard } from '../../../../shared/agent-status/presentation/dashboard-snapshot'
import type { ProjectKanbanBoard } from '../../../../shared/project-kanban/project-kanban-types'
import type { Repo } from '../../../../shared/repository/repo-types'
import { AgentQuestionIcon } from '@/components/agent/status/AgentQuestionIcon'
import { AgentStateDot } from '@/components/agent/status/AgentStateDot'
import { RepoIconGlyph } from '@/components/repo/repo-icon'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'

type ProjectKanbanProjectStripProps = {
  repos: readonly Repo[]
  selectedRepoId: string | null
  activeWorkspaceRepoId: string | null
  boards: Record<string, ProjectKanbanBoard>
  agentCards: readonly DashboardCard[]
  onSelectRepo: (repoId: string) => void
}

export function ProjectKanbanProjectStrip({
  repos,
  selectedRepoId,
  activeWorkspaceRepoId,
  boards,
  agentCards,
  onSelectRepo
}: ProjectKanbanProjectStripProps): React.JSX.Element | null {
  const t = useTranslate()

  const agentActivityByRepo = useMemo(() => {
    const map = new Map<string, { working: number; attention: number }>()
    for (const card of agentCards) {
      if (card.bucket !== 'working' && card.bucket !== 'attention') {
        continue
      }
      const entry = map.get(card.repoId) ?? { working: 0, attention: 0 }
      if (card.bucket === 'working') {
        entry.working += 1
      } else {
        entry.attention += 1
      }
      map.set(card.repoId, entry)
    }
    return map
  }, [agentCards])

  if (repos.length === 0) {
    return null
  }

  return (
    <div
      role="tablist"
      aria-label={t('projectKanban.projects.stripLabel', 'Project boards')}
      className="scrollbar-sleek flex shrink-0 items-center gap-1 overflow-x-auto border-b border-border bg-muted/20 px-3 py-1.5"
    >
      {repos.map((repo) => {
        const isSelected = repo.id === selectedRepoId
        const isCurrentWorkspace = repo.id === activeWorkspaceRepoId
        const board = boards[repo.id]
        const ticketCount = board?.tickets.length ?? 0
        const activity = agentActivityByRepo.get(repo.id)
        const hasSource =
          board?.jiraSource?.enabled === true ||
          (board?.notionSource?.enabled === true && Boolean(board.notionSource.databaseId))

        return (
          <button
            key={repo.id}
            type="button"
            role="tab"
            aria-selected={isSelected}
            onClick={() => onSelectRepo(repo.id)}
            className={cn(
              'inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border px-2 text-xs transition-colors',
              'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
              isSelected
                ? 'border-border bg-background font-medium text-foreground shadow-xs'
                : 'border-transparent text-muted-foreground hover:bg-accent/60 hover:text-foreground'
            )}
          >
            <RepoIconGlyph
              repoIcon={repo.repoIcon}
              className="size-3.5 shrink-0"
              iconClassName="size-3.5"
            />
            <span className="max-w-[140px] truncate">{repo.displayName}</span>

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
