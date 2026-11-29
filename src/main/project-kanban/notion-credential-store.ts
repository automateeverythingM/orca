import { chmod, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { getSecretStore } from '../../shared/secure-storage/secret-store'

function getNotionTokenPath(): string {
  return join(homedir(), '.orca', 'notion-token.enc')
}

export async function saveNotionToken(token: string): Promise<void> {
  const trimmed = token.trim()
  if (!trimmed) {
    throw new Error('Notion integration token cannot be empty.')
  }
  const filePath = getNotionTokenPath()
  await mkdir(dirname(filePath), { recursive: true })
  const secretStore = getSecretStore()
  const payload = secretStore.isEncryptionAvailable()
    ? secretStore.encryptString(trimmed)
    : Buffer.from(trimmed, 'utf-8')
  const tmpPath = `${filePath}.${randomUUID()}.tmp`
  await writeFile(tmpPath, payload, { mode: 0o600 })
  await rename(tmpPath, filePath)
  try {
    await chmod(filePath, 0o600)
  } catch {
    // Best effort on platforms that ignore POSIX modes.
  }
}

export async function readNotionToken(): Promise<string | null> {
  let raw: Buffer
  try {
    raw = await readFile(getNotionTokenPath())
  } catch {
    return null
  }
  if (raw.length === 0) {
    return null
  }
  const secretStore = getSecretStore()
  if (secretStore.isEncryptionAvailable()) {
    try {
      const decrypted = secretStore.decryptString(raw).trim()
      return decrypted.length > 0 ? decrypted : null
    } catch {
      // Fallback for tokens saved before OS keychain encryption became available.
    }
  }
  const utf8 = raw.toString('utf-8').trim()
  if (!utf8 || hasControlChar(utf8)) {
    return null
  }
  return utf8
}

function hasControlChar(text: string): boolean {
  for (let index = 0; index < text.length; index += 1) {
    if (text.charCodeAt(index) < 32) {
      return true
    }
  }
  return false
}

export async function deleteNotionToken(): Promise<void> {
  try {
    await unlink(getNotionTokenPath())
  } catch {
    // Missing token file is already disconnected.
  }
}
