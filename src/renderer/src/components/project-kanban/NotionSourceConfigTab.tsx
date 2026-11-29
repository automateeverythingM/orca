import { Loader2, RefreshCw, Unplug } from 'lucide-react'
import type {
  NotionConnectionStatus,
  NotionDatabaseSummary
} from '../../../../shared/project-kanban/project-kanban-types'
import { Badge } from '@/components/ui/badge'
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
import { cn } from '@/lib/class-names'

type NotionSourceConfigTabProps = {
  notionStatus: NotionConnectionStatus
  notionTokenDraft: string
  onNotionTokenDraftChange: (token: string) => void
  notionConnecting: boolean
  onConnectNotion: () => void
  onDisconnectNotion: () => void
  notionDatabases: readonly NotionDatabaseSummary[]
  notionLoadingDbs: boolean
  onRefreshDatabases: () => void
  notionEnabled: boolean
  onNotionEnabledChange: (enabled: boolean) => void
  notionDbInput: string
  onNotionDbInputChange: (value: string) => void
  onPickNotionDb: (dbId: string) => void
  notionStatusProp: string
  onNotionStatusPropChange: (value: string) => void
  notionAvailableStatuses: readonly string[]
  notionIncludedStatuses: readonly string[]
  onToggleNotionStatus: (statusName: string) => void
  notionAssigneeFilter: string
  onNotionAssigneeFilterChange: (value: string) => void
  notionLabelFilter: string
  onNotionLabelFilterChange: (value: string) => void
  notionSyncBack: boolean
  onNotionSyncBackChange: (sync: boolean) => void
}

