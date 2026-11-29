import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import type {
  NotionConnectionStatus,
  NotionDatabaseSummary,
  ProjectKanbanBoard,
  ProjectNotionSourceConfig
} from '../../../../shared/project-kanban/project-kanban-types'
import { normalizeNotionDatabaseId } from '../../../../shared/project-kanban/project-kanban-board-model'
import { useTranslate } from '@/i18n/use-translate'

export function useNotionSourceForm(board: ProjectKanbanBoard) {
  const t = useTranslate()
  const [notionStatus, setNotionStatus] = useState<NotionConnectionStatus>({ connected: false })
  const [notionTokenDraft, setNotionTokenDraft] = useState('')
  const [notionConnecting, setNotionConnecting] = useState(false)
  const [notionDatabases, setNotionDatabases] = useState<NotionDatabaseSummary[]>([])
  const [notionLoadingDbs, setNotionLoadingDbs] = useState(false)
  const [notionEnabled, setNotionEnabled] = useState(board.notionSource?.enabled ?? false)
  const [notionDbInput, setNotionDbInput] = useState(board.notionSource?.databaseId ?? '')
  const [notionDbTitle, setNotionDbTitle] = useState(board.notionSource?.databaseTitle ?? '')
  const [notionStatusProp, setNotionStatusProp] = useState(board.notionSource?.statusProperty ?? '')
  const [notionStatusPropType, setNotionStatusPropType] = useState<'status' | 'select' | undefined>(
    board.notionSource?.statusPropertyType
  )
  const [notionAvailableStatuses, setNotionAvailableStatuses] = useState<string[]>(
    board.notionSource?.availableStatuses ?? []
  )
  const [notionIncludedStatuses, setNotionIncludedStatuses] = useState<string[]>(
    board.notionSource?.includedStatuses ?? []
  )
  const [notionAssigneeFilter, setNotionAssigneeFilter] = useState(
    board.notionSource?.assigneeFilter ?? ''
  )
  const [notionLabelFilter, setNotionLabelFilter] = useState(board.notionSource?.labelFilter ?? '')
  const [notionSyncBack, setNotionSyncBack] = useState(board.notionSource?.syncStatusBack ?? false)

  const loadNotionMetadata = useCallback(async (): Promise<void> => {
    if (!window.api.projectKanban) {
      return
    }
    const status = await window.api.projectKanban.notionStatus()
    setNotionStatus(status)
    if (status.connected) {
      setNotionLoadingDbs(true)
      await window.api.projectKanban
        .notionListDatabases()
        .then((res) => {
          if (res.ok) {
            setNotionDatabases(res.databases)
          }
        })
        .finally(() => setNotionLoadingDbs(false))
    }
  }, [])

  useEffect(() => {
    void loadNotionMetadata()
  }, [loadNotionMetadata])

  const handleConnectNotion = (): void => {
    if (!window.api.projectKanban || !notionTokenDraft.trim()) {
      return
    }
    setNotionConnecting(true)
    void window.api.projectKanban
      .notionConnect({ token: notionTokenDraft.trim() })
      .then(async (res) => {
        setNotionStatus(res)
        if (!res.connected) {
          toast.error(
            res.error ??
              t(
                'projectKanban.toast.notionVerifyFailed',
                'Could not verify Notion integration token.'
              )
          )
          return
        }
        setNotionTokenDraft('')
        toast.success(
          res.workspaceName
            ? t(
                'projectKanban.toast.notionConnectedWorkspace',
                'Connected Notion ({{workspace}})',
                { workspace: res.workspaceName }
              )
            : t('projectKanban.toast.notionConnected', 'Connected Notion')
        )
        await loadNotionMetadata()
      })
      .finally(() => setNotionConnecting(false))
  }

  const handleDisconnectNotion = (): void => {
    if (!window.api.projectKanban) {
      return
    }
    void window.api.projectKanban.notionDisconnect().then(() => {
      setNotionStatus({ connected: false })
      setNotionDatabases([])
      toast.success(t('projectKanban.toast.notionDisconnected', 'Disconnected Notion'))
    })
  }

  const handlePickNotionDb = (dbId: string): void => {
    const db = notionDatabases.find((item) => item.id === dbId)
    setNotionDbInput(dbId)
    if (db) {
      setNotionDbTitle(db.title)
      setNotionStatusProp(db.statusProperty ?? '')
      setNotionStatusPropType(db.statusPropertyType)
      setNotionAvailableStatuses(db.statusOptions)
      setNotionEnabled(true)
    }
  }

  const handleToggleNotionStatus = (statusName: string): void => {
    setNotionIncludedStatuses((prev) =>
      prev.includes(statusName) ? prev.filter((item) => item !== statusName) : [...prev, statusName]
    )
  }

  const buildConfig = (): ProjectNotionSourceConfig | undefined => {
    const normalizedNotionId = normalizeNotionDatabaseId(notionDbInput) ?? notionDbInput.trim()
    if (!notionEnabled && !normalizedNotionId) {
      return undefined
    }
    return {
      enabled: notionEnabled,
      databaseId: normalizedNotionId,
      ...(notionDbTitle.trim() ? { databaseTitle: notionDbTitle.trim() } : {}),
      ...(notionStatusProp.trim() ? { statusProperty: notionStatusProp.trim() } : {}),
      ...(notionStatusPropType ? { statusPropertyType: notionStatusPropType } : {}),
      ...(notionAvailableStatuses.length > 0 ? { availableStatuses: notionAvailableStatuses } : {}),
      ...(notionIncludedStatuses.length > 0 ? { includedStatuses: notionIncludedStatuses } : {}),
      ...(notionAssigneeFilter.trim() ? { assigneeFilter: notionAssigneeFilter.trim() } : {}),
      ...(notionLabelFilter.trim() ? { labelFilter: notionLabelFilter.trim() } : {}),
      statusMap: board.notionSource?.statusMap ?? {},
      syncStatusBack: notionSyncBack,
      lastSyncedAt: board.notionSource?.lastSyncedAt
    }
  }

  return {
    props: {
      notionStatus,
      notionTokenDraft,
      onNotionTokenDraftChange: setNotionTokenDraft,
      notionConnecting,
      onConnectNotion: handleConnectNotion,
      onDisconnectNotion: handleDisconnectNotion,
      notionDatabases,
      notionLoadingDbs,
      onRefreshDatabases: () => void loadNotionMetadata(),
      notionEnabled,
      onNotionEnabledChange: setNotionEnabled,
      notionDbInput,
      onNotionDbInputChange: setNotionDbInput,
      onPickNotionDb: handlePickNotionDb,
      notionStatusProp,
      onNotionStatusPropChange: setNotionStatusProp,
      notionAvailableStatuses,
      notionIncludedStatuses,
      onToggleNotionStatus: handleToggleNotionStatus,
      notionAssigneeFilter,
      onNotionAssigneeFilterChange: setNotionAssigneeFilter,
      notionLabelFilter,
      onNotionLabelFilterChange: setNotionLabelFilter,
      notionSyncBack,
      onNotionSyncBackChange: setNotionSyncBack
    },
    buildConfig
  }
}
