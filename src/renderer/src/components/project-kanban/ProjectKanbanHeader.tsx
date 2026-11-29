import { Download, Loader2, Plus, RefreshCw, Settings2, XIcon } from 'lucide-react'
import type { KanbanProjectScope } from '../../../../shared/project-kanban/project-kanban-project-scopes'
import type { ProjectKanbanBoard } from '../../../../shared/project-kanban/project-kanban-types'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'

type ProjectKanbanHeaderProps = {
  headerLeading?: React.ReactNode
  headerActions?: React.ReactNode
  selectedScope: KanbanProjectScope | null
  board: ProjectKanbanBoard | null
  syncing: boolean
  hasConnectedSources: boolean
  onImport: () => void
  onSync: () => void
  onOpenSources: () => void
  onOpenCreate: () => void
  onClose?: () => void
}

export function ProjectKanbanHeader({
  headerLeading,
  headerActions,
  selectedScope,
  board,
  syncing,
  hasConnectedSources,
  onImport,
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

      {selectedScope && board ? (
        <span className="truncate text-2xs tabular-nums text-muted-foreground">
          {selectedScope.kind === 'group' && selectedScope.repoCount
            ? t(
                'projectKanban.headerGroupSummary',
                '{{project}} ({{repos}} repos) · {{count}} tickets',
                {
                  project: selectedScope.displayName,
                  repos: selectedScope.repoCount,
                  count: board.tickets.length,
                  defaultValue_one: '{{project}} ({{repos}} repos) · {{count}} ticket'
                }
              )
            : t('projectKanban.headerSummary', '{{project}} · {{count}} tickets', {
                project: selectedScope.displayName,
                count: board.tickets.length,
                defaultValue_one: '{{project}} · {{count}} ticket'
              })}
        </span>
      ) : null}

      <div className="ml-auto flex items-center gap-1.5">
        {board ? (
          <>
            <Button type="button" variant="outline" size="xs" onClick={onImport}>
              <Download className="size-3" />
              {t('projectKanban.action.import', 'Import')}
            </Button>
            {hasConnectedSources ? (
              <Button type="button" variant="outline" size="xs" disabled={syncing} onClick={onSync}>
                {syncing ? (
                  <Loader2 className="size-3 animate-spin" />
                ) : (
                  <RefreshCw className="size-3" />
                )}
                {t('projectKanban.action.sync', 'Sync')}
              </Button>
            ) : null}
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
