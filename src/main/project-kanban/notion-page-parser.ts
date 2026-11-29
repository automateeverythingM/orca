import type { NotionPulledTicket } from '../../shared/project-kanban/project-kanban-types'

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function richTextToPlain(items: unknown): string {
  if (!Array.isArray(items)) {
    return ''
  }
  return items
    .map((item) => (isRecord(item) && typeof item.plain_text === 'string' ? item.plain_text : ''))
    .join('')
}

function readOptionNames(container: unknown): string[] {
  if (!isRecord(container) || !Array.isArray(container.options)) {
    return []
  }
  return container.options
    .map((option) => (isRecord(option) && typeof option.name === 'string' ? option.name : ''))
    .filter((name) => name.trim().length > 0)
}

export function detectStatusProperty(properties: unknown): {
  statusProperty?: string
  statusPropertyType?: 'status' | 'select'
  statusOptions: string[]
} {
  if (!isRecord(properties)) {
    return { statusOptions: [] }
  }
  const entries = Object.entries(properties)
  for (const [name, prop] of entries) {
    if (isRecord(prop) && prop.type === 'status') {
      return {
        statusProperty: name,
        statusPropertyType: 'status',
        statusOptions: readOptionNames(prop.status)
      }
    }
  }
  let fallback: [string, Record<string, unknown>] | null = null
  for (const [name, prop] of entries) {
    if (isRecord(prop) && prop.type === 'select') {
      if (/status|stage|state|progress/i.test(name)) {
        return {
          statusProperty: name,
          statusPropertyType: 'select',
          statusOptions: readOptionNames(prop.select)
        }
      }
      fallback ??= [name, prop]
    }
  }
  if (fallback) {
    return {
      statusProperty: fallback[0],
      statusPropertyType: 'select',
      statusOptions: readOptionNames(fallback[1].select)
    }
  }
  return { statusOptions: [] }
}

export function readNamedStatusProperty(
  properties: unknown,
  preferredName: string
): {
  statusProperty: string
  statusPropertyType: 'status' | 'select'
  statusOptions: string[]
} | null {
  if (!isRecord(properties)) {
    return null
  }
  const prop = properties[preferredName]
  if (!isRecord(prop)) {
    return null
  }
  if (prop.type === 'status') {
    return {
      statusProperty: preferredName,
      statusPropertyType: 'status',
      statusOptions: readOptionNames(prop.status)
    }
  }
  if (prop.type === 'select') {
    return {
      statusProperty: preferredName,
      statusPropertyType: 'select',
      statusOptions: readOptionNames(prop.select)
    }
  }
  return null
}

export function notionBlocksToMarkdown(blocks: unknown): string {
  if (!Array.isArray(blocks)) {
    return ''
  }
  const lines: string[] = []
  for (const block of blocks) {
    if (!isRecord(block) || typeof block.type !== 'string') {
      continue
    }
    const type = block.type
    const data = block[type]
    if (!isRecord(data)) {
      continue
    }
    const text = richTextToPlain(data.rich_text).trim()
    if (!text) {
      continue
    }
    switch (type) {
      case 'heading_1':
        lines.push(`# ${text}`)
        break
      case 'heading_2':
        lines.push(`## ${text}`)
        break
      case 'heading_3':
        lines.push(`### ${text}`)
        break
      case 'bulleted_list_item':
        lines.push(`- ${text}`)
        break
      case 'numbered_list_item':
        lines.push(`1. ${text}`)
        break
      case 'to_do':
        lines.push(`- [${data.checked === true ? 'x' : ' '}] ${text}`)
        break
      case 'quote':
      case 'callout':
        lines.push(`> ${text}`)
        break
      case 'code': {
        const lang =
          typeof data.language === 'string' && data.language !== 'plain text' ? data.language : ''
        lines.push(`\`\`\`${lang}\n${text}\n\`\`\``)
        break
      }
      default:
        lines.push(text)
        break
    }
  }
  return lines.join('\n\n')
}

export function extractNotionPageFields(
  page: Record<string, unknown>,
  statusPropertyName?: string
): Omit<NotionPulledTicket, 'description'> & { propertySummary: string } {
  const id = typeof page.id === 'string' ? page.id : ''
  const url = typeof page.url === 'string' ? page.url : ''
  const lastEdited = typeof page.last_edited_time === 'string' ? page.last_edited_time : ''
  const props = isRecord(page.properties) ? page.properties : {}

  let title = ''
  let externalStatus: string | undefined
  let priority: string | undefined
  let assignee: string | undefined
  let uniqueIdKey: string | undefined
  const labels: string[] = []
  const extraTextParts: string[] = []

  for (const [name, prop] of Object.entries(props)) {
    if (!isRecord(prop)) {
      continue
    }
    const type = prop.type
    if (type === 'title') {
      title = richTextToPlain(prop.title).trim()
      continue
    }
    if (
      type === 'unique_id' &&
      isRecord(prop.unique_id) &&
      typeof prop.unique_id.number === 'number'
    ) {
      const prefix = typeof prop.unique_id.prefix === 'string' ? prop.unique_id.prefix : null
      uniqueIdKey = prefix ? `${prefix}-${prop.unique_id.number}` : `#${prop.unique_id.number}`
      continue
    }
    if (name === statusPropertyName) {
      if (type === 'status' && isRecord(prop.status) && typeof prop.status.name === 'string') {
        externalStatus = prop.status.name
      } else if (
        type === 'select' &&
        isRecord(prop.select) &&
        typeof prop.select.name === 'string'
      ) {
        externalStatus = prop.select.name
      }
      continue
    }
    if (type === 'select' && isRecord(prop.select) && typeof prop.select.name === 'string') {
      if (/priority|severity|urgency/i.test(name)) {
        priority = prop.select.name
      } else {
        labels.push(prop.select.name)
      }
      continue
    }
    if (type === 'multi_select' && Array.isArray(prop.multi_select)) {
      for (const opt of prop.multi_select) {
        if (isRecord(opt) && typeof opt.name === 'string') {
          labels.push(opt.name)
        }
      }
      continue
    }
    if (type === 'people' && Array.isArray(prop.people) && !assignee) {
      const first = prop.people[0]
      if (isRecord(first) && typeof first.name === 'string' && first.name.trim()) {
        assignee = first.name.trim()
      }
      continue
    }
    if (type === 'rich_text') {
      const text = richTextToPlain(prop.rich_text).trim()
      if (text) {
        extraTextParts.push(`**${name}:** ${text}`)
      }
    }
  }

  const shortId = id.replaceAll('-', '').slice(0, 8).toUpperCase()
  const updatedAt = lastEdited ? Date.parse(lastEdited) : Date.now()

  return {
    externalId: id,
    externalKey: uniqueIdKey ?? `N-${shortId}`,
    externalUrl: url,
    title: title || 'Untitled Notion page',
    externalStatus,
    priority,
    labels: [...new Set(labels)],
    assignee,
    updatedAt: Number.isFinite(updatedAt) ? updatedAt : Date.now(),
    propertySummary: extraTextParts.join('\n')
  }
}
