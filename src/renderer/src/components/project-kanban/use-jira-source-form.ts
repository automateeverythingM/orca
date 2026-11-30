import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import type { JiraConnectionStatus, JiraProject } from '../../../../shared/jira/jira-types'
import type {
  JiraPullScope,
  ProjectJiraSourceConfig,
  ProjectKanbanBoard
} from '../../../../shared/project-kanban/project-kanban-types'
import { useTranslate } from '@/i18n/use-translate'

export function useJiraSourceForm(board: ProjectKanbanBoard, defaultJiraProjectKey?: string) {
  const t = useTranslate()
  const [jiraStatus, setJiraStatus] = useState<JiraConnectionStatus | null>(null)
  const [jiraProjects, setJiraProjects] = useState<JiraProject[]>([])
  const [jiraLoading, setJiraLoading] = useState(true)
  const [jiraEnabled, setJiraEnabled] = useState(board.jiraSource?.enabled ?? false)
  const [jiraProjectKey, setJiraProjectKey] = useState(
    board.jiraSource?.projectKey ?? defaultJiraProjectKey ?? ''
  )
  const [jiraPullScope, setJiraPullScope] = useState<JiraPullScope>(
    board.jiraSource?.pullScope ?? (board.jiraSource?.jql?.trim() ? 'custom_jql' : 'assigned')
  )
  const [jiraExcludeDone, setJiraExcludeDone] = useState(board.jiraSource?.excludeDone ?? true)
  const [jiraEpicKey, setJiraEpicKey] = useState(board.jiraSource?.epicKey ?? '')
  const [jiraLabelFilter, setJiraLabelFilter] = useState(board.jiraSource?.labelFilter ?? '')
  const [jiraJql, setJiraJql] = useState(board.jiraSource?.jql ?? '')
  const [jiraSyncBack, setJiraSyncBack] = useState(board.jiraSource?.syncStatusBack ?? false)
  const [jiraSiteUrl, setJiraSiteUrl] = useState('')
  const [jiraEmail, setJiraEmail] = useState('')
  const [jiraApiToken, setJiraApiToken] = useState('')
  const [jiraConnecting, setJiraConnecting] = useState(false)

  const loadJiraMetadata = useCallback(async (): Promise<void> => {
    setJiraLoading(true)
    const run = async (): Promise<void> => {
      try {
        const status = await window.api.jira.status()
        setJiraStatus(status)
        if (status.connected) {
          setJiraProjects(await window.api.jira.listProjects())
        }
      } catch {
        setJiraStatus({ connected: false, viewer: null })
      }
    }
    await run().finally(() => setJiraLoading(false))
  }, [])

  useEffect(() => {
    void loadJiraMetadata()
  }, [loadJiraMetadata])

  const handleConnectJira = (): void => {
    if (!jiraSiteUrl.trim() || !jiraApiToken.trim()) {
      return
    }
    setJiraConnecting(true)
    void window.api.jira
      .connect({
        siteUrl: jiraSiteUrl.trim(),
        email: jiraEmail.trim(),
        apiToken: jiraApiToken.trim()
      })
      .then(async (res) => {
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
      })
      .finally(() => setJiraConnecting(false))
  }

  const buildConfig = (): ProjectJiraSourceConfig | undefined => {
    if (!jiraEnabled && !jiraProjectKey.trim() && !jiraJql.trim() && !jiraEpicKey.trim()) {
      return undefined
    }
    return {
      enabled: jiraEnabled,
      ...(jiraStatus?.activeSiteId ? { siteId: jiraStatus.activeSiteId } : {}),
      projectKey: jiraProjectKey.trim(),
      pullScope: jiraPullScope,
      excludeDone: jiraExcludeDone,
      ...(jiraEpicKey.trim() ? { epicKey: jiraEpicKey.trim().toUpperCase() } : {}),
      ...(jiraLabelFilter.trim() ? { labelFilter: jiraLabelFilter.trim() } : {}),
      ...(jiraJql.trim() ? { jql: jiraJql.trim() } : {}),
      statusMap: board.jiraSource?.statusMap ?? {},
      syncStatusBack: jiraSyncBack,
      lastSyncedAt: board.jiraSource?.lastSyncedAt
    }
  }

  return {
    props: {
      jiraLoading,
      jiraStatus,
      jiraProjects,
      jiraEnabled,
      onJiraEnabledChange: setJiraEnabled,
      jiraProjectKey,
      onJiraProjectKeyChange: setJiraProjectKey,
      jiraPullScope,
      onJiraPullScopeChange: setJiraPullScope,
      jiraExcludeDone,
      onJiraExcludeDoneChange: setJiraExcludeDone,
      jiraEpicKey,
      onJiraEpicKeyChange: setJiraEpicKey,
      jiraLabelFilter,
      onJiraLabelFilterChange: setJiraLabelFilter,
      jiraJql,
      onJiraJqlChange: setJiraJql,
      jiraSyncBack,
      onJiraSyncBackChange: setJiraSyncBack,
      jiraSiteUrl,
      onJiraSiteUrlChange: setJiraSiteUrl,
      jiraEmail,
      onJiraEmailChange: setJiraEmail,
      jiraApiToken,
      onJiraApiTokenChange: setJiraApiToken,
      jiraConnecting,
      onConnectJira: handleConnectJira
    },
    buildConfig
  }
}
