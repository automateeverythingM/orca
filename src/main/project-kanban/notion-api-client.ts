import { normalizeNotionDatabaseId } from '../../shared/project-kanban/project-kanban-board-model'
import type {
  NotionConnectionStatus,
  NotionDatabaseSummary,
  NotionPullResult,
  NotionPulledTicket
} from '../../shared/project-kanban/project-kanban-types'
import {
  detectStatusProperty,
  extractNotionPageFields,
  isRecord,
  notionBlocksToMarkdown,
  readNamedStatusProperty,
  richTextToPlain
} from './notion-page-parser'

const NOTION_API_BASE = 'https://api.notion.com/v1'
const NOTION_VERSION = '2022-06-28'
const MAX_BLOCK_FETCH_PAGES = 25

async function notionFetch(
  token: string,
  path: string,
  init: { method?: 'GET' | 'POST' | 'PATCH'; body?: unknown } = {}
): Promise<unknown> {
  const response = await fetch(`${NOTION_API_BASE}${path}`, {
    method: init.method ?? 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      'Notion-Version': NOTION_VERSION,
      ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {})
    },
    ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    signal: AbortSignal.timeout(15_000)
  })
  if (!response.ok) {
    let message = `Notion API error (${response.status})`
    try {
      const payload: unknown = await response.json()
      if (isRecord(payload) && typeof payload.message === 'string' && payload.message.trim()) {
        message = payload.message.trim()
      }
    } catch {
      // Ignore non-JSON error body.
    }
    throw new Error(message)
  }
  return response.json()
}

export async function fetchNotionConnectionStatus(token: string): Promise<NotionConnectionStatus> {
  try {
    const me = await notionFetch(token, '/users/me')
    if (!isRecord(me)) {
      return { connected: false, error: 'Unexpected Notion response.' }
    }
    const bot = isRecord(me.bot) ? me.bot : null
    return {
      connected: true,
      botName: typeof me.name === 'string' ? me.name : undefined,
      workspaceName: bot && typeof bot.workspace_name === 'string' ? bot.workspace_name : undefined
    }
  } catch (error) {
    return {
      connected: false,
      error: error instanceof Error ? error.message : 'Failed to verify Notion token'
    }
  }
}

export async function listNotionDatabases(token: string): Promise<NotionDatabaseSummary[]> {
  const result = await notionFetch(token, '/search', {
    method: 'POST',
    body: {
      filter: { value: 'database', property: 'object' },
      page_size: 50
    }
  })

  if (!isRecord(result) || !Array.isArray(result.results)) {
    return []
  }

  const summaries: NotionDatabaseSummary[] = []
  for (const db of result.results) {
    if (!isRecord(db) || typeof db.id !== 'string') {
      continue
    }
    const title = richTextToPlain(db.title).trim() || 'Untitled database'
    const detected = detectStatusProperty(db.properties)
    summaries.push({
      id: db.id,
      title,
      url: typeof db.url === 'string' ? db.url : '',
      ...detected
    })
  }
  return summaries
}

async function fetchPageBlocksMarkdown(token: string, pageId: string): Promise<string> {
  try {
    const res = await notionFetch(token, `/blocks/${pageId}/children?page_size=40`)
    if (!isRecord(res)) {
      return ''
    }
    return notionBlocksToMarkdown(res.results)
  } catch {
    return ''
  }
}

export async function pullNotionDatabaseTickets(
  token: string,
  rawDatabaseId: string,
  preferredStatusProperty?: string
): Promise<NotionPullResult> {
  const databaseId = normalizeNotionDatabaseId(rawDatabaseId)
  if (!databaseId) {
    return { ok: false, error: 'Invalid Notion database ID or URL.' }
  }

  try {
    const db = await notionFetch(token, `/databases/${databaseId}`)
    if (!isRecord(db)) {
      return { ok: false, error: 'Unexpected Notion database response.' }
    }
    const databaseTitle = richTextToPlain(db.title).trim() || 'Notion Database'
    const detected = detectStatusProperty(db.properties)
    const preferred = preferredStatusProperty
      ? readNamedStatusProperty(db.properties, preferredStatusProperty)
      : null
    const statusProperty = preferred?.statusProperty ?? detected.statusProperty
    const statusPropertyType = preferred?.statusPropertyType ?? detected.statusPropertyType
    const statusOptions = preferred?.statusOptions ?? detected.statusOptions

    const queryRes = await notionFetch(token, `/databases/${databaseId}/query`, {
      method: 'POST',
      body: {
        page_size: 50,
        sorts: [{ timestamp: 'last_edited_time', direction: 'descending' }]
      }
    })

    const rawPages = isRecord(queryRes) && Array.isArray(queryRes.results) ? queryRes.results : []
    const tickets: NotionPulledTicket[] = []
    for (let index = 0; index < rawPages.length; index += 1) {
      const page = rawPages[index]
      if (!isRecord(page) || typeof page.id !== 'string') {
        continue
      }
      const fields = extractNotionPageFields(page, statusProperty)
      const bodyMarkdown =
        index < MAX_BLOCK_FETCH_PAGES ? await fetchPageBlocksMarkdown(token, page.id) : ''
      const description = [fields.propertySummary, bodyMarkdown].filter(Boolean).join('\n\n')
      tickets.push({
        externalId: fields.externalId,
        externalKey: fields.externalKey,
        externalUrl: fields.externalUrl,
        title: fields.title,
        description,
        externalStatus: fields.externalStatus,
        priority: fields.priority,
        labels: fields.labels,
        assignee: fields.assignee,
        updatedAt: fields.updatedAt
      })
    }

    return {
      ok: true,
      databaseTitle,
      statusProperty,
      statusPropertyType,
      statusOptions,
      tickets
    }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Failed to fetch Notion database'
    }
  }
}

export async function updateNotionPageStatus(
  token: string,
  pageId: string,
  statusProperty: string,
  statusPropertyType: 'status' | 'select',
  statusName: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const propertyPayload =
      statusPropertyType === 'status'
        ? { status: { name: statusName } }
        : { select: { name: statusName } }
    await notionFetch(token, `/pages/${pageId}`, {
      method: 'PATCH',
      body: {
        properties: {
          [statusProperty]: propertyPayload
        }
      }
    })
    return { ok: true }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Failed to update Notion status'
    }
  }
}
