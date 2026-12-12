import { z } from 'zod'
import { usageLimitResetsAt } from '../../../shared/agent-session/failures/agent-session-usage-limit'
import { lazyZodSchema } from '../../../shared/schema/lazy-zod-schema'
import type { SessionConfigSelectOption, ToolCallUpdate } from '../generated/acp-protocol.generated'
import type { AcpAgentError } from '../transport/acp-errors'
import { approvalNameFromToolCall, approvalRequestPresentation } from './acp-approval-presentation'
import type {
  AcpAdvertisedEfforts,
  AcpDialect,
  AcpRequestPresentation,
  AcpTurnEnding
} from './acp-dialect'

const APPROVAL_NAME = /^Requesting (?:approval|permission) to (.+)$/iu
const SKILL_INPUT_HINT = 'instructions for the skill'

// vibe-acp 3.1.x sends no content on the permission tool call, so fall back to its title or the
// tool name it puts in toolCallId; the action line is used when a build does send content.
const approvalRequest = (method: string, params: unknown): AcpRequestPresentation | undefined =>
  approvalRequestPresentation(
    method,
    params,
    (request) =>
      approvalNameFromToolCall(APPROVAL_NAME, request) ??
      request.toolCall.title ??
      request.toolCall.toolCallId
  )

// JSON-RPC's reserved cancel code marks a cancelled turn. The message text is not trusted: the
// agent child controls it, and a provider failure that merely mentions "cancel" stays an error.
const CANCELLED_ERROR_CODE = -32800
const VIBE_RATE_LIMITED_CODE = -31001

const vibeToolMetaSchema = lazyZodSchema(() =>
  z.looseObject({
    tool_name: z.string().min(1)
  })
)

const vibeFileWriteOutputSchema = lazyZodSchema(() =>
  z.looseObject({
    file_existed: z.boolean(),
    previous_content: z.string().nullish()
  })
)

const vibeUsageLimitDataSchema = lazyZodSchema(() =>
  z.looseObject({
    reason: z.literal('usage_limit'),
    resetAt: z.string().optional()
  })
)

// Vibe emits oldText: null for every write_file; fill overwrites from rawOutput.previous_content
// so diffNullOldTextIsNewFile marks null as a new file only when rawOutput.file_existed is false.
function normalizeToolUpdate(update: ToolCallUpdate): ToolCallUpdate {
  if (!update.content?.some((block) => block.type === 'diff' && block.oldText == null)) {
    return update
  }
  const writeOutput = vibeFileWriteOutputSchema.safeParse(update.rawOutput).data
  if (writeOutput?.file_existed === false) {
    return update
  }
  const fallbackOldText =
    writeOutput?.file_existed === true ? (writeOutput.previous_content ?? '') : ''
  return {
    ...update,
    content: update.content.map((block) =>
      block.type === 'diff' && block.oldText == null
        ? { ...block, oldText: fallbackOldText }
        : block
    )
  }
}

function promptFailure(
  error: AcpAgentError,
  at: number
): Pick<AcpTurnEnding, 'stopReason' | 'usageLimit' | 'providerFailure'> | undefined {
  if (error.code === CANCELLED_ERROR_CODE) {
    return { stopReason: 'cancelled' }
  }
  if (error.code !== VIBE_RATE_LIMITED_CODE) {
    return undefined
  }
  const usageLimit = vibeUsageLimitDataSchema.safeParse(error.data).data
  const parsedReset = usageLimit?.resetAt ? Date.parse(usageLimit.resetAt) : Number.NaN
  const resetsAt = Number.isFinite(parsedReset) ? usageLimitResetsAt(parsedReset, at) : undefined
  return {
    stopReason: 'rate_limit',
    ...(resetsAt !== undefined ? { usageLimit: { resetsAt } } : {})
  }
}

const modelChoiceMetaSchema = lazyZodSchema(() =>
  z.looseObject({ thinking_levels: z.array(z.string()) })
)

// vibe-acp 3.2+ lists each model's thinking levels on its model choice; labels match its own menu.
function modelChoiceEfforts(choice: SessionConfigSelectOption): AcpAdvertisedEfforts | undefined {
  const meta = modelChoiceMetaSchema.safeParse(choice._meta)
  return meta.success
    ? {
        efforts: meta.data.thinking_levels.map((value) => ({
          value,
          label: value.charAt(0).toUpperCase() + value.slice(1)
        }))
      }
    : undefined
}

export const VIBE_ACP_DIALECT: AcpDialect = {
  clientCapabilities: { elicitation: { form: {} } },
  request: approvalRequest,
  normalizeToolUpdate,
  toolName: (update) => vibeToolMetaSchema.safeParse(update._meta).data?.tool_name,
  diffNullOldTextIsNewFile: true,
  skillDescription: ({ description, input }) =>
    input?.hint === SKILL_INPUT_HINT ? description : null,
  promptFailure,
  // vibe-acp 3.1.x gives its thinking select the category `thinking`.
  effortConfigId: 'thinking',
  modelChoiceEfforts
}
