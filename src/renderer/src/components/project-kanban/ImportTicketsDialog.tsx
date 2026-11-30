import { useMemo, useState } from 'react'
import { Settings2 } from 'lucide-react'
import { externalTicketKey } from '../../../../shared/project-kanban/project-kanban-pull-filters'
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
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useTranslate } from '@/i18n/use-translate'
import { ImportEpicPanel } from './ImportEpicPanel'
import { ImportTicketListPanel } from './ImportTicketListPanel'

type ImportSource = 'epic' | 'jira' | 'notion'

type ImportTicketsDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  board: ProjectKanbanBoard
  projectName: string
  onOpenSources: (tab: 'jira' | 'notion') => void
}

function ImportTicketsDialogBody({
  board,
  projectName,
  onOpenSources,
  onClose
}: Omit<ImportTicketsDialogProps, 'open' | 'onOpenChange'> & {
  onClose: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const jiraConfigured = board.jiraSource?.enabled === true
  const notionConfigured =
    board.notionSource?.enabled === true && Boolean(board.notionSource.databaseId)

  const [source, setSource] = useState<ImportSource>(() =>
    jiraConfigured ? 'epic' : notionConfigured ? 'notion' : 'epic'
  )

  const existingExternalKeys = useMemo(() => {
    const set = new Set<string>()
    for (const ticket of board.tickets) {
      if (ticket.externalId && (ticket.source === 'jira' || ticket.source === 'notion')) {
        set.add(externalTicketKey(ticket.source, ticket.externalId))
      }
    }
    return set
  }, [board.tickets])

  const stageLabelById = useMemo(
    () => new Map(board.stages.map((s) => [s.id, s.label])),
    [board.stages]
  )

  const handleTabChange = (next: string): void => {
    if (next === 'epic' || next === 'jira' || next === 'notion') {
      setSource(next)
    }
  }

  return (
    <DialogContent className="flex max-h-[84vh] flex-col overflow-hidden sm:max-w-[680px]">
      <DialogHeader>
        <DialogTitle>
          {t('projectKanban.import.title', 'Import Tickets · {{project}}', {
            project: projectName
          })}
        </DialogTitle>
        <DialogDescription>
          {t(
            'projectKanban.import.description',
            'Preview matching tickets from Jira or Notion and choose which ones to add to this project board.'
          )}
        </DialogDescription>
      </DialogHeader>

      <div className="flex items-center gap-2">
        <Tabs value={source} onValueChange={handleTabChange}>
          <TabsList>
            <TabsTrigger value="epic">{t('projectKanban.import.tabEpic', 'Pull Epic')}</TabsTrigger>
            <TabsTrigger value="jira">{t('projectKanban.sources.tabJira', 'Jira')}</TabsTrigger>
            <TabsTrigger value="notion">
              {t('projectKanban.sources.tabNotion', 'Notion')}
            </TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="ml-auto flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => {
              onClose()
              onOpenSources(source === 'notion' ? 'notion' : 'jira')
            }}
          >
            <Settings2 className="size-3" />
            {t('projectKanban.import.editFilters', 'Filter Rules')}
          </Button>
        </div>
      </div>

      {source === 'epic' ? (
        <>
          <ImportEpicPanel
            board={board}
            existingExternalKeys={existingExternalKeys}
            stageLabelById={stageLabelById}
            onOpenJiraSources={() => {
              onClose()
              onOpenSources('jira')
            }}
            onClose={onClose}
          />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              {t('projectKanban.common.close', 'Close')}
            </Button>
          </DialogFooter>
        </>
      ) : (
        <ImportTicketListPanel
          key={source}
          source={source}
          board={board}
          existingExternalKeys={existingExternalKeys}
          stageLabelById={stageLabelById}
          onOpenSources={onOpenSources}
          onClose={onClose}
        />
      )}
    </DialogContent>
  )
}

export function ImportTicketsDialog({
  open,
  onOpenChange,
  board,
  projectName,
  onOpenSources
}: ImportTicketsDialogProps): React.JSX.Element {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? (
        <ImportTicketsDialogBody
          key={board.repoId}
          board={board}
          projectName={projectName}
          onOpenSources={onOpenSources}
          onClose={() => onOpenChange(false)}
        />
      ) : null}
    </Dialog>
  )
}
