import { useState } from 'react'
import type {
  KanbanStage,
  KanbanTicket
} from '../../../../shared/project-kanban/project-kanban-types'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useTranslate } from '@/i18n/use-translate'

type CreateTicketDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  repoId: string
  stages: readonly KanbanStage[]
  defaultStageId: string
  onCreate: (ticket: KanbanTicket) => void
}

export function CreateTicketDialog({
  open,
  onOpenChange,
  repoId,
  stages,
  defaultStageId,
  onCreate
}: CreateTicketDialogProps): React.JSX.Element {
  const t = useTranslate()
  const [title, setTitle] = useState('')
  const [stageId, setStageId] = useState(defaultStageId)
  const [priority, setPriority] = useState('')
  const [labelsInput, setLabelsInput] = useState('')
  const [description, setDescription] = useState('')

  const handleOpenChange = (nextOpen: boolean): void => {
    if (nextOpen) {
      setStageId(defaultStageId)
    }
    onOpenChange(nextOpen)
  }

  const handleSubmit = (event: React.FormEvent): void => {
    event.preventDefault()
    const trimmedTitle = title.trim()
    if (!trimmedTitle) {
      return
    }
    const now = Date.now()
    const labels = labelsInput
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
    onCreate({
      id: `manual-${now.toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      repoId,
      stageId: stages.some((s) => s.id === stageId) ? stageId : (stages[0]?.id ?? 'todo'),
      order: 0,
      source: 'manual',
      title: trimmedTitle,
      description: description.trim(),
      contextNotes: '',
      ...(priority.trim() ? { priority: priority.trim() } : {}),
      labels,
      sessions: [],
      createdAt: now,
      updatedAt: now
    })
    setTitle('')
    setPriority('')
    setLabelsInput('')
    setDescription('')
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-[480px]">
        <form onSubmit={handleSubmit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{t('projectKanban.create.title', 'New Task Ticket')}</DialogTitle>
            <DialogDescription>
              {t(
                'projectKanban.create.description',
                'Create a task container on this project board to track progress and group agent sessions.'
              )}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label variant="dialog-field" htmlFor="kanban-new-title">
                {t('projectKanban.create.titleLabel', 'Title')}
              </Label>
              <Input
                id="kanban-new-title"
                autoFocus
                placeholder={t(
                  'projectKanban.create.titlePlaceholder',
                  'e.g. Implement OAuth token refresh'
                )}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label variant="dialog-field" htmlFor="kanban-new-stage">
                  {t('projectKanban.create.stageLabel', 'Stage')}
                </Label>
                <Select value={stageId} onValueChange={setStageId}>
                  <SelectTrigger
                    id="kanban-new-stage"
                    size="sm"
                    density="compact"
                    className="w-full"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {stages.map((stage) => (
                      <SelectItem key={stage.id} value={stage.id}>
                        {stage.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label variant="dialog-field" htmlFor="kanban-new-priority">
                  {t('projectKanban.create.priorityLabel', 'Priority')}
                </Label>
                <Input
                  id="kanban-new-priority"
                  placeholder={t('projectKanban.create.priorityPlaceholder', 'High, Medium, P1...')}
                  value={priority}
                  onChange={(event) => setPriority(event.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label variant="dialog-field" htmlFor="kanban-new-labels">
                {t('projectKanban.create.labelsLabel', 'Labels (comma-separated)')}
              </Label>
              <Input
                id="kanban-new-labels"
                placeholder={t('projectKanban.create.labelsPlaceholder', 'backend, auth, qa')}
                value={labelsInput}
                onChange={(event) => setLabelsInput(event.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label variant="dialog-field" htmlFor="kanban-new-description">
                {t('projectKanban.create.contextLabel', 'Context / Description')}
              </Label>
              <Textarea
                id="kanban-new-description"
                rows={4}
                placeholder={t(
                  'projectKanban.create.contextPlaceholder',
                  'Acceptance criteria, links, technical notes...'
                )}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
              />
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {t('projectKanban.common.cancel', 'Cancel')}
            </Button>
            <Button type="submit" disabled={!title.trim()}>
              {t('projectKanban.create.submit', 'Create Ticket')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
