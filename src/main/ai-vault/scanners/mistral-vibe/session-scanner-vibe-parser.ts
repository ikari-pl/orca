import { basename, dirname, join } from 'node:path'
import { waitForAiVaultScan } from '../../scan-lifecycle/ai-vault-scan-cancellation'
import { wslGatedReadFile } from '../../../native-chat/transcript-filesystem/wsl-transcript-fs-access'
import type { AiVaultSession } from '../../../../shared/ai-vault/contracts/ai-vault-types'
import type { FileWithMtime, SessionAccumulator } from '../../session-scanner-types'
import type { TranscriptMessageSink } from '../../transcripts/session-transcript-consumers'
import type { SkippedTranscriptRecord } from '../../transcripts/session-transcript-record-budget'
import {
  createAccumulator,
  finalizeSession,
  updateTimeline
} from '../../parsing/session-scanner-accumulator'
import { addSessionContent } from '../../parsing/session-scanner-messages'
import { asRecord } from '../../parsing/session-record-fields'
import { extractString } from '../../../../shared/text/trimmed-string'
import { parseJsonObject } from '../../parsing/session-json-object'
import { normalizeTitleText } from '../../parsing/session-scanner-text-normalization'
import { numberValue } from '../../parsing/session-scanner-token-values'

// Vibe writes each session to ~/.vibe/logs/session/session_<ts>_<short-id>/ with meta.json
// (session_id, environment.working_directory, start_time, stats) and messages.jsonl lines
// { role, content, message_id }; content is a string or a list of { text } parts.
const META_FILE = 'meta.json'

type VibeMessage = {
  role: string | null
  text: string
}

function vibeMessageText(value: unknown): string | null {
  if (typeof value === 'string') {
    return value.length > 0 ? value : null
  }
  const parts: string[] = []
  for (const block of Array.isArray(value) ? value : []) {
    const text = extractString(asRecord(block)?.text)
    if (text) {
      parts.push(text)
    }
  }
  return parts.length > 0 ? parts.join('\n') : null
}

function parseVibeMessage(line: string): VibeMessage | null {
  const record = parseJsonObject(line)
  if (!record) {
    return null
  }
  const text = vibeMessageText(record.content)
  if (!text) {
    return null
  }
  return { role: extractString(record.role), text }
}

function foldVibeMeta(accumulator: SessionAccumulator, meta: Record<string, unknown> | null): void {
  if (!meta) {
    return
  }
  const environment = asRecord(meta.environment)
  accumulator.cwd ??= extractString(environment?.working_directory)
  updateTimeline(accumulator, extractString(meta.start_time))
  updateTimeline(accumulator, extractString(meta.end_time))
  const stats = asRecord(meta.stats)
  accumulator.totalTokens +=
    numberValue(stats?.session_prompt_tokens) + numberValue(stats?.session_completion_tokens)
}

export async function parseVibeSessionFile(
  file: FileWithMtime,
  platform: NodeJS.Platform = process.platform,
  messages?: TranscriptMessageSink,
  _onSkippedRecords?: (records: SkippedTranscriptRecord[]) => void,
  signal?: AbortSignal
): Promise<AiVaultSession | null> {
  const metaContent = await waitForAiVaultScan(
    wslGatedReadFile(join(dirname(file.path), META_FILE), 'utf-8', 'scan', signal),
    signal
  ).catch(() => null)
  const meta = metaContent ? parseJsonObject(metaContent) : null
  const content = await waitForAiVaultScan(
    wslGatedReadFile(file.path, 'utf-8', 'scan', signal),
    signal
  )
  const accumulator = createAccumulator({
    agent: 'mistral-vibe',
    file,
    sessionId: extractString(meta?.session_id) ?? basename(dirname(file.path)),
    messages
  })
  foldVibeMeta(accumulator, meta)
  for (const line of content.split('\n')) {
    if (!line.trim()) {
      continue
    }
    const message = parseVibeMessage(line)
    if (!message) {
      continue
    }
    if (message.role === 'user') {
      accumulator.messageCount++
      accumulator.title ??= normalizeTitleText(message.text)
      addSessionContent(accumulator, 'user', message.text)
    } else if (message.role === 'assistant') {
      accumulator.messageCount++
      addSessionContent(accumulator, 'assistant', message.text)
    }
    await waitForAiVaultScan(messages?.drain?.() ?? Promise.resolve(), signal)
  }
  return finalizeSession(accumulator, platform)
}
