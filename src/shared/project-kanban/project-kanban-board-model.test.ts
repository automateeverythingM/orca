import { describe, expect, it } from 'vitest'
import {
  buildSessionLaunchPrompt,
  createEmptyProjectBoard,
  inferStageIdFromExternalStatus,
  mergePulledExternalTickets,
  normalizeNotionDatabaseId
} from './project-kanban-board-model'
import {
  buildJiraEpicsListJql,
  buildJiraPullJql,
  collectBoardEpics,
  filterNotionPulledTickets,
  ticketMatchesEpicFilter
} from './project-kanban-pull-filters'
import {
  buildKanbanProjectScopes,
  projectGroupScopeId,
  resolveScopeIdForRepoId
} from './project-kanban-project-scopes'
import { DEFAULT_KANBAN_STAGES } from './project-kanban-types'

describe('project-kanban-board-model', () => {
  it('normalizes Notion database URLs and raw 32-char IDs to hyphenated UUIDs', () => {
    expect(
      normalizeNotionDatabaseId(
        'https://www.notion.so/myworkspace/1234567890abcdef1234567890abcdef?v=9999'
      )
    ).toBe('12345678-90ab-cdef-1234-567890abcdef')
    expect(normalizeNotionDatabaseId('ABCDEF12-3456-7890-ABCD-EF1234567890')).toBe(
      'abcdef12-3456-7890-abcd-ef1234567890'
    )
    expect(normalizeNotionDatabaseId('not-a-notion-id')).toBeNull()
  })

  it('infers local Kanban stage from external Jira/Notion status labels and explicit statusMap', () => {
    expect(inferStageIdFromExternalStatus('In Progress', DEFAULT_KANBAN_STAGES)).toBe('in_progress')
    expect(inferStageIdFromExternalStatus('Ready for QA', DEFAULT_KANBAN_STAGES)).toBe('testing')
    expect(inferStageIdFromExternalStatus('Deployed to Prod', DEFAULT_KANBAN_STAGES)).toBe(
      'deployed'
    )
    expect(inferStageIdFromExternalStatus('Backlog', DEFAULT_KANBAN_STAGES)).toBe('todo')
    expect(
      inferStageIdFromExternalStatus('Custom Gate', DEFAULT_KANBAN_STAGES, {
        'custom gate': 'testing'
      })
    ).toBe('testing')
  })

  it('preserves grouped sessions, local context notes, and manual stage overrides across re-syncs', () => {
    const initial = createEmptyProjectBoard('repo-1')
    const first = mergePulledExternalTickets(
      initial,
      [
        {
          source: 'jira',
          externalId: 'ENG-42',
          externalKey: 'ENG-42',
          externalStatus: 'In Progress',
          title: 'Add OAuth refresh',
          description: 'Initial spec',
          labels: ['auth']
        }
      ],
      undefined,
      1_000
    )
    expect(first.added).toBe(1)
    expect(first.board.tickets[0].stageId).toBe('in_progress')

    const withLocalWork = {
      ...first.board,
      tickets: first.board.tickets.map((ticket) => ({
        ...ticket,
        stageId: 'testing',
        contextNotes: 'Local QA checklist + edge cases',
        worktreeId: 'wt-auth',
        sessions: [
          {
            id: 's-1',
            role: 'coding' as const,
            label: 'Coding session',
            worktreeId: 'wt-auth',
            tabId: 'tab-1',
            addedAt: 1_500
          },
          {
            id: 's-2',
            role: 'qa' as const,
            label: 'QA session',
            worktreeId: 'wt-auth',
            tabId: 'tab-2',
            addedAt: 1_600
          }
        ]
      }))
    }

    // Re-sync with unchanged externalStatus keeps manual local stage & all grouped sessions/context
    const second = mergePulledExternalTickets(
      withLocalWork,
      [
        {
          source: 'jira',
          externalId: 'ENG-42',
          externalKey: 'ENG-42',
          externalStatus: 'In Progress',
          title: 'Add OAuth refresh (updated)',
          description: 'Updated spec',
          labels: ['auth', 'security']
        }
      ],
      undefined,
      2_000
    )

    expect(second.added).toBe(0)
    expect(second.updated).toBe(1)
    const ticket = second.board.tickets[0]
    expect(ticket.title).toBe('Add OAuth refresh (updated)')
    expect(ticket.stageId).toBe('testing')
    expect(ticket.contextNotes).toBe('Local QA checklist + edge cases')
    expect(ticket.worktreeId).toBe('wt-auth')
    expect(ticket.sessions).toHaveLength(2)

    const prompt = buildSessionLaunchPrompt(ticket, 'review', {
      projectName: 'Orca',
      stageLabel: 'Testing'
    })
    expect(prompt).toContain('**Review** session')
    expect(prompt).toContain('[ENG-42] Add OAuth refresh (updated)')
    expect(prompt).toContain('Local QA checklist + edge cases')
    expect(prompt).toContain('**Coding:** Coding session')
    expect(prompt).toContain('**QA:** QA session')
  })

  it('builds transparent JQL from Jira pull rules and filters Notion rows accurately', () => {
    expect(
      buildJiraPullJql({
        enabled: true,
        projectKey: 'ENG',
        pullScope: 'assigned',
        excludeDone: true,
        labelFilter: 'backend',
        statusMap: {},
        syncStatusBack: false
      })
    ).toBe(
      'project = "ENG" AND assignee = currentUser() AND statusCategory != Done AND labels = "backend" ORDER BY updated DESC'
    )

    expect(
      buildJiraPullJql({
        enabled: true,
        projectKey: 'ENG',
        pullScope: 'active_sprint',
        excludeDone: false,
        statusMap: {},
        syncStatusBack: false
      })
    ).toBe('project = "ENG" AND sprint in openSprints() ORDER BY updated DESC')

    const filtered = filterNotionPulledTickets(
      [
        {
          externalId: 'p1',
          externalKey: 'N-1',
          externalUrl: '',
          title: 'Active task',
          description: '',
          externalStatus: 'In Progress',
          assignee: 'Marko',
          labels: ['frontend'],
          updatedAt: 1
        },
        {
          externalId: 'p2',
          externalKey: 'N-2',
          externalUrl: '',
          title: 'Archived task',
          description: '',
          externalStatus: 'Done',
          assignee: 'Marko',
          labels: ['frontend'],
          updatedAt: 1
        }
      ],
      {
        enabled: true,
        databaseId: 'db',
        includedStatuses: ['To Do', 'In Progress'],
        assigneeFilter: 'marko',
        statusMap: {},
        syncStatusBack: false
      }
    )
    expect(filtered.map((t) => t.externalId)).toEqual(['p1'])
  })

  it('respects dismissedExternalIds on auto-sync but allows explicit re-import', () => {
    const board = {
      ...createEmptyProjectBoard('repo-1'),
      dismissedExternalIds: ['jira:ENG-9']
    }
    const incoming = [
      {
        source: 'jira' as const,
        externalId: 'ENG-9',
        externalKey: 'ENG-9',
        title: 'Previously dismissed',
        description: '',
        labels: []
      }
    ]
    const autoSync = mergePulledExternalTickets(board, incoming, undefined, 1000, {
      respectDismissed: true
    })
    expect(autoSync.added).toBe(0)
    expect(autoSync.skippedDismissed).toBe(1)

    const manualImport = mergePulledExternalTickets(board, incoming, undefined, 2000, {
      respectDismissed: false
    })
    expect(manualImport.added).toBe(1)
    expect(manualImport.board.dismissedExternalIds).toBeUndefined()
  })

  it('collapses a ProjectGroup and its nested repos into one unified Kanban scope', () => {
    const scopes = buildKanbanProjectScopes({
      projectGroups: [
        {
          id: 'grp-goin',
          name: 'goin-root',
          parentPath: '/work/goin-root',
          parentGroupId: null,
          createdFrom: 'folder-scan',
          tabOrder: 0,
          rootProjectOrder: 0,
          isCollapsed: false,
          color: null,
          createdAt: 1,
          updatedAt: 1
        }
      ],
      repos: [
        {
          id: 'repo-api',
          path: '/work/goin-root/api',
          displayName: 'api',
          badgeColor: '#000',
          addedAt: 2,
          projectGroupId: 'grp-goin'
        },
        {
          id: 'repo-web',
          path: '/work/goin-root/web',
          displayName: 'web',
          badgeColor: '#000',
          addedAt: 3,
          projectGroupId: 'grp-goin'
        },
        {
          id: 'repo-platform',
          path: '/work/platform',
          displayName: 'platform',
          badgeColor: '#000',
          addedAt: 4
        }
      ]
    })

    expect(scopes.map((s) => s.displayName)).toEqual(['goin-root', 'platform'])
    expect(scopes[0].id).toBe(projectGroupScopeId('grp-goin'))
    expect(scopes[0].kind).toBe('group')
    expect(scopes[0].repoCount).toBe(2)
    expect(resolveScopeIdForRepoId(scopes, 'repo-api')).toBe('group:grp-goin')
    expect(resolveScopeIdForRepoId(scopes, 'repo-web')).toBe('group:grp-goin')
    expect(resolveScopeIdForRepoId(scopes, 'repo-platform')).toBe('repo-platform')
  })

  it('builds Epic JQL and collects/filters board Epics accurately', () => {
    expect(buildJiraEpicsListJql('ENG')).toBe(
      'project = "ENG" AND issuetype = Epic ORDER BY updated DESC'
    )
    expect(
      buildJiraPullJql({
        enabled: true,
        projectKey: 'ENG',
        pullScope: 'epic',
        epicKey: 'eng-100',
        excludeDone: false,
        statusMap: {},
        syncStatusBack: false
      })
    ).toBe('(key = "ENG-100" OR parent = "ENG-100") ORDER BY updated DESC')

    const board = mergePulledExternalTickets(
      createEmptyProjectBoard('repo-1'),
      [
        {
          source: 'jira',
          externalId: 'ENG-100',
          externalKey: 'ENG-100',
          issueType: 'Epic',
          title: 'Payments v2',
          description: '',
          labels: []
        },
        {
          source: 'jira',
          externalId: 'ENG-101',
          externalKey: 'ENG-101',
          issueType: 'Story',
          epicKey: 'ENG-100',
          epicTitle: 'Payments v2',
          title: 'Stripe webhook handler',
          description: '',
          labels: []
        },
        {
          source: 'jira',
          externalId: 'ENG-200',
          externalKey: 'ENG-200',
          issueType: 'Task',
          title: 'Unrelated chore',
          description: '',
          labels: []
        }
      ],
      undefined,
      1_000
    ).board

    const epics = collectBoardEpics(board.tickets)
    expect(epics).toEqual([{ key: 'ENG-100', title: 'Payments v2', ticketCount: 2 }])
    expect(
      board.tickets.filter((t) => ticketMatchesEpicFilter(t, 'ENG-100')).map((t) => t.externalKey)
    ).toEqual(['ENG-100', 'ENG-101'])
  })
})
