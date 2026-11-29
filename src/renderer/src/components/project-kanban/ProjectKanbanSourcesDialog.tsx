import { Check, Loader2, RefreshCw } from 'lucide-react'
import type { ProjectKanbanBoard } from '../../../../shared/project-kanban/project-kanban-types'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useTranslate } from '@/i18n/use-translate'
import { JiraSourceConfigTab } from './JiraSourceConfigTab'
import { KanbanStagesConfigTab } from './KanbanStagesConfigTab'
import { NotionSourceConfigTab } from './NotionSourceConfigTab'
import { useProjectKanbanSourcesForm } from './use-project-kanban-sources-form'

type ProjectKanbanSourcesDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  board: ProjectKanbanBoard
  projectName: string
  defaultJiraProjectKey?: string
  initialTab?: 'jira' | 'notion' | 'stages'
  onSaveBoard: (board: ProjectKanbanBoard) => Promise<ProjectKanbanBoard>
  onSyncAfterSave?: (board: ProjectKanbanBoard) => Promise<void>
}

function ProjectKanbanSourcesDialogBody({
  board,
  projectName,
  defaultJiraProjectKey,
  initialTab,
  onSaveBoard,
  onSyncAfterSave,
  onClose
}: Omit<ProjectKanbanSourcesDialogProps, 'open' | 'onOpenChange' | 'initialTab'> & {
  initialTab: 'jira' | 'notion' | 'stages'
  onClose: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const form = useProjectKanbanSourcesForm({
    board,
    defaultJiraProjectKey,
    initialTab,
    onSaveBoard,
    onSyncAfterSave,
    onClose
  })

  return (
    <DialogContent className="sm:max-w-[580px]">
      <DialogHeader>
        <DialogTitle>
          {t('projectKanban.sources.title', 'Sources & Stages · {{project}}', {
            project: projectName
          })}
        </DialogTitle>
        <DialogDescription>
          {t(
            'projectKanban.sources.description',
            'Configure per-project Jira/Notion pull rules or customize progress stages.'
          )}
        </DialogDescription>
      </DialogHeader>

      <Tabs
        value={form.activeTab}
        onValueChange={(value) => {
          if (value === 'jira' || value === 'notion' || value === 'stages') {
            form.setActiveTab(value)
          }
        }}
      >
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="jira">
            {t('projectKanban.sources.tabJira', 'Jira')}
            {form.jira.jiraEnabled ? <Check className="ml-1.5 size-3" /> : null}
          </TabsTrigger>
          <TabsTrigger value="notion">
            {t('projectKanban.sources.tabNotion', 'Notion')}
            {form.notion.notionEnabled ? <Check className="ml-1.5 size-3" /> : null}
          </TabsTrigger>
          <TabsTrigger value="stages">
            {t('projectKanban.sources.tabStages', 'Stages ({{count}})', {
              count: form.stages.length
            })}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="jira">
          <JiraSourceConfigTab {...form.jira} />
        </TabsContent>

        <TabsContent value="notion">
          <NotionSourceConfigTab {...form.notion} />
        </TabsContent>

        <TabsContent value="stages">
          <KanbanStagesConfigTab stages={form.stages} onStagesChange={form.setStages} />
        </TabsContent>
      </Tabs>

      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onClose}>
          {t('projectKanban.common.cancel', 'Cancel')}
        </Button>
        <Button
          type="button"
          variant="secondary"
          disabled={form.saving}
          onClick={() => form.handleSave(false)}
        >
          {t('projectKanban.common.save', 'Save')}
        </Button>
        <Button type="button" disabled={form.saving} onClick={() => form.handleSave(true)}>
          {form.saving ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <RefreshCw className="size-3.5" />
          )}
          {t('projectKanban.sources.saveAndSync', 'Save & Sync')}
        </Button>
      </DialogFooter>
    </DialogContent>
  )
}

export function ProjectKanbanSourcesDialog({
  open,
  onOpenChange,
  board,
  projectName,
  defaultJiraProjectKey,
  initialTab = 'jira',
  onSaveBoard,
  onSyncAfterSave
}: ProjectKanbanSourcesDialogProps): React.JSX.Element {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? (
        <ProjectKanbanSourcesDialogBody
          key={`${board.repoId}:${initialTab}`}
          board={board}
          projectName={projectName}
          defaultJiraProjectKey={defaultJiraProjectKey}
          initialTab={initialTab}
          onSaveBoard={onSaveBoard}
          onSyncAfterSave={onSyncAfterSave}
          onClose={() => onOpenChange(false)}
        />
      ) : null}
    </Dialog>
  )
}
