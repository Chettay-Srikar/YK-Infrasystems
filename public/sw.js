/* YK Infra Systems — Web Push Service Worker (no fetch interception) */

const DEFAULT_ICON = '/yk-infra-logo.jpg'
const DEFAULT_URL = '/'

self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

function sanitizeUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return DEFAULT_URL
  const trimmed = rawUrl.trim()
  try {
    const resolved = new URL(trimmed, self.location.origin)
    if (resolved.origin !== self.location.origin) return DEFAULT_URL
    return `${resolved.pathname}${resolved.search}${resolved.hash}`
  } catch {
    return DEFAULT_URL
  }
}

self.addEventListener('push', (event) => {
  let payload = {}
  if (event.data) {
    try {
      payload = event.data.json()
    } catch {
      payload = { body: event.data.text() }
    }
  }

  const title =
    typeof payload.title === 'string' && payload.title.trim()
      ? payload.title.trim()
      : 'YK Infra Systems'
  const body = typeof payload.body === 'string' ? payload.body : ''
  const url = sanitizeUrl(payload.url)
  const tag = typeof payload.tag === 'string' && payload.tag.trim() ? payload.tag.trim() : undefined
  const icon =
    typeof payload.icon === 'string' && payload.icon.trim() ? payload.icon.trim() : DEFAULT_ICON
  const badge =
    typeof payload.badge === 'string' && payload.badge.trim() ? payload.badge.trim() : DEFAULT_ICON

  const options = {
    body,
    icon,
    badge,
    tag,
    renotify: false,
    data: { url },
  }

  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const targetUrl = sanitizeUrl(event.notification?.data?.url)
  const absoluteTarget = new URL(targetUrl, self.location.origin).href

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          return client.focus().then((focused) => {
            const activeClient = focused || client
            if ('navigate' in activeClient && activeClient.url !== absoluteTarget) {
              return activeClient.navigate(absoluteTarget).catch(() => activeClient)
            }
            return activeClient
          })
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(absoluteTarget)
      }
      return undefined
    })
  )
})
