import { describe, expect, it } from 'vitest'
import { AcpAgentError } from '../transport/acp-errors'
import { VIBE_ACP_DIALECT } from './vibe-dialect'

describe('Vibe dialect', () => {
  it('advertises form elicitation only', () => {
    expect(VIBE_ACP_DIALECT.clientCapabilities).toEqual({ elicitation: { form: {} } })
  })

  it('request returns undefined for non-permission methods', () => {
    const result = VIBE_ACP_DIALECT.request?.('some/other_method', {})
    expect(result).toBeUndefined()
  })

  it('request returns undefined for malformed permission params', () => {
    const result = VIBE_ACP_DIALECT.request?.('session/request_permission', { nope: true })
    expect(result).toBeUndefined()
  })

  it('request falls back to the toolCallId when no action line matches (vibe-acp 3.1.x sends no content)', () => {
    const result = VIBE_ACP_DIALECT.request?.('session/request_permission', {
      sessionId: 'session-1',
      requestId: 'req-1',
      toolCall: {
        toolCallId: 'shell',
        name: 'shell',
        status: 'pending',
        content: [{ type: 'content', content: { type: 'text', text: 'some other text' } }]
      },
      options: []
    })
    expect(result?.body).toMatchObject({ kind: 'approval', description: 'shell' })
  })

  it('request falls back to the toolCall title when no action line matches and no content is sent', () => {
    const result = VIBE_ACP_DIALECT.request?.('session/request_permission', {
      sessionId: 'session-1',
      requestId: 'req-1',
      toolCall: {
        toolCallId: 'call-1',
        title: 'Run shell command',
        status: 'pending'
      },
      options: []
    })
    expect(result?.body).toMatchObject({ kind: 'approval', description: 'Run shell command' })
  })

  it('request presents the approval name from session/request_permission', () => {
    const result = VIBE_ACP_DIALECT.request?.('session/request_permission', {
      sessionId: 'session-1',
      requestId: 'req-1',
      toolCall: {
        toolCallId: 'call-1',
        name: 'shell',
        status: 'pending',
        content: [
          {
            type: 'content',
            content: { type: 'text', text: 'Requesting approval to run: echo hello' }
          }
        ]
      },
      options: []
    })
    expect(result?.body).toMatchObject({ kind: 'approval', description: 'run: echo hello' })
  })

  it('request truncates a long approval name to 512 characters', () => {
    const longCommand = `run: ${'x'.repeat(600)}`
    const result = VIBE_ACP_DIALECT.request?.('session/request_permission', {
      sessionId: 'session-1',
      toolCall: {
        toolCallId: 'call-1',
        content: [
          {
            type: 'content',
            content: { type: 'text', text: `Requesting permission to ${longCommand}` }
          }
        ]
      },
      options: []
    })
    if (result?.body.kind !== 'approval') {
      throw new Error('expected an approval body')
    }
    expect(result.body.description).toHaveLength(512)
  })

  it('promptFailure maps the JSON-RPC cancel code to a cancelled turn', () => {
    const result = VIBE_ACP_DIALECT.promptFailure?.(
      new AcpAgentError(-32800, 'Request cancelled'),
      0
    )
    expect(result?.stopReason).toBe('cancelled')
  })

  it('promptFailure does not trust the message text: only the reserved cancel code counts', () => {
    for (const message of ['Cancelled by user', 'canceled by the user']) {
      const result = VIBE_ACP_DIALECT.promptFailure?.(new AcpAgentError(-32000, message), 0)
      expect(result).toBeUndefined()
    }
  })

  it('promptFailure leaves other errors to the default handling', () => {
    for (const message of [
      'rate limited',
      'cannot cancel: rate limit exceeded',
      'task cancelled by hook'
    ]) {
      const result = VIBE_ACP_DIALECT.promptFailure?.(new AcpAgentError(-32000, message), 0)
      expect(result).toBeUndefined()
    }
  })

  it('promptFailure maps code -31001 to rate_limit with parsed resetsAt', () => {
    const at = Date.parse('2026-12-10T00:00:00.000Z')
    const resetAt = '2026-12-10T01:30:00.000Z'
    const result = VIBE_ACP_DIALECT.promptFailure?.(
      new AcpAgentError(-31001, 'Usage limit exceeded', { reason: 'usage_limit', resetAt }),
      at
    )
    expect(result).toEqual({
      stopReason: 'rate_limit',
      usageLimit: { resetsAt: Date.parse(resetAt) }
    })
  })

  it('promptFailure omits usageLimit when code -31001 has missing or unparseable resetAt', () => {
    const at = Date.parse('2026-12-10T00:00:00.000Z')
    for (const data of [
      undefined,
      { reason: 'usage_limit' },
      { reason: 'usage_limit', resetAt: 'not-a-date' },
      { reason: 'other', resetAt: '2026-12-10T01:30:00.000Z' }
    ]) {
      const result = VIBE_ACP_DIALECT.promptFailure?.(
        new AcpAgentError(-31001, 'Usage limit exceeded', data),
        at
      )
      expect(result).toEqual({ stopReason: 'rate_limit' })
    }
  })

  it('normalizeToolUpdate fills null oldText from previous_content on overwrites and leaves new files null', () => {
    expect(VIBE_ACP_DIALECT.diffNullOldTextIsNewFile).toBe(true)

    const overwrite = VIBE_ACP_DIALECT.normalizeToolUpdate?.({
      toolCallId: 'call-1',
      content: [{ type: 'diff', path: 'a.ts', oldText: null, newText: 'new' }],
      rawOutput: { file_existed: true, previous_content: 'old' }
    })
    expect(overwrite?.content).toEqual([
      { type: 'diff', path: 'a.ts', oldText: 'old', newText: 'new' }
    ])

    const newFile = VIBE_ACP_DIALECT.normalizeToolUpdate?.({
      toolCallId: 'call-2',
      content: [{ type: 'diff', path: 'b.ts', oldText: null, newText: 'created' }],
      rawOutput: { file_existed: false }
    })
    expect(newFile?.content).toEqual([
      { type: 'diff', path: 'b.ts', oldText: null, newText: 'created' }
    ])
  })

  it('toolName reads _meta.tool_name when non-empty', () => {
    expect(
      VIBE_ACP_DIALECT.toolName?.({
        toolCallId: 'call-1',
        _meta: { tool_name: 'write_file' }
      })
    ).toBe('write_file')
    expect(
      VIBE_ACP_DIALECT.toolName?.({
        toolCallId: 'call-2',
        _meta: { tool_name: '' }
      })
    ).toBeUndefined()
  })

  it('skillDescription returns description only for the skill input hint', () => {
    expect(
      VIBE_ACP_DIALECT.skillDescription?.({
        name: 'my-skill',
        description: 'Does a thing',
        input: { hint: 'instructions for the skill' }
      })
    ).toBe('Does a thing')
    expect(
      VIBE_ACP_DIALECT.skillDescription?.({
        name: 'compact',
        description: 'Compact context',
        input: { hint: 'arguments' }
      })
    ).toBeNull()
    expect(
      VIBE_ACP_DIALECT.skillDescription?.({
        name: 'help',
        description: 'Show help'
      })
    ).toBeNull()
  })
})
