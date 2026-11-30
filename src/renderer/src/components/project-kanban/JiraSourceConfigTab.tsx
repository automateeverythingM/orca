import { useMemo } from 'react'
import { Loader2 } from 'lucide-react'
import type { JiraConnectionStatus, JiraProject } from '../../../../shared/jira/jira-types'
import {
  buildJiraPullJql,
  isJiraPullScope
} from '../../../../shared/project-kanban/project-kanban-pull-filters'
import type { JiraPullScope } from '../../../../shared/project-kanban/project-kanban-types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { useTranslate } from '@/i18n/use-translate'

type JiraSourceConfigTabProps = {
  jiraLoading: boolean
  jiraStatus: JiraConnectionStatus | null
  jiraProjects: readonly JiraProject[]
  jiraEnabled: boolean
  onJiraEnabledChange: (enabled: boolean) => void
  jiraProjectKey: string
  onJiraProjectKeyChange: (key: string) => void
  jiraPullScope: JiraPullScope
  onJiraPullScopeChange: (scope: JiraPullScope) => void
  jiraExcludeDone: boolean
  onJiraExcludeDoneChange: (exclude: boolean) => void
  jiraEpicKey: string
  onJiraEpicKeyChange: (epicKey: string) => void
  jiraLabelFilter: string
  onJiraLabelFilterChange: (label: string) => void
  jiraJql: string
  onJiraJqlChange: (jql: string) => void
  jiraSyncBack: boolean
  onJiraSyncBackChange: (sync: boolean) => void
  jiraSiteUrl: string
  onJiraSiteUrlChange: (url: string) => void
  jiraEmail: string
  onJiraEmailChange: (email: string) => void
  jiraApiToken: string
  onJiraApiTokenChange: (token: string) => void
  jiraConnecting: boolean
  onConnectJira: () => void
}

