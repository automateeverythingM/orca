import { Search, X } from 'lucide-react'
import type { KanbanEpicOption } from '../../../../shared/project-kanban/project-kanban-pull-filters'
import type {
  KanbanTicketSource,
  ProjectKanbanBoard
} from '../../../../shared/project-kanban/project-kanban-types'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { ShortcutKeyCombo } from '@/components/ui/ShortcutKeyCombo'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'

export type KanbanSourceFilter = 'all' | KanbanTicketSource | 'active_sessions'

type ProjectKanbanToolbarProps = {
  board: ProjectKanbanBoard
  query: string
  onQueryChange: (query: string) => void
  sourceFilter: KanbanSourceFilter
  onSourceFilterChange: (filter: KanbanSourceFilter) => void
  epicOptions: readonly KanbanEpicOption[]
  epicFilter: string | null
  onEpicFilterChange: (epicKey: string | null) => void
  searchInputRef: React.RefObject<HTMLInputElement | null>
  isMac: boolean
}

export function ProjectKanbanToolbar({
  board,
  query,
  onQueryChange,
  sourceFilter,
  onSourceFilterChange,
  epicOptions,
  epicFilter,
  onEpicFilterChange,
  searchInputRef,
  isMac
}: ProjectKanbanToolbarProps): React.JSX.Element {
  const t = useTranslate()

  const filterItems: readonly { id: KanbanSourceFilter; label: string }[] = [
    { id: 'all', label: t('projectKanban.filter.all', 'All') },
    { id: 'jira', label: t('projectKanban.filter.jira', 'Jira') },
    { id: 'notion', label: t('projectKanban.filter.notion', 'Notion') },
    { id: 'manual', label: t('projectKanban.filter.manual', 'Manual') },
    { id: 'active_sessions', label: t('projectKanban.filter.activeAgents', 'Active Agents') }
  ]

  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border px-3 py-2">
      <div className="flex h-7 min-w-[200px] flex-1 items-center gap-1.5 rounded-md border border-input bg-muted/55 px-2">
        <Search className="size-3.5 shrink-0 text-muted-foreground" />
        <Input
          ref={searchInputRef}
          surface="embedded"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder={t(
            'projectKanban.search.placeholder',
            'Search tickets, keys, notes, or sessions…'
          )}
          className="min-w-0 flex-1"
        />
        {query ? (
          <Button
            type="button"
            variant="ghost-muted"
            size="icon-xs"
            onClick={() => onQueryChange('')}
            aria-label={t('projectKanban.search.clear', 'Clear search')}
          >
            <X className="size-3" />
          </Button>
        ) : (
          <ShortcutKeyCombo keys={[isMac ? '⌘' : 'Ctrl', 'K']} />
        )}
      </div>

      <div className="flex items-center gap-1">
        {filterItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onSourceFilterChange(item.id)}
            className={cn(
              'rounded-full border px-2 py-0.5 text-2xs transition-colors',
              sourceFilter === item.id
                ? 'border-foreground/30 bg-accent font-medium text-foreground'
                : 'border-transparent text-muted-foreground hover:bg-accent/50 hover:text-foreground'
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {epicOptions.length > 0 ? (
        <div className="w-[180px] shrink-0">
          <Select
            value={epicFilter ?? '__all__'}
            onValueChange={(value) => onEpicFilterChange(value === '__all__' ? null : value)}
          >
            <SelectTrigger size="xs" className="w-full">
              <SelectValue placeholder={t('projectKanban.filter.allEpics', 'All Epics')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">
                {t('projectKanban.filter.allEpics', 'All Epics')}
              </SelectItem>
              {epicOptions.map((item) => (
                <SelectItem key={item.key} value={item.key}>
                  <span className="font-mono">{item.key}</span> · {item.title} ({item.ticketCount})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : null}

      {board.jiraSource?.enabled ? (
        <Badge variant="referenceLabel">
          {t('projectKanban.badge.jira', 'Jira: {{target}}', {
            target:
              board.jiraSource.pullScope === 'epic' && board.jiraSource.epicKey
                ? board.jiraSource.epicKey
                : board.jiraSource.projectKey || 'JQL'
          })}
        </Badge>
      ) : null}
      {board.notionSource?.enabled && board.notionSource.databaseId ? (
        <Badge variant="referenceLabel">
          {t('projectKanban.badge.notion', 'Notion: {{target}}', {
            target:
              board.notionSource.databaseTitle || t('projectKanban.badge.database', 'Database')
          })}
        </Badge>
      ) : null}
    </div>
  )
}
