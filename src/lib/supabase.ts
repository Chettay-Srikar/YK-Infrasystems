import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'Missing Supabase environment variables. Please set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.local.'
  )
}

const PROXIED_SUPABASE_ORIGIN = 'https://bxznxfdfaqzjjnrpisio.supabase.co'

function resolveClientConfig(configuredUrl: string): { url: string; storageKey?: string } {
  const normalizedUrl = configuredUrl.replace(/\/+$/, '')

  if (typeof window === 'undefined') {
    return { url: normalizedUrl }
  }

  const matchesProxiedOrigin = normalizedUrl.toLowerCase() === PROXIED_SUPABASE_ORIGIN

  // Route Supabase requests through the first-party `/supabase/*` proxy (Vercel rewrite in
  // production and Vite dev proxy on localhost) so admins and technicians on ISPs blocking
  // `*.supabase.co` DNS can sign in reliably without changing browser/OS DNS settings.
  if (matchesProxiedOrigin) {
    let storageKey: string | undefined
    try {
      const ref = new URL(normalizedUrl).hostname.split('.')[0]
      if (ref) storageKey = `sb-${ref}-auth-token`
    } catch {
      storageKey = undefined
    }
    return {
      url: `${window.location.origin}/supabase`,
      storageKey,
    }
  }

  return { url: normalizedUrl }
}

const clientConfig = resolveClientConfig(supabaseUrl)

export const supabase = createClient(
  clientConfig.url,
  supabaseAnonKey,
  clientConfig.storageKey ? { auth: { storageKey: clientConfig.storageKey } } : undefined
)
