import { useCallback, useEffect, useMemo, useState } from 'react'
import { Download, Layers, Loader2, Search } from 'lucide-react'
import { toast } from 'sonner'
import {
  inferStageIdFromExternalStatus,
  type ExternalTicketUpsertInput
} from '../../../../shared/project-kanban/project-kanban-board-model'
import { externalTicketKey } from '../../../../shared/project-kanban/project-kanban-pull-filters'
import type { ProjectKanbanBoard } from '../../../../shared/project-kanban/project-kanban-types'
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
import { useTranslate } from '@/i18n/use-translate'
import { ImportTicketCandidateRow } from './ImportTicketCandidateRow'
import {
  buildConsolidatedEpicCandidate,
  fetchJiraEpicBundle,
  fetchJiraEpicsForProject,
  type JiraEpicSummary
} from './project-kanban-epic-actions'
import { importSelectedExternalTickets } from './project-kanban-sync-actions'

type ImportEpicPanelProps = {
  board: ProjectKanbanBoard
  existingExternalKeys: ReadonlySet<string>
  stageLabelById: ReadonlyMap<string, string>
  onOpenJiraSources: () => void
  onClose: () => void
}

export function ImportEpicPanel({
  board,
  existingExternalKeys,
  stageLabelById,
  onOpenJiraSources,
  onClose
}: ImportEpicPanelProps): React.JSX.Element {
  const t = useTranslate()
  const jira = board.jiraSource

  const [epics, setEpics] = useState<JiraEpicSummary[]>([])
  const [loadingEpics, setLoadingEpics] = useState(false)
  const [epicKeyInput, setEpicKeyInput] = useState(jira?.epicKey ?? '')
  const [loadingBundle, setLoadingBundle] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [epic, setEpic] = useState<ExternalTicketUpsertInput | null>(null)
  const [children, setChildren] = useState<ExternalTicketUpsertInput[]>([])
  const [selectedChildIds, setSelectedChildIds] = useState<Set<string>>(() => new Set())
  const [importing, setImporting] = useState(false)

  useEffect(() => {
    if (!jira?.enabled) {
      return
    }
    setLoadingEpics(true)
    void fetchJiraEpicsForProject(jira)
      .then((list) => setEpics(list))
      .finally(() => setLoadingEpics(false))
  }, [jira])

  const loadEpic = useCallback(
    (keyToLoad: string) => {
      if (!jira?.enabled || !keyToLoad.trim()) {
        return
      }
      setLoadingBundle(true)
      setError(null)
      setEpic(null)
      setChildren([])
      setSelectedChildIds(new Set())
      void fetchJiraEpicBundle(jira, keyToLoad)
        .then((res) => {
          if (!res.ok) {
            setError(res.error)
            return
          }
          setEpic(res.epic)
          setChildren(res.children)
          setSelectedChildIds(new Set(res.children.map((c) => c.externalId)))
        })
        .finally(() => setLoadingBundle(false))
    },
    [jira]
  )

  const toggleChild = (id: string): void => {
    setSelectedChildIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  const handleImportAsOneEpic = (): void => {
    if (!epic) {
      return
    }
    setImporting(true)
    const consolidated = buildConsolidatedEpicCandidate(epic, children)
    void importSelectedExternalTickets(board, [consolidated], 'jira')
      .then(() => {
        toast.success(
          t('projectKanban.epic.importedSingle', 'Imported {{key}} as a unified Epic container', {
            key: epic.externalKey
          })
        )
        onClose()
      })
      .finally(() => setImporting(false))
  }

  const handleImportEpicAndChildren = (): void => {
    if (!epic) {
      return
    }
    setImporting(true)
    const chosenChildren = children.filter((child) => selectedChildIds.has(child.externalId))
    const items = [buildConsolidatedEpicCandidate(epic, children), ...chosenChildren]
    void importSelectedExternalTickets(board, items, 'jira')
      .then((res) => {
        toast.success(
          t('projectKanban.import.toastSuccess', 'Imported {{added}} new, updated {{updated}}', {
            added: res.added,
            updated: res.updated
          })
        )
        onClose()
      })
      .finally(() => setImporting(false))
  }

  const statusMap = jira?.statusMap
  const epicSelectedValue = useMemo(
    () =>
      epics.some((item) => item.key === epicKeyInput.trim().toUpperCase())
        ? epicKeyInput.trim().toUpperCase()
        : '__custom__',
    [epics, epicKeyInput]
  )

  if (!jira?.enabled) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border py-10 text-center">
        <p className="text-xs text-muted-foreground">
          {t('projectKanban.import.jiraNotConfigured', 'Jira is not enabled for this project yet.')}
        </p>
        <Button type="button" variant="outline" size="sm" onClick={onOpenJiraSources}>
          {t('projectKanban.empty.connectJira', 'Connect Jira')}
        </Button>
      </div>
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {epics.length > 0 ? (
          <Select
            value={epicSelectedValue}
            onValueChange={(value) => {
              if (value !== '__custom__') {
                setEpicKeyInput(value)
                loadEpic(value)
              }
            }}
          >
            <SelectTrigger size="xs" className="min-w-[220px] flex-1">
              <SelectValue
                placeholder={t('projectKanban.epic.pickPlaceholder', 'Pick a Jira Epic…')}
              />
            </SelectTrigger>
            <SelectContent>
              {epics.map((item) => (
                <SelectItem key={item.key} value={item.key}>
                  <span className="font-mono">{item.key}</span> — {item.title}
                </SelectItem>
              ))}
              <SelectItem value="__custom__">
                {t('projectKanban.epic.enterManually', 'Enter Epic key manually…')}
              </SelectItem>
            </SelectContent>
          </Select>
        ) : null}

        <div className="flex flex-1 items-center gap-1.5">
          <Input
            variant="code"
            value={epicKeyInput}
            onChange={(event) => setEpicKeyInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                loadEpic(epicKeyInput)
              }
            }}
            placeholder={t('projectKanban.epic.keyPlaceholder', 'Epic key (e.g. ENG-100)')}
            className="min-w-[140px] flex-1"
          />
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={loadingBundle || !epicKeyInput.trim()}
            onClick={() => loadEpic(epicKeyInput)}
          >
            {loadingBundle || loadingEpics ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Search className="size-3.5" />
            )}
            {t('projectKanban.epic.load', 'Load Epic')}
          </Button>
        </div>
      </div>

      {error ? <div className="text-xs text-destructive">{error}</div> : null}

      {loadingBundle ? (
        <div className="flex items-center justify-center gap-2 py-12 text-xs text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          {t('projectKanban.epic.loading', 'Loading Epic and child issues…')}
        </div>
      ) : epic ? (
        <>
          <div className="rounded-lg border border-border bg-muted/25 p-3 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">{epic.externalKey}</Badge>
              <Badge variant="secondary">{t('projectKanban.epic.badge', 'Epic')}</Badge>
              {epic.externalStatus ? (
                <Badge variant="referenceLabel">{epic.externalStatus}</Badge>
              ) : null}
              <span className="ml-auto text-2xs text-muted-foreground">
                {t('projectKanban.epic.childCount', '{{count}} child issues', {
                  count: children.length,
                  defaultValue_one: '{{count}} child issue'
                })}
              </span>
            </div>
            <div className="text-sm font-semibold text-foreground">{epic.title}</div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button type="button" size="xs" disabled={importing} onClick={handleImportAsOneEpic}>
                {importing ? (
                  <Loader2 className="size-3 animate-spin" />
                ) : (
                  <Layers className="size-3" />
                )}
                {t('projectKanban.epic.importOneContainer', 'Import as 1 Epic Container')}
              </Button>
              {children.length > 0 ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="xs"
                  disabled={importing}
                  onClick={handleImportEpicAndChildren}
                >
                  <Download className="size-3" />
                  {t(
                    'projectKanban.epic.importWithChildren',
                    'Import Epic + {{count}} Selected Children',
                    { count: selectedChildIds.size }
                  )}
                </Button>
              ) : null}
            </div>
          </div>

          {children.length > 0 ? (
            <div className="scrollbar-sleek min-h-[160px] flex-1 space-y-1 overflow-y-auto rounded-lg border border-border/70 p-2">
              {children.map((child) => {
                const alreadyOnBoard = existingExternalKeys.has(
                  externalTicketKey(child.source, child.externalId)
                )
                const targetStageId = inferStageIdFromExternalStatus(
                  child.externalStatus,
                  board.stages,
                  statusMap
                )
                return (
                  <ImportTicketCandidateRow
                    key={child.externalId}
                    item={child}
                    checked={selectedChildIds.has(child.externalId)}
                    alreadyOnBoard={alreadyOnBoard}
                    targetStageLabel={stageLabelById.get(targetStageId) ?? targetStageId}
                    onToggle={toggleChild}
                  />
                )
              })}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              {t(
                'projectKanban.epic.noChildren',
                'No child issues found under this Epic. You can still import it as a single Epic container and group Coding, Review, QA, and E2E sessions inside it.'
              )}
            </p>
          )}
        </>
      ) : (
        <div className="rounded-lg border border-dashed border-border/80 bg-muted/15 px-4 py-8 text-center text-xs text-muted-foreground">
          {t(
            'projectKanban.epic.emptyHint',
            'Pick a Jira Epic above or enter its key to pull it onto this project board and group Coding, Review, QA, Critique, and E2E sessions around it.'
          )}
        </div>
      )}
    </div>
  )
}
