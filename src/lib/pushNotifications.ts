import { supabase } from './supabase'

const SERVICE_WORKER_PATH = '/sw.js'

export interface PushEnvironmentStatus {
  supported: boolean
  needsIosHomeScreen: boolean
  missingVapidKey: boolean
  permission: NotificationPermission | 'unsupported'
}

export interface CurrentDevicePushState {
  environment: PushEnvironmentStatus
  enabled: boolean
  endpoint: string | null
}

export interface PushActionResult {
  ok: boolean
  enabled?: boolean
  endpoint?: string | null
  message: string
}

function getVapidPublicKey(): string {
  const fromEnv = (import.meta.env.VITE_VAPID_PUBLIC_KEY ?? '').trim()
  if (fromEnv) return fromEnv
  if (typeof window !== 'undefined') {
    const runtimeKey = (
      window as Window & { __YK_TEST_VAPID_PUBLIC_KEY__?: string }
    ).__YK_TEST_VAPID_PUBLIC_KEY__
    if (typeof runtimeKey === 'string' && runtimeKey.trim()) {
      return runtimeKey.trim()
    }
  }
  return ''
}

function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent || ''
  return /iPad|iPhone|iPod/i.test(ua) || (ua.includes('Mac') && 'ontouchend' in document)
}

function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false
  const nav = navigator as Navigator & { standalone?: boolean }
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    nav.standalone === true
  )
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = window.atob(base64)
  const buffer = new ArrayBuffer(rawData.length)
  const outputArray = new Uint8Array(buffer)
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i)
  }
  return outputArray
}

export function getDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Web Browser'
  const ua = navigator.userAgent || ''

  let os = 'Desktop'
  if (/Android/i.test(ua)) os = 'Android'
  else if (/iPhone/i.test(ua)) os = 'iPhone'
  else if (/iPad/i.test(ua)) os = 'iPad'
  else if (/Windows/i.test(ua)) os = 'Windows'
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS'
  else if (/Linux/i.test(ua)) os = 'Linux'

  let browser = 'Browser'
  if (/Edg\//i.test(ua)) browser = 'Edge'
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome'
  else if (/Firefox\//i.test(ua)) browser = 'Firefox'
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari'

  return `${os} · ${browser}`
}

export function getPushEnvironmentStatus(): PushEnvironmentStatus {
  if (typeof window === 'undefined') {
    return {
      supported: false,
      needsIosHomeScreen: false,
      missingVapidKey: true,
      permission: 'unsupported',
    }
  }

  const hasNotification = 'Notification' in window
  const hasServiceWorker = 'serviceWorker' in navigator
  const hasPushManager = 'PushManager' in window
  const needsIosHomeScreen = isIosDevice() && !isStandaloneMode()
  const missingVapidKey = !getVapidPublicKey()
  const supported = hasNotification && hasServiceWorker && hasPushManager

  return {
    supported,
    needsIosHomeScreen,
    missingVapidKey,
    permission: hasNotification ? Notification.permission : 'unsupported',
  }
}

async function getOrRegisterServiceWorker(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration('/')
  if (existing) return existing
  return navigator.serviceWorker.register(SERVICE_WORKER_PATH, { scope: '/' })
}

async function getExistingSubscription(): Promise<PushSubscription | null> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null
  const reg =
    (await navigator.serviceWorker.getRegistration('/')) ??
    (await navigator.serviceWorker.getRegistration())
  if (!reg?.pushManager) return null
  return reg.pushManager.getSubscription()
}

/**
 * Idempotently stores a browser PushSubscription for the signed-in user.
 * `upsert_push_subscription` uses ON CONFLICT (endpoint), so repeated calls never
 * create duplicate rows.
 */
async function saveSubscriptionForUser(
  userId: string,
  subscription: PushSubscription
): Promise<{ ok: boolean; endpoint: string; message?: string }> {
  const json = subscription.toJSON()
  const endpoint = subscription.endpoint || json.endpoint || ''
  const p256dh = json.keys?.p256dh || ''
  const auth = json.keys?.auth || ''

  if (!endpoint || !p256dh || !auth) {
    return { ok: false, endpoint, message: 'Could not read push subscription keys from this browser.' }
  }

  const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : null
  const deviceLabel = getDeviceLabel()

  const { error: rpcError } = await supabase.rpc('upsert_push_subscription', {
    p_endpoint: endpoint,
    p_p256dh: p256dh,
    p_auth: auth,
    p_user_agent: userAgent,
    p_device_label: deviceLabel,
  })

  if (!rpcError) return { ok: true, endpoint }

  // Fallback for environments where the RPC hasn't been installed
  const { error: upsertError } = await supabase.from('push_subscriptions').upsert(
    {
      user_id: userId,
      endpoint,
      p256dh,
      auth,
      user_agent: userAgent,
      device_label: deviceLabel,
      is_active: true,
      last_used_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'endpoint' }
  )

  if (upsertError) {
    return { ok: false, endpoint, message: upsertError.message || rpcError.message }
  }
  return { ok: true, endpoint }
}

