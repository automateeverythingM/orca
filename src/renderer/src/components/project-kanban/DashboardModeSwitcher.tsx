import { Bot, KanbanSquare } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'

export type DashboardViewMode = 'agents' | 'kanban'

const MODE_STORAGE_KEY = 'orca.dashboard.viewMode'

export function readSavedDashboardViewMode(): DashboardViewMode {
  try {
    const value = window.localStorage.getItem(MODE_STORAGE_KEY)
    if (value === 'kanban' || value === 'agents') {
      return value
    }
  } catch {
    // Ignore storage read errors.
  }
  return 'agents'
}

export function saveDashboardViewMode(mode: DashboardViewMode): void {
  try {
    window.localStorage.setItem(MODE_STORAGE_KEY, mode)
  } catch {
    // Ignore storage write errors.
  }
}

type DashboardModeSwitcherProps = {
  mode: DashboardViewMode
  onChange: (mode: DashboardViewMode) => void
  agentCount: number
}

export function DashboardModeSwitcher({
  mode,
  onChange,
  agentCount
}: DashboardModeSwitcherProps): React.JSX.Element {
  const t = useTranslate()

  return (
    <div
      role="tablist"
      aria-label={t('projectKanban.switcher.label', 'Dashboard view')}
      className="inline-flex items-center rounded-md border border-border/70 bg-muted/45 p-0.5"
    >
      <button
        type="button"
        role="tab"
        aria-selected={mode === 'agents'}
        onClick={() => onChange('agents')}
        className={cn(
          'inline-flex h-6 items-center gap-1.5 rounded-[5px] px-2 text-xs font-medium transition-colors',
          mode === 'agents'
            ? 'bg-background text-foreground shadow-xs'
            : 'text-muted-foreground hover:text-foreground'
        )}
      >
        <Bot className="size-3.5" />
        {t('projectKanban.switcher.agents', 'Agents')}
        <span className="text-3xs tabular-nums text-muted-foreground">{agentCount}</span>
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={mode === 'kanban'}
        onClick={() => onChange('kanban')}
        className={cn(
          'inline-flex h-6 items-center gap-1.5 rounded-[5px] px-2 text-xs font-medium transition-colors',
          mode === 'kanban'
            ? 'bg-background text-foreground shadow-xs'
            : 'text-muted-foreground hover:text-foreground'
        )}
      >
        <KanbanSquare className="size-3.5" />
        {t('projectKanban.switcher.kanban', 'Kanban')}
      </button>
    </div>
  )
}
