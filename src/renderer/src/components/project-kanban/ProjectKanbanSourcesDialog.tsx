import { useEffect, useState } from 'react'
import { Check, Loader2, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import type { JiraConnectionStatus, JiraProject } from '../../../../shared/jira/jira-types'
import {
  DEFAULT_KANBAN_STAGES,
  type KanbanStage,
  type NotionConnectionStatus,
  type NotionDatabaseSummary,
  type ProjectJiraSourceConfig,
  type ProjectKanbanBoard,
  type ProjectNotionSourceConfig
} from '../../../../shared/project-kanban/project-kanban-types'
import { normalizeNotionDatabaseId } from '../../../../shared/project-kanban/project-kanban-board-model'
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
  const t = useTranslate()
  const [activeTab, setActiveTab] = useState<'jira' | 'notion' | 'stages'>(initialTab)

  const [jiraStatus, setJiraStatus] = useState<JiraConnectionStatus | null>(null)
  const [jiraProjects, setJiraProjects] = useState<JiraProject[]>([])
  const [jiraLoading, setJiraLoading] = useState(false)
  const [jiraEnabled, setJiraEnabled] = useState(false)
  const [jiraProjectKey, setJiraProjectKey] = useState('')
  const [jiraJql, setJiraJql] = useState('')
  const [jiraSyncBack, setJiraSyncBack] = useState(false)
  const [jiraSiteUrl, setJiraSiteUrl] = useState('')
  const [jiraEmail, setJiraEmail] = useState('')
  const [jiraApiToken, setJiraApiToken] = useState('')
  const [jiraConnecting, setJiraConnecting] = useState(false)

  const [notionStatus, setNotionStatus] = useState<NotionConnectionStatus>({ connected: false })
  const [notionTokenDraft, setNotionTokenDraft] = useState('')
  const [notionConnecting, setNotionConnecting] = useState(false)
  const [notionDatabases, setNotionDatabases] = useState<NotionDatabaseSummary[]>([])
  const [notionLoadingDbs, setNotionLoadingDbs] = useState(false)
  const [notionEnabled, setNotionEnabled] = useState(false)
  const [notionDbInput, setNotionDbInput] = useState('')
  const [notionDbTitle, setNotionDbTitle] = useState('')
  const [notionStatusProp, setNotionStatusProp] = useState('')
  const [notionStatusPropType, setNotionStatusPropType] = useState<
    'status' | 'select' | undefined
  >()
  const [notionSyncBack, setNotionSyncBack] = useState(false)

  const [stages, setStages] = useState<KanbanStage[]>([])
  const [saving, setSaving] = useState(false)

  const loadJiraMetadata = async (): Promise<void> => {
    setJiraLoading(true)
    try {
      const status = await window.api.jira.status()
      setJiraStatus(status)
      if (status.connected) {
        const projects = await window.api.jira.listProjects()
        setJiraProjects(projects)
      }
    } catch {
      setJiraStatus({ connected: false, viewer: null })
    } finally {
      setJiraLoading(false)
    }
  }

  const loadNotionMetadata = async (): Promise<void> => {
    if (!window.api.projectKanban) {
      return
    }
    const status = await window.api.projectKanban.notionStatus()
    setNotionStatus(status)
    if (status.connected) {
      setNotionLoadingDbs(true)
      try {
        const res = await window.api.projectKanban.notionListDatabases()
        if (res.ok) {
          setNotionDatabases(res.databases)
        }
      } finally {
        setNotionLoadingDbs(false)
      }
    }
  }

  useEffect(() => {
    if (!open) {
      return
    }
    setActiveTab(initialTab)
    setJiraEnabled(board.jiraSource?.enabled ?? false)
    setJiraProjectKey(board.jiraSource?.projectKey ?? defaultJiraProjectKey ?? '')
    setJiraJql(board.jiraSource?.jql ?? '')
    setJiraSyncBack(board.jiraSource?.syncStatusBack ?? false)

    setNotionEnabled(board.notionSource?.enabled ?? false)
    setNotionDbInput(board.notionSource?.databaseId ?? '')
    setNotionDbTitle(board.notionSource?.databaseTitle ?? '')
    setNotionStatusProp(board.notionSource?.statusProperty ?? '')
    setNotionStatusPropType(board.notionSource?.statusPropertyType)
    setNotionSyncBack(board.notionSource?.syncStatusBack ?? false)

    setStages(board.stages.map((s) => ({ ...s })))
    void loadJiraMetadata()
    void loadNotionMetadata()
  }, [open, board, defaultJiraProjectKey, initialTab])

  const handleConnectJira = async (): Promise<void> => {
    if (!jiraSiteUrl.trim() || !jiraApiToken.trim()) {
      return
    }
    setJiraConnecting(true)
    try {
      const res = await window.api.jira.connect({
        siteUrl: jiraSiteUrl.trim(),
        email: jiraEmail.trim(),
        apiToken: jiraApiToken.trim()
      })
      if (!res.ok) {
        toast.error(res.error)
        return
      }
      setJiraApiToken('')
      toast.success(
        t('projectKanban.toast.jiraConnected', 'Connected Jira as {{name}}', {
          name: res.viewer.displayName
        })
      )
      await loadJiraMetadata()
    } finally {
      setJiraConnecting(false)
    }
  }

  const handleConnectNotion = async (): Promise<void> => {
    if (!window.api.projectKanban || !notionTokenDraft.trim()) {
      return
    }
    setNotionConnecting(true)
    try {
      const res = await window.api.projectKanban.notionConnect({ token: notionTokenDraft.trim() })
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
          ? t('projectKanban.toast.notionConnectedWorkspace', 'Connected Notion ({{workspace}})', {
              workspace: res.workspaceName
            })
          : t('projectKanban.toast.notionConnected', 'Connected Notion')
      )
      await loadNotionMetadata()
    } finally {
      setNotionConnecting(false)
    }
  }

  const handleDisconnectNotion = async (): Promise<void> => {
    if (!window.api.projectKanban) {
      return
    }
    await window.api.projectKanban.notionDisconnect()
    setNotionStatus({ connected: false })
    setNotionDatabases([])
    toast.success(t('projectKanban.toast.notionDisconnected', 'Disconnected Notion'))
  }

  const handlePickNotionDb = (dbId: string): void => {
    const db = notionDatabases.find((item) => item.id === dbId)
    setNotionDbInput(dbId)
    if (db) {
      setNotionDbTitle(db.title)
      setNotionStatusProp(db.statusProperty ?? '')
      setNotionStatusPropType(db.statusPropertyType)
      setNotionEnabled(true)
    }
  }

  const handleSave = async (andSync: boolean): Promise<void> => {
    setSaving(true)
    try {
      const normalizedStages =
        stages.filter((s) => s.label.trim()).length > 0
          ? stages.map((s) => ({ ...s, label: s.label.trim() }))
          : DEFAULT_KANBAN_STAGES.map((s) => ({ ...s }))

      const validIds = new Set(normalizedStages.map((s) => s.id))
      const fallbackStageId = normalizedStages[0].id
      const normalizedTickets = board.tickets.map((ticket) =>
        validIds.has(ticket.stageId) ? ticket : { ...ticket, stageId: fallbackStageId }
      )

      const jiraSource: ProjectJiraSourceConfig | undefined =
        jiraEnabled || jiraProjectKey.trim() || jiraJql.trim()
          ? {
              enabled: jiraEnabled,
              ...(jiraStatus?.activeSiteId ? { siteId: jiraStatus.activeSiteId } : {}),
              projectKey: jiraProjectKey.trim(),
              ...(jiraJql.trim() ? { jql: jiraJql.trim() } : {}),
              statusMap: board.jiraSource?.statusMap ?? {},
              syncStatusBack: jiraSyncBack,
              lastSyncedAt: board.jiraSource?.lastSyncedAt
            }
          : undefined

      const normalizedNotionId = normalizeNotionDatabaseId(notionDbInput) ?? notionDbInput.trim()
      const notionSource: ProjectNotionSourceConfig | undefined =
        notionEnabled || normalizedNotionId
          ? {
              enabled: notionEnabled,
              databaseId: normalizedNotionId,
              ...(notionDbTitle.trim() ? { databaseTitle: notionDbTitle.trim() } : {}),
              ...(notionStatusProp.trim() ? { statusProperty: notionStatusProp.trim() } : {}),
              ...(notionStatusPropType ? { statusPropertyType: notionStatusPropType } : {}),
              statusMap: board.notionSource?.statusMap ?? {},
              syncStatusBack: notionSyncBack,
              lastSyncedAt: board.notionSource?.lastSyncedAt
            }
          : undefined

      const saved = await onSaveBoard({
        ...board,
        stages: normalizedStages,
        tickets: normalizedTickets,
        jiraSource,
        notionSource,
        updatedAt: Date.now()
      })
      onOpenChange(false)
      if (andSync && onSyncAfterSave) {
        await onSyncAfterSave(saved)
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>
            {t('projectKanban.sources.title', 'Sources & Stages · {{project}}', {
              project: projectName
            })}
          </DialogTitle>
          <DialogDescription>
            {t(
              'projectKanban.sources.description',
              'Connect Jira or a Notion database to pull tickets into this project’s Kanban board, or customize progress stages.'
            )}
          </DialogDescription>
        </DialogHeader>

        <Tabs
          value={activeTab}
          onValueChange={(value) => {
            if (value === 'jira' || value === 'notion' || value === 'stages') {
              setActiveTab(value)
            }
          }}
        >
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="jira">
              {t('projectKanban.sources.tabJira', 'Jira')}
              {jiraEnabled ? <Check className="ml-1.5 size-3" /> : null}
            </TabsTrigger>
            <TabsTrigger value="notion">
              {t('projectKanban.sources.tabNotion', 'Notion')}
              {notionEnabled ? <Check className="ml-1.5 size-3" /> : null}
            </TabsTrigger>
            <TabsTrigger value="stages">
              {t('projectKanban.sources.tabStages', 'Stages ({{count}})', {
                count: stages.length
              })}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="jira">
            <JiraSourceConfigTab
              jiraLoading={jiraLoading}
              jiraStatus={jiraStatus}
              jiraProjects={jiraProjects}
              jiraEnabled={jiraEnabled}
              onJiraEnabledChange={setJiraEnabled}
              jiraProjectKey={jiraProjectKey}
              onJiraProjectKeyChange={setJiraProjectKey}
              jiraJql={jiraJql}
              onJiraJqlChange={setJiraJql}
              jiraSyncBack={jiraSyncBack}
              onJiraSyncBackChange={setJiraSyncBack}
              jiraSiteUrl={jiraSiteUrl}
              onJiraSiteUrlChange={setJiraSiteUrl}
              jiraEmail={jiraEmail}
              onJiraEmailChange={setJiraEmail}
              jiraApiToken={jiraApiToken}
              onJiraApiTokenChange={setJiraApiToken}
              jiraConnecting={jiraConnecting}
              onConnectJira={() => void handleConnectJira()}
            />
          </TabsContent>

          <TabsContent value="notion">
            <NotionSourceConfigTab
              notionStatus={notionStatus}
              notionTokenDraft={notionTokenDraft}
              onNotionTokenDraftChange={setNotionTokenDraft}
              notionConnecting={notionConnecting}
              onConnectNotion={() => void handleConnectNotion()}
              onDisconnectNotion={() => void handleDisconnectNotion()}
              notionDatabases={notionDatabases}
              notionLoadingDbs={notionLoadingDbs}
              onRefreshDatabases={() => void loadNotionMetadata()}
              notionEnabled={notionEnabled}
              onNotionEnabledChange={setNotionEnabled}
              notionDbInput={notionDbInput}
              onNotionDbInputChange={setNotionDbInput}
              onPickNotionDb={handlePickNotionDb}
              notionStatusProp={notionStatusProp}
              onNotionStatusPropChange={setNotionStatusProp}
              notionSyncBack={notionSyncBack}
              onNotionSyncBackChange={setNotionSyncBack}
            />
          </TabsContent>

          <TabsContent value="stages">
            <KanbanStagesConfigTab stages={stages} onStagesChange={setStages} />
          </TabsContent>
        </Tabs>

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            {t('projectKanban.common.cancel', 'Cancel')}
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={saving}
            onClick={() => void handleSave(false)}
          >
            {t('projectKanban.common.save', 'Save')}
          </Button>
          <Button type="button" disabled={saving} onClick={() => void handleSave(true)}>
            {saving ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <RefreshCw className="size-3.5" />
            )}
            {t('projectKanban.sources.saveAndSync', 'Save & Sync')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
