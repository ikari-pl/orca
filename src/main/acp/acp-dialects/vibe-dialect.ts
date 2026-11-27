import type { AcpAgentError } from '../transport/acp-errors'
import { readAcpPermissionRequest } from '../protocol/acp-permission-requests'
import { acpPermissionPresentation } from '../requests/acp-timeline-requests'
import type { AcpDialect, AcpRequestPresentation } from './acp-dialect'

const APPROVAL_NAME = /^Requesting (?:approval|permission) to (.+)$/iu
const REQUEST_MAX_CHARS = 512

// Vibe sends permission requests as session/request_permission notifications, naming the
// command in the tool call's text content.
function approvalRequest(method: string, params: unknown): AcpRequestPresentation | undefined {
  const request =
    method === 'session/request_permission' ? readAcpPermissionRequest(params, () => {}) : null
  const name = request?.toolCall.content
    ?.map((block) =>
      block.type === 'content' && block.content.type === 'text'
        ? APPROVAL_NAME.exec(block.content.text)?.[1]?.trim()
        : undefined
    )
    .find(Boolean)
  return name ? acpPermissionPresentation(params, name.slice(0, REQUEST_MAX_CHARS)) : undefined
}

// Vibe reports a user stop during a pending approval as error -32000 with a cancellation message.
const CANCELLED_ERROR_CODE = -32000

function promptFailure(error: AcpAgentError): { stopReason: 'cancelled' } | undefined {
  if (error.code === CANCELLED_ERROR_CODE && error.message?.toLowerCase().includes('cancelled')) {
    return { stopReason: 'cancelled' }
  }
  return undefined
}

export const VIBE_ACP_DIALECT: AcpDialect = {
  // Vibe supports ACP form-based elicitation for questions.
  clientCapabilities: { elicitation: { form: {} } },
  request: approvalRequest,
  promptFailure
}
