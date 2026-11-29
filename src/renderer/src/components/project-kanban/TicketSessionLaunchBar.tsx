import { useState } from 'react'
import { Loader2, Play } from 'lucide-react'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import { getAgentCatalog } from '@/lib/agent-catalog/agent-catalog'
import {
  isTicketSessionRole,
  TICKET_SESSION_ROLES,
  TICKET_SESSION_ROLE_LABELS,
  type TicketSessionRole
} from '../../../../shared/project-kanban/project-kanban-types'
import type { Worktree } from '../../../../shared/worktree/types'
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

const LAUNCHABLE_AGENT_IDS: readonly TuiAgent[] = [
  'claude',
  'codex',
  'antigravity',
  'opencode',
  'cursor',
  'droid',
  'amp'
]

function isLaunchableAgent(value: string): value is TuiAgent {
  return LAUNCHABLE_AGENT_IDS.some((id) => id === value)
}

type TicketSessionLaunchBarProps = {
  projectWorktrees: readonly Worktree[]
  defaultAgent: TuiAgent
  launchWorktreeId: string
  onLaunchWorktreeChange: (worktreeId: string) => void
  onLaunchSession: (args: {
    role: TicketSessionRole
    customRoleLabel?: string
    agent: TuiAgent
    worktreeId: string
    autoSubmit: boolean
  }) => Promise<void>
}

export function TicketSessionLaunchBar({
  projectWorktrees,
  defaultAgent,
  launchWorktreeId,
  onLaunchWorktreeChange,
  onLaunchSession
}: TicketSessionLaunchBarProps): React.JSX.Element {
  const t = useTranslate()
  const [launchRole, setLaunchRole] = useState<TicketSessionRole>('coding')
  const [customRole, setCustomRole] = useState('')
  const [launchAgent, setLaunchAgent] = useState<TuiAgent>(
    isLaunchableAgent(defaultAgent) ? defaultAgent : 'claude'
  )
  const [launching, setLaunching] = useState(false)

  const handleLaunch = async (): Promise<void> => {
    if (!launchWorktreeId) {
      return
    }
    setLaunching(true)
    try {
      await onLaunchSession({
        role: launchRole,
        customRoleLabel: customRole,
        agent: launchAgent,
        worktreeId: launchWorktreeId,
        autoSubmit: false
      })
    } finally {
      setLaunching(false)
    }
  }

  return (
    <div className="space-y-2.5 rounded-lg border border-border/70 bg-muted/25 p-3">
      <div className="text-2xs font-medium text-foreground">
        {t(
          'projectKanban.sessions.launchHeading',
          'Launch new session for this ticket (pre-seeded with ticket context)'
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={launchRole}
          onValueChange={(v) => {
            if (isTicketSessionRole(v)) {
              setLaunchRole(v)
            }
          }}
        >
          <SelectTrigger size="xs" className="w-[124px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {TICKET_SESSION_ROLES.map((role) => (
              <SelectItem key={role} value={role}>
                {TICKET_SESSION_ROLE_LABELS[role]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {launchRole === 'custom' ? (
          <Input
            surface="background"
            value={customRole}
            onChange={(event) => setCustomRole(event.target.value)}
            placeholder={t('projectKanban.sessions.customRolePlaceholder', 'Role label...')}
            className="w-28"
          />
        ) : null}

        <Select
          value={launchAgent}
          onValueChange={(v) => {
            if (isLaunchableAgent(v)) {
              setLaunchAgent(v)
            }
          }}
        >
          <SelectTrigger size="xs" className="w-[124px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {LAUNCHABLE_AGENT_IDS.map((agentId) => {
              const label =
                getAgentCatalog().find((entry) => entry.id === agentId)?.label ?? agentId
              return (
                <SelectItem key={agentId} value={agentId}>
                  {label}
                </SelectItem>
              )
            })}
          </SelectContent>
        </Select>

        <Select value={launchWorktreeId} onValueChange={onLaunchWorktreeChange}>
          <SelectTrigger size="xs" className="min-w-[140px] flex-1">
            <SelectValue
              placeholder={t('projectKanban.sessions.chooseWorkspace', 'Choose workspace')}
            />
          </SelectTrigger>
          <SelectContent>
            {projectWorktrees.map((wt) => (
              <SelectItem key={wt.id} value={wt.id}>
                {wt.displayName || wt.branch}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Button
          type="button"
          size="xs"
          disabled={launching || !launchWorktreeId}
          onClick={() => void handleLaunch()}
        >
          {launching ? <Loader2 className="size-3 animate-spin" /> : <Play className="size-3" />}
          {t('projectKanban.sessions.start', 'Start Session')}
        </Button>
      </div>
      {projectWorktrees.length === 0 ? (
        <p className="text-3xs text-muted-foreground">
          {t(
            'projectKanban.sessions.needWorktree',
            'Create a worktree or folder workspace in this project first to launch a session.'
          )}
        </p>
      ) : null}
    </div>
  )
}
