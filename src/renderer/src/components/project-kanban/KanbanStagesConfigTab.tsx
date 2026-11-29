import { useState } from 'react'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import type { KanbanStage } from '../../../../shared/project-kanban/project-kanban-types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useTranslate } from '@/i18n/use-translate'

type KanbanStagesConfigTabProps = {
  stages: readonly KanbanStage[]
  onStagesChange: (updater: (prev: KanbanStage[]) => KanbanStage[]) => void
}

export function KanbanStagesConfigTab({
  stages,
  onStagesChange
}: KanbanStagesConfigTabProps): React.JSX.Element {
  const t = useTranslate()
  const [newStageLabel, setNewStageLabel] = useState('')

  const handleAddStage = (): void => {
    const label = newStageLabel.trim()
    if (!label) {
      return
    }
    const baseId = label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
    const id = stages.some((s) => s.id === baseId)
      ? `${baseId}_${Date.now().toString(36)}`
      : baseId || `stage_${Date.now().toString(36)}`
    onStagesChange((prev) => [...prev, { id, label }])
    setNewStageLabel('')
  }

  const moveStage = (index: number, delta: -1 | 1): void => {
    const target = index + delta
    if (target < 0 || target >= stages.length) {
      return
    }
    onStagesChange((prev) => {
      const next = [...prev]
      const [item] = next.splice(index, 1)
      next.splice(target, 0, item)
      return next
    })
  }

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        {stages.map((stage, index) => (
          <div key={stage.id} className="flex items-center gap-2">
            <Input
              value={stage.label}
              onChange={(event) =>
                onStagesChange((prev) =>
                  prev.map((item) =>
                    item.id === stage.id ? { ...item, label: event.target.value } : item
                  )
                )
              }
              className="flex-1"
            />
            <Button
              type="button"
              variant="ghost-muted"
              size="icon-xs"
              disabled={index === 0}
              onClick={() => moveStage(index, -1)}
              aria-label={t('projectKanban.stages.moveUp', 'Move stage up')}
            >
              <ArrowUp className="size-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost-muted"
              size="icon-xs"
              disabled={index === stages.length - 1}
              onClick={() => moveStage(index, 1)}
              aria-label={t('projectKanban.stages.moveDown', 'Move stage down')}
            >
              <ArrowDown className="size-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost-muted-destructive"
              size="icon-xs"
              disabled={stages.length <= 1}
              onClick={() => onStagesChange((prev) => prev.filter((item) => item.id !== stage.id))}
              aria-label={t('projectKanban.stages.remove', 'Remove stage')}
            >
              <Trash2 className="size-3.5" />
            </Button>
          </div>
        ))}
      </div>

      <div className="flex items-center gap-2 pt-1">
        <Input
          placeholder={t(
            'projectKanban.stages.addPlaceholder',
            'Add stage (e.g. In Review, Staging)...'
          )}
          value={newStageLabel}
          onChange={(event) => setNewStageLabel(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              handleAddStage()
            }
          }}
          className="flex-1"
        />
        <Button type="button" variant="outline" size="sm" onClick={handleAddStage}>
          <Plus className="size-3" />
          {t('projectKanban.stages.add', 'Add')}
        </Button>
      </div>
    </div>
  )
}
