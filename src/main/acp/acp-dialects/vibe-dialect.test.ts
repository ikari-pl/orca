import { describe, expect, it } from 'vitest'
import { AcpAgentError } from '../transport/acp-errors'
import { VIBE_ACP_DIALECT } from './vibe-dialect'

describe('Vibe dialect', () => {
  it('extracts the command name from a permission request', () => {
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
    expect(result?.body).toMatchObject({
      kind: 'approval',
      description: 'run: echo hello'
    })
  })

  it('returns undefined for non-permission methods', () => {
    expect(VIBE_ACP_DIALECT.request?.('some/other_method', {})).toBeUndefined()
  })

  it('maps a -32000 cancellation to a cancelled turn ending', () => {
    const result = VIBE_ACP_DIALECT.promptFailure?.(
      new AcpAgentError(-32000, 'Cancelled by user'),
      0
    )
    expect(result?.stopReason).toBe('cancelled')
  })

  it('leaves other errors to the generic ACP handling', () => {
    const result = VIBE_ACP_DIALECT.promptFailure?.(new AcpAgentError(-32000, 'Session lost'), 0)
    expect(result).toBeUndefined()
  })
})
