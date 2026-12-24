import { expect, test, type Page } from '@playwright/test'
import { installSupabaseMock, MOCK_ADMIN_ID, MOCK_WORKER_ID, signInAs } from './helpers/supabaseMock'

// Valid-format P-256 uncompressed public key (base64url, 65 bytes) strictly for E2E mocking
const TEST_VAPID_PUBLIC_KEY =
  'BFh7Q5Y3d8R9k2M1n4P6q8S0u2W4y6A8c0E2g4I6k8M0o2Q4s6U8w0Y2a4C6e8G0i2K4m6O8q0S2u4W6y8A0c2E'

async function installPushBrowserMock(
  page: Page,
  options: { endpoint: string; initialPermission?: NotificationPermission; initialSubscribed?: boolean }
) {
  await page.addInitScript(
    ({ endpoint, initialPermission, initialSubscribed, vapidKey }) => {
      ;(window as unknown as Record<string, unknown>).__YK_TEST_VAPID_PUBLIC_KEY__ = vapidKey

      let currentPermission: NotificationPermission = initialPermission ?? 'default'
      let currentSub: Record<string, unknown> | null = initialSubscribed
        ? {
            endpoint,
            toJSON() {
              return {
                endpoint,
                keys: { p256dh: 'mock-p256dh-key', auth: 'mock-auth-key' },
              }
            },
            async unsubscribe() {
              currentSub = null
              return true
            },
          }
        : null

      Object.defineProperty(window, 'Notification', {
        configurable: true,
        value: class MockNotification {
          static get permission() {
            return currentPermission
          }
          static async requestPermission() {
            currentPermission = 'granted'
            return currentPermission
          }
        },
      })

      Object.defineProperty(window, 'PushManager', {
        configurable: true,
        value: class MockPushManager {},
      })

      const mockRegistration = {
        scope: '/',
        pushManager: {
          async getSubscription() {
            return currentSub
          },
          async subscribe() {
            currentSub = {
              endpoint,
              toJSON() {
                return {
                  endpoint,
                  keys: { p256dh: 'mock-p256dh-key', auth: 'mock-auth-key' },
                }
              },
              async unsubscribe() {
                currentSub = null
                return true
              },
            }
            return currentSub
          },
        },
      }

      Object.defineProperty(navigator, 'serviceWorker', {
        configurable: true,
        value: {
          async getRegistration() {
            return mockRegistration
          },
          async register() {
            return mockRegistration
          },
          ready: Promise.resolve(mockRegistration),
        },
      })
    },
    {
      endpoint: options.endpoint,
      initialPermission: options.initialPermission ?? 'default',
      initialSubscribed: options.initialSubscribed ?? false,
      vapidKey: TEST_VAPID_PUBLIC_KEY,
    }
  )
}