export async function getCurrentDevicePushState(userId: string): Promise<CurrentDevicePushState> {
  const environment = getPushEnvironmentStatus()
  if (!environment.supported || environment.permission !== 'granted') {
    return { environment, enabled: false, endpoint: null }
  }

  try {
    // A browser subscription only exists if the user enabled push on this device
    // and has not disabled it (disable/sign-out both call unsubscribe()).
    const subscription = await getExistingSubscription()
    if (!subscription?.endpoint) {
      return { environment, enabled: false, endpoint: null }
    }

    const { data, error } = await supabase
      .from('push_subscriptions')
      .select('id')
      .eq('user_id', userId)
      .eq('endpoint', subscription.endpoint)
      .eq('is_active', true)
      .maybeSingle()

    if (!error && data) {
      return { environment, enabled: true, endpoint: subscription.endpoint }
    }

    // Browser is still subscribed but the server row is missing or unreadable for
    // this user: re-link it idempotently instead of falsely showing "Off".
    const saved = await saveSubscriptionForUser(userId, subscription)
    return { environment, enabled: saved.ok, endpoint: subscription.endpoint }
  } catch {
    return { environment, enabled: false, endpoint: null }
  }
}

export async function enableDevicePushNotifications(userId: string): Promise<PushActionResult> {
  const environment = getPushEnvironmentStatus()

  if (environment.needsIosHomeScreen) {
    return {
      ok: false,
      enabled: false,
      message: 'On iPhone, tap Share → "Add to Home Screen", then open the app to enable push notifications.',
    }
  }

  if (!environment.supported) {
    return {
      ok: false,
      enabled: false,
      message: 'Push notifications are not supported on this browser.',
    }
  }

  const vapidPublicKey = getVapidPublicKey()
  if (!vapidPublicKey) {
    return {
      ok: false,
      enabled: false,
      message: 'Push notifications are not configured yet (missing VAPID public key).',
    }
  }

  const permission =
    Notification.permission === 'granted'
      ? 'granted'
      : await Notification.requestPermission()

  if (permission !== 'granted') {
    return {
      ok: false,
      enabled: false,
      message:
        permission === 'denied'
          ? 'Notifications are blocked in your browser settings.'
          : 'Notification permission was dismissed.',
    }
  }

  try {
    const registration = await getOrRegisterServiceWorker()
    const readyRegistration = (await navigator.serviceWorker.ready) || registration

    let subscription = await readyRegistration.pushManager.getSubscription()
    if (!subscription) {
      subscription = await readyRegistration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
      })
    }

    const saved = await saveSubscriptionForUser(userId, subscription)
    if (!saved.ok) {
      return {
        ok: false,
        enabled: false,
        message: saved.message || 'Failed to save push subscription.',
      }
    }

    return {
      ok: true,
      enabled: true,
      endpoint: saved.endpoint,
      message: 'Push notifications enabled on this device.',
    }
  } catch (err) {
    return {
      ok: false,
      enabled: false,
      message: err instanceof Error ? err.message : 'Failed to enable push notifications.',
    }
  }
}

export async function disableDevicePushNotifications(userId: string): Promise<PushActionResult> {
  try {
    const subscription = await getExistingSubscription()
    const endpoint = subscription?.endpoint ?? null

    if (endpoint) {
      const { error: deleteError } = await supabase
        .from('push_subscriptions')
        .delete()
        .eq('user_id', userId)
        .eq('endpoint', endpoint)

      if (deleteError) {
        return { ok: false, enabled: true, endpoint, message: deleteError.message }
      }
    }

    if (subscription) {
      await subscription.unsubscribe()
    }

    return {
      ok: true,
      enabled: false,
      endpoint: null,
      message: 'Push notifications disabled on this device.',
    }
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Failed to disable push notifications.',
    }
  }
}

/**
 * Best-effort cleanup when signing out so a shared browser/laptop cannot keep delivering
 * the previous user's notifications to the next person who signs in.
 */
export async function deactivateCurrentDevicePushOnSignOut(userId: string): Promise<void> {
  const subscription = await getExistingSubscription()
  if (!subscription?.endpoint) return

  await supabase
    .from('push_subscriptions')
    .delete()
    .eq('user_id', userId)
    .eq('endpoint', subscription.endpoint)

  await subscription.unsubscribe().catch(() => undefined)
}

export async function sendTestPushNotification(): Promise<PushActionResult> {
  try {
    const { data, error } = await supabase.functions.invoke('send-push-notification', {
      body: { mode: 'test' },
    })

    if (error) {
      return {
        ok: false,
        message: error.message || 'Could not send test push notification.',
      }
    }

    const sent = Number((data as { sent?: number } | null)?.sent ?? 0)
    if (sent > 0) {
      return {
        ok: true,
        message: `Test notification sent to ${sent} active ${sent === 1 ? 'device' : 'devices'}.`,
      }
    }

    return {
      ok: false,
      message: 'No active push devices received the test notification.',
    }
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Could not send test push notification.',
    }
  }
}