export function JiraSourceConfigTab({
  jiraLoading,
  jiraStatus,
  jiraProjects,
  jiraEnabled,
  onJiraEnabledChange,
  jiraProjectKey,
  onJiraProjectKeyChange,
  jiraPullScope,
  onJiraPullScopeChange,
  jiraExcludeDone,
  onJiraExcludeDoneChange,
  jiraEpicKey,
  onJiraEpicKeyChange,
  jiraLabelFilter,
  onJiraLabelFilterChange,
  jiraJql,
  onJiraJqlChange,
  jiraSyncBack,
  onJiraSyncBackChange,
  jiraSiteUrl,
  onJiraSiteUrlChange,
  jiraEmail,
  onJiraEmailChange,
  jiraApiToken,
  onJiraApiTokenChange,
  jiraConnecting,
  onConnectJira
}: JiraSourceConfigTabProps): React.JSX.Element {
  const t = useTranslate()

  const previewJql = useMemo(
    () =>
      buildJiraPullJql({
        enabled: jiraEnabled,
        projectKey: jiraProjectKey,
        pullScope: jiraPullScope,
        excludeDone: jiraExcludeDone,
        epicKey: jiraEpicKey,
        labelFilter: jiraLabelFilter,
        jql: jiraJql,
        statusMap: {},
        syncStatusBack: jiraSyncBack
      }),
    [
      jiraEnabled,
      jiraProjectKey,
      jiraPullScope,
      jiraExcludeDone,
      jiraEpicKey,
      jiraLabelFilter,
      jiraJql,
      jiraSyncBack
    ]
  )

  if (jiraLoading) {
    return (
      <div className="flex items-center gap-2 py-4 text-xs text-muted-foreground">
        <Loader2 className="size-3.5 animate-spin" />
        {t('projectKanban.sources.jiraChecking', 'Checking Jira connection…')}
      </div>
    )
  }

  if (!jiraStatus?.connected) {
    return (
      <div className="space-y-3 rounded-lg border border-border/70 bg-muted/20 p-3.5">
        <div className="text-xs font-medium">
          {t('projectKanban.sources.jiraConnectTitle', 'Connect Jira to Orca')}
        </div>
        <p className="text-2xs text-muted-foreground">
          {t(
            'projectKanban.sources.jiraConnectHelp',
            'Reuses Orca’s native Jira credential store (encrypted in OS keychain).'
          )}
        </p>
        <div className="space-y-2">
          <Input
            placeholder={t(
              'projectKanban.sources.jiraSitePlaceholder',
              'https://your-company.atlassian.net'
            )}
            value={jiraSiteUrl}
            onChange={(event) => onJiraSiteUrlChange(event.target.value)}
          />
          <Input
            placeholder={t(
              'projectKanban.sources.jiraEmailPlaceholder',
              'Email (leave blank for PAT)'
            )}
            value={jiraEmail}
            onChange={(event) => onJiraEmailChange(event.target.value)}
          />
          <Input
            type="password"
            placeholder={t('projectKanban.sources.jiraTokenPlaceholder', 'Jira API token')}
            value={jiraApiToken}
            onChange={(event) => onJiraApiTokenChange(event.target.value)}
          />
          <Button
            type="button"
            size="xs"
            disabled={jiraConnecting || !jiraSiteUrl.trim() || !jiraApiToken.trim()}
            onClick={onConnectJira}
          >
            {jiraConnecting ? <Loader2 className="size-3 animate-spin" /> : null}
            {t('projectKanban.sources.jiraConnectAction', 'Connect Jira')}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between rounded-lg border border-border/70 bg-muted/25 px-3 py-2">
        <div className="space-y-0.5">
          <div className="text-xs font-medium">
            {t('projectKanban.sources.jiraConnected', 'Jira Connected')}
          </div>
          <div className="text-2xs text-muted-foreground">
            {jiraStatus.viewer?.displayName ??
              t('projectKanban.sources.jiraDefaultViewer', 'Authenticated via Orca Jira settings')}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Label variant="settings" htmlFor="kanban-jira-enable">
            {t('projectKanban.sources.pullIntoBoard', 'Pull into board')}
          </Label>
          <Switch
            id="kanban-jira-enable"
            checked={jiraEnabled}
            onCheckedChange={onJiraEnabledChange}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label variant="settings" htmlFor="kanban-jira-project">
            {t('projectKanban.sources.jiraProjectLabel', 'Jira Project')}
          </Label>
          {jiraProjects.length > 0 ? (
            <Select
              value={jiraProjectKey || '__custom__'}
              onValueChange={(value) => {
                if (value !== '__custom__') {
                  onJiraProjectKeyChange(value)
                  onJiraEnabledChange(true)
                }
              }}
            >
              <SelectTrigger
                id="kanban-jira-project"
                size="sm"
                density="compact"
                className="w-full"
              >
                <SelectValue
                  placeholder={t(
                    'projectKanban.sources.jiraProjectPlaceholder',
                    'Choose a Jira project'
                  )}
                />
              </SelectTrigger>
              <SelectContent>
                {jiraProjects.map((project) => (
                  <SelectItem key={project.id} value={project.key}>
                    <span className="font-mono">{project.key}</span> — {project.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <Input
              id="kanban-jira-project"
              variant="code"
              placeholder={t('projectKanban.sources.jiraKeyPlaceholder', 'e.g. ENG')}
              value={jiraProjectKey}
              onChange={(event) => onJiraProjectKeyChange(event.target.value)}
            />
          )}
        </div>

        <div className="space-y-1.5">
          <Label variant="settings" htmlFor="kanban-jira-scope">
            {t('projectKanban.sources.jiraPullScopeLabel', 'Which tickets to pull')}
          </Label>
          <Select
            value={jiraPullScope}
            onValueChange={(value) => {
              if (isJiraPullScope(value)) {
                onJiraPullScopeChange(value)
              }
            }}
          >
            <SelectTrigger id="kanban-jira-scope" size="sm" density="compact" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="assigned">
                {t('projectKanban.sources.scopeAssigned', 'Assigned to me')}
              </SelectItem>
              <SelectItem value="active_sprint">
                {t('projectKanban.sources.scopeActiveSprint', 'Active sprint')}
              </SelectItem>
              <SelectItem value="open">
                {t('projectKanban.sources.scopeOpen', 'All project issues')}
              </SelectItem>
              <SelectItem value="epic">
                {t('projectKanban.sources.scopeEpic', 'One Epic')}
              </SelectItem>
              <SelectItem value="custom_jql">
                {t('projectKanban.sources.scopeCustomJql', 'Custom JQL')}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {jiraPullScope === 'custom_jql' ? (
        <div className="space-y-1.5">
          <Label variant="settings" htmlFor="kanban-jira-jql">
            {t('projectKanban.sources.jiraJqlLabel', 'Custom JQL (optional)')}
          </Label>
          <Input
            id="kanban-jira-jql"
            variant="code"
            placeholder={t(
              'projectKanban.sources.jiraJqlPlaceholder',
              'e.g. project = "ENG" AND sprint in openSprints() ORDER BY updated DESC'
            )}
            value={jiraJql}
            onChange={(event) => onJiraJqlChange(event.target.value)}
          />
        </div>
      ) : jiraPullScope === 'epic' ? (
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label variant="settings" htmlFor="kanban-jira-epic-key">
              {t('projectKanban.sources.jiraEpicKeyLabel', 'Epic key')}
            </Label>
            <Input
              id="kanban-jira-epic-key"
              variant="code"
              placeholder={t('projectKanban.epic.keyPlaceholder', 'Epic key (e.g. ENG-100)')}
              value={jiraEpicKey}
              onChange={(event) => onJiraEpicKeyChange(event.target.value)}
            />
          </div>
          <div className="flex items-end justify-between rounded-lg border border-border/70 px-3 py-2">
            <span className="text-xs font-medium">
              {t('projectKanban.sources.excludeDoneLabel', 'Exclude Done')}
            </span>
            <Switch checked={jiraExcludeDone} onCheckedChange={onJiraExcludeDoneChange} />
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label variant="settings" htmlFor="kanban-jira-label-filter">
              {t('projectKanban.sources.labelFilterLabel', 'Label filter (optional)')}
            </Label>
            <Input
              id="kanban-jira-label-filter"
              placeholder={t('projectKanban.sources.labelFilterPlaceholder', 'e.g. frontend')}
              value={jiraLabelFilter}
              onChange={(event) => onJiraLabelFilterChange(event.target.value)}
            />
          </div>
          <div className="flex items-end justify-between rounded-lg border border-border/70 px-3 py-2">
            <span className="text-xs font-medium">
              {t('projectKanban.sources.excludeDoneLabel', 'Exclude Done')}
            </span>
            <Switch checked={jiraExcludeDone} onCheckedChange={onJiraExcludeDoneChange} />
          </div>
        </div>
      )}

      <div className="space-y-1">
        <div className="text-3xs font-medium uppercase tracking-wider text-muted-foreground">
          {t('projectKanban.sources.queryPreview', 'Active JQL Query')}
        </div>
        <div className="rounded-md border border-border/60 bg-muted/35 px-2.5 py-1.5 font-mono text-3xs break-all text-muted-foreground">
          {previewJql}
        </div>
      </div>

      <div className="flex items-center justify-between rounded-lg border border-border/70 px-3 py-2">
        <div>
          <div className="text-xs font-medium">
            {t('projectKanban.sources.jiraSyncBackTitle', 'Sync stage moves back to Jira')}
          </div>
          <div className="text-2xs text-muted-foreground">
            {t(
              'projectKanban.sources.jiraSyncBackHelp',
              'Trigger matching Jira transitions when dragging tickets between columns.'
            )}
          </div>
        </div>
        <Switch checked={jiraSyncBack} onCheckedChange={onJiraSyncBackChange} />
      </div>
    </div>
  )
}
