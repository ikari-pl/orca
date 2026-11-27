import { describe, expect, it } from 'vitest'
import { AcpAgentError } from '../transport/acp-errors'
import { VIBE_ACP_DIALECT } from './vibe-dialect'

describe('Vibe dialect', () => {
  it('maps -31001 to a rate-limited turn ending', () => {
    const result = VIBE_ACP_DIALECT.promptFailure?.(new AcpAgentError(-31001, 'Rate limited'), 0)
    expect(result?.stopReason).toBe('rate_limit')
  })

  it('reports -32000 as requiring sign-in', () => {
    expect(
      VIBE_ACP_DIALECT.authenticationRequired?.(new AcpAgentError(-32000, 'Unauthenticated'))
    ).toBe(true)
    expect(
      VIBE_ACP_DIALECT.authenticationRequired?.(new AcpAgentError(-31001, 'Rate limited'))
    ).toBe(false)
  })

  it('leaves other errors to the generic ACP handling', () => {
    expect(
      VIBE_ACP_DIALECT.promptFailure?.(new AcpAgentError(-32002, 'Anything else'), 0)
    ).toBeUndefined()
  })
})
