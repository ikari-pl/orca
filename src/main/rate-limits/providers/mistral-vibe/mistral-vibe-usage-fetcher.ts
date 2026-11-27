import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { homedir } from 'node:os'
import type {
  ProviderRateLimits,
  RateLimitWindow
} from '../../../../../shared/agent-usage/rate-limits/rate-limit-types'

type VibeWhoamiEntry = {
  plan_type?: string
  plan_name?: string
  organization_kind?: string
  customer_id?: string
  api_base?: string
  vibe_base?: string
}

type VibeWhoamiCache = Record<string, { payload?: VibeWhoamiEntry }>

// Reserved for future platform billing API integration.
// type BillingBudget = {
//   vibe_budget?: {
//     usage_percentage?: number
//     initial_budget?: number
//     reset_at?: string | null
//     payg_enabled?: boolean | null
//   } | null
// }
//
// type BillingSubscription = {
//   plan_name?: string
//   vibe_payg_enabled?: boolean | null
// }

function vibeHome(): string {
  return process.env.VIBE_HOME ?? join(homedir(), '.vibe')
}

async function readWhoamiCache(): Promise<VibeWhoamiEntry | null> {
  try {
    const raw = await readFile(join(vibeHome(), 'whoami_cache.json'), 'utf8')
    const parsed = JSON.parse(raw) as VibeWhoamiCache
    // Pick the most recent entry
    let latest: VibeWhoamiEntry | null = null
    let latestTs = 0
    for (const entry of Object.values(parsed)) {
      const ts = (entry as { stored_at_timestamp?: number }).stored_at_timestamp ?? 0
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

function hasApiKey(): boolean {
  return Boolean(process.env.MISTRAL_API_KEY)
}

function unavailable(error: string, failureKind?: string): ProviderRateLimits {
  return {
    provider: 'mistral-vibe',
    session: null,
    weekly: null,
    monthly: null,
    updatedAt: Date.now(),
    error,
    status: 'unavailable',
    usageMetadata: {
      source: 'cli',
      failureKind: (failureKind as never) ?? 'missing-credentials'
    }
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

/** Fetch Mistral Vibe usage. Reads local vibe config for plan info; billing API needs OAuth. */
export async function fetchMistralVibeRateLimits(): Promise<ProviderRateLimits> {
  const whoami = await readWhoamiCache()
  const apiKey = hasApiKey()

  if (!whoami && !apiKey) {
    return unavailable('Mistral Vibe is not signed in. Run vibe to sign in via Mistral AI Studio, or set MISTRAL_API_KEY.')
  }

  const planType = whoami?.plan_name ?? (apiKey ? 'API' : null)

  // TODO: call platform billing API (https://chat.mistral.ai/v1/billing/budget) with OAuth token
  // from keychain for real usage data. For now, show plan info without usage windows.
  return ok(planType, null)
}

/** Whether vibe has any auth configured (API key env or stored sign-in). */
export async function mistralVibeAuthConfigured(): Promise<boolean> {
  if (hasApiKey()) {
    return true
  }
  try {
    await readFile(join(vibeHome(), 'whoami_cache.json'), 'utf8')
    return true
  } catch {
    return false
  }
}