test.describe('Web Push Notifications (Mobile & Laptop)', () => {
  test('serves manifest.webmanifest and sw.js cleanly without intercepting app fetches', async ({
    page,
  }) => {
    const manifestRes = await page.request.get('/manifest.webmanifest')
    expect(manifestRes.ok()).toBe(true)
    const manifest = (await manifestRes.json()) as { name?: string; display?: string; icons?: unknown[] }
    expect(manifest.name).toBe('YK Infra Systems AMC')
    expect(manifest.display).toBe('standalone')
    expect(Array.isArray(manifest.icons) && manifest.icons.length > 0).toBe(true)

    const swRes = await page.request.get('/sw.js')
    expect(swRes.ok()).toBe(true)
    const swText = await swRes.text()
    expect(swText).toContain("addEventListener('push'")
    expect(swText).toContain("addEventListener('notificationclick'")
    expect(swText).not.toContain("addEventListener('fetch'")
  })

  test('admin can enable, send test, and disable push notifications while preserving in-app notifications', async ({
    page,
  }) => {
    await installPushBrowserMock(page, { endpoint: 'https://push.example.test/sub/admin-laptop-1' })
    const mock = await installSupabaseMock(page)

    await signInAs(page, 'admin')
    await page.goto('/admin/notifications')

    // Existing in-app notification stays intact
    await expect(page.getByText('Test Notification')).toBeVisible()

    const bar = page.getByTestId('push-toggle-bar')
    await expect(bar).toContainText('Off on this device')
    await bar.getByRole('button', { name: 'Enable Push Notifications' }).click()

    await expect(bar).toContainText('Enabled on this device')
    expect(mock.tables.push_subscriptions.length).toBe(1)
    expect(mock.tables.push_subscriptions[0].user_id).toBe(MOCK_ADMIN_ID)
    expect(mock.tables.push_subscriptions[0].endpoint).toBe(
      'https://push.example.test/sub/admin-laptop-1'
    )

    // Send test push strictly to authenticated user's active devices
    await bar.getByRole('button', { name: 'Send Test' }).click()
    await expect(bar).toContainText(/Test notification sent to 1 active device/i)

    // Disable removes subscription from database
    await bar.getByRole('button', { name: 'Disable' }).click()
    await expect(bar).toContainText('Off on this device')
    expect(mock.tables.push_subscriptions.length).toBe(0)
  })

  test('supports enabling via NotificationBell, multiple devices per user, and cleans up on sign-out to prevent cross-user leakage', async ({
    page,
  }) => {
    await installPushBrowserMock(page, { endpoint: 'https://push.example.test/sub/shared-device' })
    const mock = await installSupabaseMock(page, {
      push_subscriptions: [
        {
          id: '99000000-0000-4000-8000-000000000099',
          user_id: MOCK_ADMIN_ID,
          endpoint: 'https://push.example.test/sub/admin-android-phone',
          p256dh: 'phone-p256dh',
          auth: 'phone-auth',
          user_agent: 'Android Chrome',
          device_label: 'Android · Chrome',
          is_active: true,
          last_used_at: '2026-12-24T00:00:00.000Z',
          created_at: '2026-12-24T00:00:00.000Z',
          updated_at: '2026-12-24T00:00:00.000Z',
        },
      ],
    })

    await signInAs(page, 'admin')

    // Enable from compact toggle inside NotificationBell dropdown
    await page.getByRole('button', { name: /Notifications/i }).click()
    const compact = page.getByTestId('push-toggle-compact')
    await expect(compact).toContainText('Off on this device')
    await compact.getByRole('button', { name: 'Enable' }).click()
    await expect(compact).toContainText('Enabled on this device')

    // Both Android phone and shared laptop are stored for the same Admin account
    expect(mock.tables.push_subscriptions.filter((s) => s.user_id === MOCK_ADMIN_ID).length).toBe(2)

    // Sign out as admin -> shared device subscription is removed, Android phone remains intact
    await page.keyboard.press('Escape')
    const sidebar = page.getByTestId('admin-desktop-sidebar')
    await sidebar.hover()
    await sidebar.getByRole('button', { name: 'Sign Out' }).click()
    await expect(page).toHaveURL(/\/login$/)

    expect(
      mock.tables.push_subscriptions.some(
        (s) => s.endpoint === 'https://push.example.test/sub/shared-device'
      )
    ).toBe(false)
    expect(
      mock.tables.push_subscriptions.some(
        (s) =>
          s.user_id === MOCK_ADMIN_ID &&
          s.endpoint === 'https://push.example.test/sub/admin-android-phone'
      )
    ).toBe(true)

    // Sign in as worker on the same device and enable push -> scoped ONLY to worker
    await signInAs(page, 'worker')
    await page.goto('/worker/notifications')
    const workerBar = page.getByTestId('push-toggle-bar')
    await expect(workerBar).toContainText('Off on this device')
    await workerBar.getByRole('button', { name: 'Enable Push Notifications' }).click()
    await expect(workerBar).toContainText('Enabled on this device')

    const sharedSub = mock.tables.push_subscriptions.find(
      (s) => s.endpoint === 'https://push.example.test/sub/shared-device'
    )
    expect(sharedSub?.user_id).toBe(MOCK_WORKER_ID)
    expect(mock.tables.push_subscriptions.filter((s) => s.user_id === MOCK_ADMIN_ID).length).toBe(1)
  })
})
