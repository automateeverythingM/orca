import type { FolderWorkspace } from '../folder-workspaces/folder-workspace-types'
import { folderWorkspaceRepoId } from '../folder-workspaces/folder-workspace-worktree'
import type { ProjectGroup } from '../project/groups/project-group-types'
import type { RepoIcon } from '../repository/appearance/repo-icon'
import type { Repo } from '../repository/repo-types'

export type KanbanProjectScope = {
  /** Stable board key: `group:<rootGroupId>` for a ProjectGroup, or `<repoId>` for a standalone repo. */
  id: string
  kind: 'group' | 'repo'
  displayName: string
  repoIcon?: RepoIcon | null
  /** Every repoId (including synthetic `folder-workspace:<groupId>` repoIds) belonging to this scope. */
  memberRepoIds: readonly string[]
  /** Count of child git/folder repos in this group (undefined for standalone repos). */
  repoCount?: number
  defaultJiraProjectKey?: string
}

export function projectGroupScopeId(groupId: string): string {
  return `group:${groupId}`
}

function collectSubtreeGroupIds(
  rootGroupId: string,
  groupsByParent: ReadonlyMap<string, readonly ProjectGroup[]>
): string[] {
  const visited = new Set<string>()
  const queue = [rootGroupId]
  while (queue.length > 0) {
    const current = queue.shift()
    if (!current || visited.has(current)) {
      continue
    }
    visited.add(current)
    for (const child of groupsByParent.get(current) ?? []) {
      queue.push(child.id)
    }
  }
  return [...visited]
}

/** Build top-level Kanban project scopes: each root ProjectGroup becomes one unified project, alongside ungrouped repos. */
export function buildKanbanProjectScopes(args: {
  repos: readonly Repo[]
  projectGroups: readonly ProjectGroup[]
  folderWorkspaces?: readonly FolderWorkspace[]
}): KanbanProjectScope[] {
  const visibleRepos = args.repos.filter((r) => !r.hiddenAt)
  const groupsById = new Map<string, ProjectGroup>()
  for (const group of args.projectGroups) {
    if (!groupsById.has(group.id)) {
      groupsById.set(group.id, group)
    }
  }

  const groupsByParent = new Map<string, ProjectGroup[]>()
  const rootGroups: ProjectGroup[] = []
  for (const group of groupsById.values()) {
    if (group.parentGroupId && groupsById.has(group.parentGroupId)) {
      const list = groupsByParent.get(group.parentGroupId) ?? []
      list.push(group)
      groupsByParent.set(group.parentGroupId, list)
    } else {
      rootGroups.push(group)
    }
  }

  const folderGroupIds = new Set(
    (args.folderWorkspaces ?? []).map((workspace) => workspace.projectGroupId)
  )

  const groupedRepoIds = new Set<string>()
  const items: { order: number; createdAt: number; scope: KanbanProjectScope }[] = []

  for (const rootGroup of rootGroups) {
    const subtreeIds = collectSubtreeGroupIds(rootGroup.id, groupsByParent)
    const subtreeSet = new Set(subtreeIds)
    const memberRepos = visibleRepos.filter(
      (repo) => typeof repo.projectGroupId === 'string' && subtreeSet.has(repo.projectGroupId)
    )
    const hasFolderWorkspace = subtreeIds.some((gid) => folderGroupIds.has(gid))
    if (memberRepos.length === 0 && !hasFolderWorkspace && !rootGroup.parentPath) {
      continue
    }
    for (const repo of memberRepos) {
      groupedRepoIds.add(repo.id)
    }
    const syntheticFolderRepoIds = subtreeIds.map((gid) => folderWorkspaceRepoId(gid))
    const memberRepoIds = [...memberRepos.map((repo) => repo.id), ...syntheticFolderRepoIds]
    const defaultJiraProjectKey = memberRepos.find((r) => r.defaultJiraProject?.key)
      ?.defaultJiraProject?.key

    items.push({
      order: rootGroup.rootProjectOrder ?? rootGroup.tabOrder ?? Number.MAX_SAFE_INTEGER,
      createdAt: rootGroup.createdAt,
      scope: {
        id: projectGroupScopeId(rootGroup.id),
        kind: 'group',
        displayName: rootGroup.name,
        memberRepoIds,
        repoCount: memberRepos.length,
        ...(defaultJiraProjectKey ? { defaultJiraProjectKey } : {})
      }
    })
  }

  for (const repo of visibleRepos) {
    if (groupedRepoIds.has(repo.id)) {
      continue
    }
    items.push({
      order: repo.projectGroupOrder ?? Number.MAX_SAFE_INTEGER,
      createdAt: repo.addedAt,
      scope: {
        id: repo.id,
        kind: 'repo',
        displayName: repo.displayName,
        repoIcon: repo.repoIcon,
        memberRepoIds: [repo.id],
        ...(repo.defaultJiraProject?.key
          ? { defaultJiraProjectKey: repo.defaultJiraProject.key }
          : {})
      }
    })
  }

  items.sort((a, b) => a.order - b.order || a.createdAt - b.createdAt)
  return items.map((entry) => entry.scope)
}

export function resolveScopeIdForRepoId(
  scopes: readonly KanbanProjectScope[],
  repoId: string | null | undefined
): string | null {
  if (!repoId) {
    return null
  }
  const match = scopes.find((scope) => scope.memberRepoIds.includes(repoId))
  return match?.id ?? null
}
