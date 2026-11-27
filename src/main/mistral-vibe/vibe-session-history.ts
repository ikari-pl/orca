import {
  sessionFileResumeTargetMatches,
  type StructuredAgentResumeInvocation,
  type StructuredAgentSessionHistory
} from '../native-chat/conversation-adoption/structured-agent-cli-conversations'

// Mistral Vibe stores sessions and sign-in under ~/.vibe (or VIBE_HOME). The ACP server
// (vibe-acp) and the interactive CLI (vibe) share the app-server's session store and ids.
// The CLI resumes with `vibe --resume <uuid>`; a bare --resume opens its session picker.
function parseVibeResumeArgs(args: readonly string[]): StructuredAgentResumeInvocation | null {
  const index = args.findIndex(
    (token) => token.toLowerCase() === '--resume' || token.toLowerCase().startsWith('--resume=')
  )
  if (index === -1) {
    return null
  }
  const token = args[index]
  if (token.includes('=')) {
    const inline = token.slice(token.indexOf('=') + 1)
    return { target: inline.length > 0 ? inline : null }
  }
  const next = args[index + 1]
  // A bare --resume opens the picker; a following non-flag token resumes that session.
  return { target: next && !next.startsWith('-') ? next : null }
}

export const VIBE_SESSION_HISTORY: StructuredAgentSessionHistory = {
  rowAgents: ['mistral-vibe'],
  rowSessionId: (link) => link.handle.nativeId,
  parseResumeArgs: parseVibeResumeArgs,
  resumeTargetMatches: sessionFileResumeTargetMatches
}
