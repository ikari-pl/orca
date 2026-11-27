import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { homedir } from 'node:os'
import type {
  ProviderRateLimits,
  RateLimitWindow,
  UsageRateLimitFailureKind
} from '../../../../shared/agent-usage/rate-limits/rate-limit-types'

type VibeWhoamiEntry = {
  plan_type?: string
  plan_name?: string
  organization_kind?: string
  customer_id?: string
  api_base?: string
  vibe_base?: string
}

type VibeWhoamiCache = Record<string, { payload?: VibeWhoamiEntry; stored_at_timestamp?: number }>

function vibeHome(): string {
  return process.env.VIBE_HOME ?? join(homedir(), '.vibe')
}

export function hasVibeApiKey(): boolean {
  return Boolean(process.env.MISTRAL_API_KEY)
}

/** Vibe persists an API key to the OS keyring, with ~/.vibe/.env as its plaintext fallback. */
async function hasStoredVibeApiKey(): Promise<boolean> {
  try {
    const env = await readFile(join(vibeHome(), '.env'), 'utf-8')
    return /^MISTRAL_API_KEY=.+$/mu.test(env)
  } catch {
    return false
  }
}

/** Latest entry of vibe's whoami cache; null when absent or unreadable. */
export async function readVibeWhoamiCache(): Promise<VibeWhoamiEntry | null> {
  try {
    const raw = await readFile(join(vibeHome(), 'whoami_cache.json'), 'utf8')
    const parsed: VibeWhoamiCache = JSON.parse(raw)
    let latest: VibeWhoamiEntry | null = null
    let latestTs = 0
    for (const entry of Object.values(parsed)) {
      const ts = entry.stored_at_timestamp ?? 0
      if (ts > latestTs && entry.payload) {
        latest = entry.payload
        latestTs = ts
      }
    }
    return latest
  } catch {
    return null
  }
}

function unavailable(
  error: string,
  failureKind: UsageRateLimitFailureKind = 'missing-credentials'
): ProviderRateLimits {
  return {
    provider: 'mistral-vibe',
    session: null,
    weekly: null,
    monthly: null,
    updatedAt: Date.now(),
    error,
    status: 'unavailable',
    usageMetadata: { source: 'cli', failureKind }
  }
}

function ok(planType: string | null, monthly: RateLimitWindow | null): ProviderRateLimits {
  return {
    provider: 'mistral-vibe',
    session: null,
    weekly: null,
    monthly,
    planType,
    updatedAt: Date.now(),
    error: null,
    status: 'ok',
    usageMetadata: { source: 'cli' }
  }
}

/** Auth presence: a whoami entry, an env key, or the key's plaintext fallback on disk. */
export async function vibeAuthConfigured(whoami: VibeWhoamiEntry | null): Promise<boolean> {
  return whoami !== null || hasVibeApiKey() || (await hasStoredVibeApiKey())
}

/**
 * Fetch Mistral Vibe usage. Plan info comes from vibe's local whoami cache. Real usage windows
 * are out of reach for now: browser-auth and API-key tokens live in the OS keyring, which Orca
 * does not read, and the only per-session usage vibe reports flows to the chat itself via ACP
 * usage_update. Windows stay null until vibe exposes an authenticated budget endpoint on disk.
 */
export async function fetchMistralVibeRateLimits(
  whoami: VibeWhoamiEntry | null
): Promise<ProviderRateLimits> {
  const apiKey = hasVibeApiKey() || (await hasStoredVibeApiKey())

  if (!whoami && !apiKey) {
    return unavailable(
      'Mistral Vibe is not signed in. Run vibe to sign in via Mistral AI Studio, or set MISTRAL_API_KEY.'
    )
  }

  const planType = whoami?.plan_name ?? (apiKey ? 'API' : null)
  return ok(planType, null)
}

export type { VibeWhoamiEntry }
