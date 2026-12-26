import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-push-webhook-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

interface NotificationRow {
  id: string
  user_id: string
  type?: string
  title?: string
  body?: string | null
  link?: string | null
}

interface PushSubscriptionRow {
  id: string
  endpoint: string
  p256dh: string
  auth: string
}

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  })
}

function sanitizeLinkForRole(link: string | null | undefined, role: string | null): string {
  const fallback = role === 'worker' ? '/worker/notifications' : '/admin/notifications'
  if (!link || typeof link !== 'string' || !link.startsWith('/')) return fallback
  if (role === 'worker' && !link.startsWith('/worker')) return fallback
  return link
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let mismatch = 0
  for (let i = 0; i < a.length; i += 1) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return mismatch === 0
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS })
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405)
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const vapidPublicKey = Deno.env.get('VAPID_PUBLIC_KEY')
  const vapidPrivateKey = Deno.env.get('VAPID_PRIVATE_KEY')
  const vapidSubject = Deno.env.get('VAPID_SUBJECT') || 'mailto:ykinfrasystems@gmail.com'
  const webhookSecret = Deno.env.get('PUSH_WEBHOOK_SECRET') || ''

  if (!supabaseUrl || !serviceRoleKey || !vapidPublicKey || !vapidPrivateKey) {
    return jsonResponse(
      { error: 'Push notification Edge Function secrets are not fully configured.' },
      500
    )
  }

  webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey)
  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  let payload: Record<string, unknown>
  try {
    payload = (await req.json()) as Record<string, unknown>
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400)
  }

  let targetUserId: string | null = null
  let pushTitle = 'YK Infra Systems'
  let pushBody = ''
  let pushTag: string | undefined
  let rawLink: string | null = null

  const providedSecret = req.headers.get('x-push-webhook-secret') || ''
  const isWebhookRequest =
    Boolean(webhookSecret) &&
    Boolean(providedSecret) &&
    constantTimeEqual(providedSecret, webhookSecret)

  if (isWebhookRequest) {
    const eventType = String(payload.type || '').toUpperCase()
    const table = String(payload.table || '')
    const record = payload.record as NotificationRow | undefined

    if (eventType !== 'INSERT' || table !== 'notifications' || !record?.user_id || !record?.id) {
      return jsonResponse({ skipped: true, reason: 'Ignored non-notification INSERT event.' }, 200)
    }

    targetUserId = record.user_id
    pushTitle = (record.title || '').trim() || 'YK Infra Systems'
    pushBody = (record.body || '').trim()
    pushTag = record.id
    rawLink = record.link ?? null
  } else {
    // Authenticated user self-test mode only
    const authHeader = req.headers.get('authorization') || req.headers.get('Authorization') || ''
    const token = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : ''
    if (!token) {
      return jsonResponse({ error: 'Unauthorized' }, 401)
    }

    const { data: authData, error: authError } = await adminClient.auth.getUser(token)
    if (authError || !authData?.user) {
      return jsonResponse({ error: 'Invalid or expired session token.' }, 401)
    }

    if (payload.mode !== 'test') {
      return jsonResponse({ error: 'Only test mode is permitted for user-initiated requests.' }, 403)
    }

    targetUserId = authData.user.id
    pushTitle = 'YK Infra Systems — Test Notification'
    pushBody = 'Push notifications are active on this device.'
    pushTag = `test-${targetUserId}`
    rawLink = null
  }

  const { data: profileRow } = await adminClient
    .from('profiles')
    .select('role, is_active')
    .eq('id', targetUserId)
    .maybeSingle()

  if (!profileRow || !profileRow.is_active) {
    return jsonResponse({ sent: 0, skipped: true, reason: 'Target user inactive or not found.' })
  }

  const safeUrl = sanitizeLinkForRole(rawLink, profileRow.role ?? null)

  const { data: subscriptions, error: subError } = await adminClient
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth')
    .eq('user_id', targetUserId)
    .eq('is_active', true)

  if (subError) {
    return jsonResponse({ error: subError.message }, 500)
  }

  const activeSubs = (subscriptions ?? []) as PushSubscriptionRow[]
  if (activeSubs.length === 0) {
    return jsonResponse({ sent: 0, removed: 0, failed: 0 })
  }

  const message = JSON.stringify({
    title: pushTitle,
    body: pushBody,
    url: safeUrl,
    tag: pushTag,
    icon: '/yk-infra-logo.jpg',
    badge: '/yk-infra-logo.jpg',
  })

  let sent = 0
  let removed = 0
  let failed = 0
  const staleIds: string[] = []
  const succeededIds: string[] = []

  await Promise.all(
    activeSubs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          message,
          { TTL: 86400 }
        )
        sent += 1
        succeededIds.push(sub.id)
      } catch (err) {
        const statusCode =
          typeof err === 'object' && err !== null && 'statusCode' in err
            ? Number((err as { statusCode?: unknown }).statusCode)
            : 0
        if (statusCode === 404 || statusCode === 410) {
          staleIds.push(sub.id)
          removed += 1
        } else {
          failed += 1
        }
      }
    })
  )

  if (staleIds.length > 0) {
    await adminClient.from('push_subscriptions').delete().in('id', staleIds)
  }

  if (succeededIds.length > 0) {
    await adminClient
      .from('push_subscriptions')
      .update({ last_used_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .in('id', succeededIds)
  }

  return jsonResponse({ sent, removed, failed })
})
