import { useState } from 'react'
import {
  DEFAULT_KANBAN_STAGES,
  type KanbanStage,
  type ProjectKanbanBoard
} from '../../../../shared/project-kanban/project-kanban-types'
import { useJiraSourceForm } from './use-jira-source-form'
import { useNotionSourceForm } from './use-notion-source-form'

export function useProjectKanbanSourcesForm(args: {
  board: ProjectKanbanBoard
  defaultJiraProjectKey?: string
  initialTab: 'jira' | 'notion' | 'stages'
  onSaveBoard: (board: ProjectKanbanBoard) => Promise<ProjectKanbanBoard>
  onSyncAfterSave?: (board: ProjectKanbanBoard) => Promise<void>
  onClose: () => void
}) {
  const { board, defaultJiraProjectKey, initialTab, onSaveBoard, onSyncAfterSave, onClose } = args
  const [activeTab, setActiveTab] = useState<'jira' | 'notion' | 'stages'>(initialTab)
  const [stages, setStages] = useState<KanbanStage[]>(() => board.stages.map((s) => ({ ...s })))
  const [saving, setSaving] = useState(false)

  const jiraForm = useJiraSourceForm(board, defaultJiraProjectKey)
  const notionForm = useNotionSourceForm(board)

  const handleSave = (andSync: boolean): void => {
    setSaving(true)
    const normalizedStages =
      stages.filter((s) => s.label.trim()).length > 0
        ? stages.map((s) => ({ ...s, label: s.label.trim() }))
        : DEFAULT_KANBAN_STAGES.map((s) => ({ ...s }))

    const validIds = new Set(normalizedStages.map((s) => s.id))
    const fallbackStageId = normalizedStages[0].id
    const normalizedTickets = board.tickets.map((ticket) =>
      validIds.has(ticket.stageId) ? ticket : { ...ticket, stageId: fallbackStageId }
    )

    void onSaveBoard({
      ...board,
      stages: normalizedStages,
      tickets: normalizedTickets,
      jiraSource: jiraForm.buildConfig(),
      notionSource: notionForm.buildConfig(),
      updatedAt: Date.now()
    })
      .then(async (saved) => {
        onClose()
        if (andSync && onSyncAfterSave) {
          await onSyncAfterSave(saved)
        }
      })
      .finally(() => setSaving(false))
  }

  return {
    activeTab,
    setActiveTab,
    jira: jiraForm.props,
    notion: notionForm.props,
    stages,
    setStages,
    saving,
    handleSave
  }
}