export function NotionSourceConfigTab({
  notionStatus,
  notionTokenDraft,
  onNotionTokenDraftChange,
  notionConnecting,
  onConnectNotion,
  onDisconnectNotion,
  notionDatabases,
  notionLoadingDbs,
  onRefreshDatabases,
  notionEnabled,
  onNotionEnabledChange,
  notionDbInput,
  onNotionDbInputChange,
  onPickNotionDb,
  notionStatusProp,
  onNotionStatusPropChange,
  notionAvailableStatuses,
  notionIncludedStatuses,
  onToggleNotionStatus,
  notionAssigneeFilter,
  onNotionAssigneeFilterChange,
  notionLabelFilter,
  onNotionLabelFilterChange,
  notionSyncBack,
  onNotionSyncBackChange
}: NotionSourceConfigTabProps): React.JSX.Element {
  const t = useTranslate()

  if (!notionStatus.connected) {
    return (
      <div className="space-y-3 rounded-lg border border-border/70 bg-muted/20 p-3.5">
        <div className="text-xs font-medium">
          {t('projectKanban.sources.notionConnectTitle', 'Connect Notion Integration')}
        </div>
        <p className="text-2xs text-muted-foreground">
          {t(
            'projectKanban.sources.notionConnectHelp',
            'Create an internal integration at notion.so/my-integrations, share your task database with it, and paste the secret token below (stored encrypted in your OS keychain).'
          )}
        </p>
        <div className="flex gap-2">
          <Input
            type="password"
            variant="code"
            placeholder={t('projectKanban.sources.notionTokenPlaceholder', 'ntn_... or secret_...')}
            value={notionTokenDraft}
            onChange={(event) => onNotionTokenDraftChange(event.target.value)}
            className="flex-1"
          />
          <Button
            type="button"
            size="sm"
            disabled={notionConnecting || !notionTokenDraft.trim()}
            onClick={onConnectNotion}
          >
            {notionConnecting ? <Loader2 className="size-3 animate-spin" /> : null}
            {t('projectKanban.sources.notionConnectAction', 'Connect')}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between rounded-lg border border-border/70 bg-muted/25 px-3 py-2">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 text-xs font-medium">
            {t('projectKanban.sources.notionConnected', 'Notion Connected')}
            {notionStatus.workspaceName ? (
              <Badge variant="referenceLabel">{notionStatus.workspaceName}</Badge>
            ) : null}
          </div>
          <div className="text-2xs text-muted-foreground">
            {notionStatus.botName ??
              t('projectKanban.sources.notionEncryptedHint', 'Integration token stored encrypted')}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" variant="ghost-muted" size="xs" onClick={onDisconnectNotion}>
            <Unplug className="size-3" />
            {t('projectKanban.sources.disconnect', 'Disconnect')}
          </Button>
          <Switch checked={notionEnabled} onCheckedChange={onNotionEnabledChange} />
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <Label variant="settings">
            {t('projectKanban.sources.notionDbsLabel', 'Shared Notion Databases')}
          </Label>
          <Button
            type="button"
            variant="ghost-muted"
            size="xs"
            disabled={notionLoadingDbs}
            onClick={onRefreshDatabases}
          >
            <RefreshCw className={notionLoadingDbs ? 'size-3 animate-spin' : 'size-3'} />
            {t('projectKanban.sources.refreshList', 'Refresh list')}
          </Button>
        </div>
        {notionDatabases.length > 0 ? (
          <Select
            value={
              notionDatabases.some((d) => d.id === notionDbInput) ? notionDbInput : '__manual__'
            }
            onValueChange={(val) => {
              if (val !== '__manual__') {
                onPickNotionDb(val)
              }
            }}
          >
            <SelectTrigger size="sm" density="compact" className="w-full">
              <SelectValue
                placeholder={t('projectKanban.sources.pickNotionDb', 'Pick a Notion database')}
              />
            </SelectTrigger>
            <SelectContent>
              {notionDatabases.map((db) => (
                <SelectItem key={db.id} value={db.id}>
                  {db.statusProperty
                    ? t(
                        'projectKanban.sources.notionDbWithStatus',
                        '{{title}} (status: {{prop}})',
                        {
                          title: db.title,
                          prop: db.statusProperty
                        }
                      )
                    : db.title}
                </SelectItem>
              ))}
              <SelectItem value="__manual__">
                {t('projectKanban.sources.pasteDbManual', 'Paste database URL / ID manually…')}
              </SelectItem>
            </SelectContent>
          </Select>
        ) : (
          <p className="text-2xs text-muted-foreground">
            {t(
              'projectKanban.sources.notionShareHint',
              'Share a Notion database with your integration (••• → Connections), then click Refresh list or paste its URL below.'
            )}
          </p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label variant="settings" htmlFor="kanban-notion-db-id">
            {t('projectKanban.sources.notionDbUrlLabel', 'Database URL or ID')}
          </Label>
          <Input
            id="kanban-notion-db-id"
            variant="code"
            placeholder={t(
              'projectKanban.sources.notionDbUrlPlaceholder',
              'https://www.notion.so/... or 32-character database ID'
            )}
            value={notionDbInput}
            onChange={(event) => {
              onNotionDbInputChange(event.target.value)
              if (event.target.value.trim()) {
                onNotionEnabledChange(true)
              }
            }}
          />
        </div>
        <div className="space-y-1.5">
          <Label variant="settings" htmlFor="kanban-notion-status-prop">
            {t(
              'projectKanban.sources.notionStatusPropLabel',
              'Status Property Name (auto-detected if blank)'
            )}
          </Label>
          <Input
            id="kanban-notion-status-prop"
            placeholder={t('projectKanban.sources.notionStatusPropPlaceholder', 'Status')}
            value={notionStatusProp}
            onChange={(event) => onNotionStatusPropChange(event.target.value)}
          />
        </div>
      </div>

      {notionAvailableStatuses.length > 0 ? (
        <div className="space-y-1.5">
          <Label variant="settings">
            {t(
              'projectKanban.sources.notionStatusFilterLabel',
              'Statuses to pull (none selected = pull all)'
            )}
          </Label>
          <div className="flex flex-wrap gap-1.5">
            {notionAvailableStatuses.map((statusName) => {
              const active = notionIncludedStatuses.includes(statusName)
              return (
                <button
                  key={statusName}
                  type="button"
                  onClick={() => onToggleNotionStatus(statusName)}
                  className={cn(
                    'rounded-full border px-2 py-0.5 text-2xs transition-colors',
                    active
                      ? 'border-foreground/35 bg-accent font-medium text-foreground'
                      : 'border-border/70 text-muted-foreground hover:bg-accent/50 hover:text-foreground'
                  )}
                >
                  {statusName}
                </button>
              )
            })}
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label variant="settings" htmlFor="kanban-notion-assignee">
            {t('projectKanban.sources.assigneeFilterLabel', 'Assignee filter (optional)')}
          </Label>
          <Input
            id="kanban-notion-assignee"
            placeholder={t('projectKanban.sources.assigneeFilterPlaceholder', 'e.g. Marko')}
            value={notionAssigneeFilter}
            onChange={(event) => onNotionAssigneeFilterChange(event.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label variant="settings" htmlFor="kanban-notion-tag">
            {t('projectKanban.sources.tagFilterLabel', 'Tag filter (optional)')}
          </Label>
          <Input
            id="kanban-notion-tag"
            placeholder={t('projectKanban.sources.tagFilterPlaceholder', 'e.g. backend')}
            value={notionLabelFilter}
            onChange={(event) => onNotionLabelFilterChange(event.target.value)}
          />
        </div>
      </div>

      <div className="flex items-center justify-between rounded-lg border border-border/70 px-3 py-2">
        <div>
          <div className="text-xs font-medium">
            {t('projectKanban.sources.notionSyncBackTitle', 'Sync stage moves back to Notion')}
          </div>
          <div className="text-2xs text-muted-foreground">
            {t(
              'projectKanban.sources.notionSyncBackHelp',
              'Update the Notion page’s Status property when dragging cards across columns.'
            )}
          </div>
        </div>
        <Switch checked={notionSyncBack} onCheckedChange={onNotionSyncBackChange} />
      </div>
    </div>
  )
}
