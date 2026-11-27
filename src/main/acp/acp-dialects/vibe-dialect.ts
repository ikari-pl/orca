import type { AcpAgentError } from '../transport/acp-errors'
import type { AcpDialect, AcpTurnEnding } from './acp-dialect'

// vibe/acp/exceptions.py: -32000 is UNAUTHENTICATED and -31001 is RATE_LIMITED.
// A user stop never errors: the prompt response carries stopReason 'cancelled' itself.
const UNAUTHENTICATED_ERROR_CODE = -32000
const RATE_LIMITED_ERROR_CODE = -31001

function promptFailure(
  error: AcpAgentError
): Pick<AcpTurnEnding, 'stopReason' | 'failureDetail'> | undefined {
  if (error.code === RATE_LIMITED_ERROR_CODE) {
    return { stopReason: 'rate_limit' }
  }
  return undefined
}

export const VIBE_ACP_DIALECT: AcpDialect = {
  // Vibe asks questions through ACP form-based elicitation (create_elicitation).
  clientCapabilities: { elicitation: { form: {} } },
  // Permission requests reference their tool call by id only; the timeline already
  // shows that tool call's own row, so the generic approval card names it.
  promptFailure,
  authenticationRequired: (error) => error.code === UNAUTHENTICATED_ERROR_CODE
}
