import {
  resumeInvocationFromOptions,
  sessionFileResumeTargetMatches,
  type StructuredAgentSessionHistory
} from '../native-chat/conversation-adoption/structured-agent-cli-conversations'

// Mistral Vibe stores sessions and sign-in under ~/.vibe (or VIBE_HOME). The ACP server
// (vibe-acp) and the interactive CLI (vibe) share the app-server's session store and ids.
// The CLI resumes with `vibe --resume <uuid>`; a bare --resume opens its session picker.
export const VIBE_SESSION_HISTORY: StructuredAgentSessionHistory = {
  rowAgents: ['mistral-vibe'],
  rowSessionId: (link) => link.handle.nativeId,
  parseResumeArgs: (args) =>
    resumeInvocationFromOptions(args, {
      targetless: ['--resume'],
      markers: ['--resume']
    }),
  resumeTargetMatches: sessionFileResumeTargetMatches
}
