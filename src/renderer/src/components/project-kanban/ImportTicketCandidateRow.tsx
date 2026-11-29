import { ArrowRight, Check } from 'lucide-react'
import type { ExternalTicketUpsertInput } from '../../../../shared/project-kanban/project-kanban-board-model'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'

type ImportTicketCandidateRowProps = {
  item: ExternalTicketUpsertInput
  checked: boolean
  alreadyOnBoard: boolean
  targetStageLabel: string
  onToggle: (externalId: string) => void
}

export function ImportTicketCandidateRow({
  item,
  checked,
  alreadyOnBoard,
  targetStageLabel,
  onToggle
}: ImportTicketCandidateRowProps): React.JSX.Element {
  const t = useTranslate()

  return (
    <label
      className={cn(
        'flex cursor-pointer items-start gap-2.5 rounded-md border px-2.5 py-2 transition-colors',
        checked ? 'border-foreground/25 bg-accent/55' : 'border-transparent hover:bg-accent/35'
      )}
    >
      <Checkbox
        checked={checked}
        onCheckedChange={() => onToggle(item.externalId)}
        className="mt-0.5"
      />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-mono text-2xs font-medium text-foreground">{item.externalKey}</span>
          <span className="truncate text-xs font-medium text-foreground">{item.title}</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-3xs text-muted-foreground">
          {item.externalStatus ? (
            <Badge variant="referenceLabel">{item.externalStatus}</Badge>
          ) : null}
          <ArrowRight className="size-2.5" />
          <span>{targetStageLabel}</span>
          {item.assignee ? <span>· {item.assignee}</span> : null}
          {alreadyOnBoard ? (
            <span className="inline-flex items-center gap-0.5 text-foreground/70">
              <Check className="size-2.5" />
              {t('projectKanban.import.onBoard', 'On board')}
            </span>
          ) : null}
        </div>
      </div>
    </label>
  )
}
