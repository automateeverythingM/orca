import { useCallback, useEffect, useMemo, useState } from 'react'
import { Download, Loader2, RefreshCw, Search } from 'lucide-react'
import { toast } from 'sonner'
import {
  inferStageIdFromExternalStatus,
  type ExternalTicketUpsertInput
} from '../../../../shared/project-kanban/project-kanban-board-model'
import { externalTicketKey } from '../../../../shared/project-kanban/project-kanban-pull-filters'
import type { ProjectKanbanBoard } from '../../../../shared/project-kanban/project-kanban-types'
import { Button } from '@/components/ui/button'
import { DialogFooter } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { ImportTicketCandidateRow } from './ImportTicketCandidateRow'
import {
  fetchJiraCandidates,
  fetchNotionCandidates,
  importSelectedExternalTickets
} from './project-kanban-sync-actions'

type ImportTicketListPanelProps = {
  source: 'jira' | 'notion'
  board: ProjectKanbanBoard
  existingExternalKeys: ReadonlySet<string>
  stageLabelById: ReadonlyMap<string, string>
  onOpenSources: (tab: 'jira' | 'notion') => void
  onClose: () => void
}

export function ImportTicketListPanel({
  source,
  board,
  existingExternalKeys,
  stageLabelById,
  onOpenSources,
  onClose
}: ImportTicketListPanelProps): React.JSX.Element {
  const t = useTranslate()
  const isSourceConfigured =
    source === 'jira'
      ? board.jiraSource?.enabled === true
      : board.notionSource?.enabled === true && Boolean(board.notionSource.databaseId)

  const [candidates, setCandidates] = useState<ExternalTicketUpsertInput[]>([])
  const [querySummary, setQuerySummary] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const [importing, setImporting] = useState(false)

  const loadCandidates = useCallback(async () => {
    setLoading(true)
    setError(null)
    setCandidates([])
    setQuerySummary(null)
    setSelectedIds(new Set())
    const run = async (): Promise<void> => {
      if (source === 'jira') {
        if (!board.jiraSource?.enabled) {
          return
        }
        const res = await fetchJiraCandidates(board.jiraSource)
        if (!res.ok) {
          setError(res.error)
          return
        }
        setCandidates(res.candidates)
        setQuerySummary(res.querySummary ?? null)
        return
      }
      if (!board.notionSource?.enabled || !board.notionSource.databaseId) {
        return
      }
      const res = await fetchNotionCandidates(board.notionSource, true)
      if (!res.ok) {
        setError(res.error)
        return
      }
      setCandidates(res.candidates)
      setQuerySummary(res.notionMeta?.databaseTitle ?? board.notionSource.databaseTitle ?? null)
    }
    await run().finally(() => setLoading(false))
  }, [board.jiraSource, board.notionSource, source])

  useEffect(() => {
    void loadCandidates()
  }, [loadCandidates])

  const filteredCandidates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) {
      return candidates
    }
    return candidates.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.externalKey.toLowerCase().includes(q) ||
        (item.externalStatus?.toLowerCase().includes(q) ?? false) ||
        (item.assignee?.toLowerCase().includes(q) ?? false) ||
        item.labels.some((l) => l.toLowerCase().includes(q))
    )
  }, [candidates, searchQuery])

  const toggleId = (id: string): void => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  const selectAllNew = (): void => {
    const next = new Set<string>()
    for (const item of filteredCandidates) {
      if (!existingExternalKeys.has(externalTicketKey(item.source, item.externalId))) {
        next.add(item.externalId)
      }
    }
    setSelectedIds(next)
  }

  const handleImport = (): void => {
    const chosen = candidates.filter((item) => selectedIds.has(item.externalId))
    if (chosen.length === 0) {
      return
    }
    setImporting(true)
    void importSelectedExternalTickets(board, chosen, source)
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

  const statusMap = source === 'jira' ? board.jiraSource?.statusMap : board.notionSource?.statusMap

  return (
    <>
      {querySummary ? (
        <div className="truncate rounded-md border border-border/60 bg-muted/35 px-2.5 py-1 font-mono text-3xs text-muted-foreground">
          {querySummary}
        </div>
      ) : null}

      {!isSourceConfigured ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border py-10 text-center">
          <p className="text-xs text-muted-foreground">
            {source === 'jira'
              ? t(
                  'projectKanban.import.jiraNotConfigured',
                  'Jira is not enabled for this project yet.'
                )
              : t(
                  'projectKanban.import.notionNotConfigured',
                  'Notion is not enabled for this project yet.'
                )}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              onClose()
              onOpenSources(source)
            }}
          >
            {source === 'jira'
              ? t('projectKanban.empty.connectJira', 'Connect Jira')
              : t('projectKanban.empty.connectNotion', 'Connect Notion')}
          </Button>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2">
            <div className="flex h-7 flex-1 items-center gap-1.5 rounded-md border border-input bg-muted/45 px-2">
              <Search className="size-3.5 shrink-0 text-muted-foreground" />
              <Input
                surface="embedded"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder={t(
                  'projectKanban.import.searchPlaceholder',
                  'Filter by key, title, status, or assignee…'
                )}
                className="min-w-0 flex-1"
              />
            </div>
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={loading}
              onClick={() => void loadCandidates()}
            >
              <RefreshCw className={cn('size-3', loading && 'animate-spin')} />
              {t('projectKanban.detail.refresh', 'Refresh')}
            </Button>
            <Button
              type="button"
              variant="ghost-muted"
              size="xs"
              onClick={selectAllNew}
              disabled={loading || filteredCandidates.length === 0}
            >
              {t('projectKanban.import.selectAllNew', 'Select new')}
            </Button>
            {selectedIds.size > 0 ? (
              <Button
                type="button"
                variant="ghost-muted"
                size="xs"
                onClick={() => setSelectedIds(new Set())}
              >
                {t('projectKanban.import.clearSelection', 'Clear')}
              </Button>
            ) : null}
          </div>

          <div className="scrollbar-sleek min-h-[220px] flex-1 space-y-1 overflow-y-auto rounded-lg border border-border/70 p-2">
            {loading ? (
              <div className="flex items-center justify-center gap-2 py-12 text-xs text-muted-foreground">
                <Loader2 className="size-4 animate-spin" />
                {t('projectKanban.import.loading', 'Fetching tickets…')}
              </div>
            ) : error ? (
              <div className="p-4 text-xs text-destructive">{error}</div>
            ) : filteredCandidates.length === 0 ? (
              <div className="py-12 text-center text-xs text-muted-foreground">
                {t(
                  'projectKanban.import.empty',
                  'No tickets match the current project filter rules.'
                )}
              </div>
            ) : (
              filteredCandidates.map((item) => {
                const alreadyOnBoard = existingExternalKeys.has(
                  externalTicketKey(item.source, item.externalId)
                )
                const checked = selectedIds.has(item.externalId)
                const targetStageId = inferStageIdFromExternalStatus(
                  item.externalStatus,
                  board.stages,
                  statusMap
                )
                const targetStageLabel = stageLabelById.get(targetStageId) ?? targetStageId
                return (
                  <ImportTicketCandidateRow
                    key={item.externalId}
                    item={item}
                    checked={checked}
                    alreadyOnBoard={alreadyOnBoard}
                    targetStageLabel={targetStageLabel}
                    onToggle={toggleId}
                  />
                )
              })
            )}
          </div>
        </>
      )}

      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onClose}>
          {t('projectKanban.common.cancel', 'Cancel')}
        </Button>
        <Button type="button" disabled={importing || selectedIds.size === 0} onClick={handleImport}>
          {importing ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <Download className="size-3.5" />
          )}
          {t('projectKanban.import.submit', 'Import Selected ({{count}})', {
            count: selectedIds.size
          })}
        </Button>
      </DialogFooter>
    </>
  )
}
