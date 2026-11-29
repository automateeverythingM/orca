import { Loader2, Plus, RefreshCw, Settings2, XIcon } from 'lucide-react'
import type { Repo } from '../../../../shared/repository/repo-types'
import type { ProjectKanbanBoard } from '../../../../shared/project-kanban/project-kanban-types'
import { RepoIconGlyph } from '@/components/repo/repo-icon'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/select'
import { useTranslate } from '@/i18n/use-translate'

type ProjectKanbanHeaderProps = {
  headerLeading?: React.ReactNode
  headerActions?: React.ReactNode
  visibleRepos: readonly Repo[]
  selectedRepo: Repo | null
  board: ProjectKanbanBoard | null
  syncing: boolean
  hasConnectedSources: boolean
  onSelectRepo: (repoId: string) => void
  onSync: () => void
  onOpenSources: () => void
  onOpenCreate: () => void
  onClose?: () => void
}

export function ProjectKanbanHeader({
  headerLeading,
  headerActions,
  visibleRepos,
  selectedRepo,
  board,
  syncing,
  hasConnectedSources,
  onSelectRepo,
  onSync,
  onOpenSources,
  onOpenCreate,
  onClose
}: ProjectKanbanHeaderProps): React.JSX.Element {
  const t = useTranslate()

  return (
    <div className="flex shrink-0 items-center gap-2 border-b border-border px-4 py-2.5">
      {headerLeading ?? (
        <h1 className="text-[13px] font-semibold">{t('projectKanban.title', 'Project Kanban')}</h1>
      )}

      {visibleRepos.length > 0 && selectedRepo ? (
        <Select value={selectedRepo.id} onValueChange={onSelectRepo}>
          <SelectTrigger size="xs" className="w-[210px]">
            <div className="flex min-w-0 items-center gap-1.5">
              <RepoIconGlyph
                repoIcon={selectedRepo.repoIcon}
                className="size-3.5 shrink-0"
                iconClassName="size-3.5"
              />
              <span className="truncate font-medium">{selectedRepo.displayName}</span>
            </div>
          </SelectTrigger>
          <SelectContent>
            {visibleRepos.map((repo) => (
              <SelectItem key={repo.id} value={repo.id}>
                <div className="flex items-center gap-1.5">
                  <RepoIconGlyph
                    repoIcon={repo.repoIcon}
                    className="size-3.5 shrink-0"
                    iconClassName="size-3.5"
                  />
                  <span>{repo.displayName}</span>
                </div>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : null}

      {board ? (
        <span className="text-2xs tabular-nums text-muted-foreground">
          {t('projectKanban.ticketCount', '{{count}} tickets', {
            count: board.tickets.length,
            defaultValue_one: '{{count}} ticket'
          })}
        </span>
      ) : null}

      <div className="ml-auto flex items-center gap-1.5">
        {board ? (
          <>
            <Button type="button" variant="outline" size="xs" disabled={syncing} onClick={onSync}>
              {syncing ? (
                <Loader2 className="size-3 animate-spin" />
              ) : (
                <RefreshCw className="size-3" />
              )}
              {hasConnectedSources
                ? t('projectKanban.action.sync', 'Sync')
                : t('projectKanban.action.connectSources', 'Connect Jira / Notion')}
            </Button>
            <Button type="button" variant="outline" size="xs" onClick={onOpenSources}>
              <Settings2 className="size-3" />
              {t('projectKanban.action.sources', 'Sources')}
            </Button>
            <Button type="button" size="xs" onClick={onOpenCreate}>
              <Plus className="size-3.5" />
              {t('projectKanban.action.ticket', 'Ticket')}
            </Button>
          </>
        ) : null}
        {headerActions}
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            aria-label={t('dashboardPopout.close', 'Close dashboard')}
            className="rounded-sm p-1 text-muted-foreground opacity-70 transition-opacity hover:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <XIcon className="size-4" />
          </button>
        ) : null}
      </div>
    </div>
  )
}
