import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { parseVibeSessionFile } from './session-scanner-vibe-parser'
import type { FileWithMtime } from '../../session-scanner-types'

// The exact on-disk shape vibe 3.1.x writes: meta.json plus messages.jsonl per session_* directory.
const META = JSON.stringify({
  session_id: 'bac026e6-ea3c-4848-bd9a-1a09d03f9d62',
  start_time: '2026-11-21T00:16:22.581447+00:00',
  end_time: '2026-11-21T00:17:26.362870+00:00',
  environment: { working_directory: '/Users/ikari/orca' },
  stats: { session_prompt_tokens: 57575, session_completion_tokens: 233 }
})

const MESSAGES = [
  { role: 'user', content: 'fix the flaky test', message_id: 'u1' },
  { role: 'assistant', content: 'Done, opened a PR.', message_id: 'a1' },
  { role: 'user', content: [{ text: 'review it now' }, { text: 'please' }], message_id: 'u2' },
  { role: 'tool', content: 'ignored record', message_id: 't1' }
]
  .map((message) => JSON.stringify(message))
  .join('\n')

let root: string
let sessionDir: string
let bareDir: string
let messagesPath: string
let bareMessagesPath: string

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'vibe-scan-'))
  sessionDir = join(root, 'session_20261121_001622_bac026e6')
  bareDir = join(root, 'session_20261121_010000_deadbeef')
  for (const dir of [sessionDir, bareDir]) {
    await mkdir(dir)
  }
  await writeFile(join(sessionDir, 'meta.json'), META)
  await writeFile(join(sessionDir, 'messages.jsonl'), MESSAGES)
  await writeFile(join(bareDir, 'messages.jsonl'), MESSAGES)
  messagesPath = join(sessionDir, 'messages.jsonl')
  bareMessagesPath = join(bareDir, 'messages.jsonl')
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

const MTIME_MS = 1_760_000_000_000

function file(): FileWithMtime {
  return { path: messagesPath, mtimeMs: MTIME_MS, modifiedAt: '2026-10-09T10:13:20.000Z' }
}

describe('Vibe session parser', () => {
  it('reads id, cwd, timeline and tokens from meta.json', async () => {
    const session = await parseVibeSessionFile(file())
    expect(session).toMatchObject({
      agent: 'mistral-vibe',
      sessionId: 'bac026e6-ea3c-4848-bd9a-1a09d03f9d62',
      cwd: '/Users/ikari/orca',
      title: 'fix the flaky test',
      totalTokens: 57808,
      createdAt: '2026-11-21T00:16:22.581Z',
      updatedAt: '2026-11-21T00:17:26.362Z'
    })
  })

  it('keeps user and assistant messages, dropping other roles and malformed lines', async () => {
    const session = await parseVibeSessionFile(file())
    expect(session?.messageCount).toBe(3)
    expect(session?.previewMessages.map((message) => [message.role, message.text])).toEqual([
      ['user', 'fix the flaky test'],
      ['assistant', 'Done, opened a PR.'],
      ['user', 'review it now please']
    ])
  })

  it('survives a missing or unreadable meta.json', async () => {
    const session = await parseVibeSessionFile({
      ...file(),
      path: bareMessagesPath
    })
    expect(session?.messageCount).toBe(3)
    expect(session?.sessionId).toBe('session_20261121_010000_deadbeef')
  })
})
