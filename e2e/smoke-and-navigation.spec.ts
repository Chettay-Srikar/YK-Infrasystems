import { expect, test } from '@playwright/test'
import {
  installSupabaseMock,
  MOCK_IDS,
  MOCK_WORKER_ID,
  signInAs,
} from './helpers/supabaseMock'

const ADMIN_SMOKE_ROUTES: { path: string; heading: RegExp }[] = [
  { path: '/admin', heading: /Dashboard/i },
  { path: '/admin/customers', heading: /Customers/i },
  { path: `/admin/customers/${MOCK_IDS.customerId}`, heading: /Apex Test Industries/i },
  { path: '/admin/generators', heading: /Generators/i },
  { path: '/admin/contracts', heading: /AMC Contracts/i },
  { path: `/admin/contracts/${MOCK_IDS.contractId}`, heading: /AMC-E2E-0001/i },
  { path: '/admin/visits', heading: /Visits/i },
  { path: `/admin/visits/${MOCK_IDS.visitId}`, heading: /Visit #1/i },
  { path: '/admin/service-operations', heading: /Service Operations/i },
  {
    path: '/admin/service-operations/dispatch-print?date=2026-12-01',
    heading: /YK Infra Systems/i,
  },
  { path: '/admin/quotations', heading: /Quotations/i },
  { path: `/admin/quotations/${MOCK_IDS.quotationId}`, heading: /QTN-E2E-0001/i },
  { path: '/admin/repair-invoices', heading: /Repair Invoices/i },
  { path: '/admin/materials', heading: /Materials & Spare Parts/i },
  { path: `/admin/repair-invoices/${MOCK_IDS.invoiceId}`, heading: /INV-E2E-0001/i },
  { path: '/admin/payments', heading: /Payments/i },
  { path: '/admin/reports', heading: /Reports/i },
  { path: '/admin/workers', heading: /Workers/i },
  { path: `/admin/workers/${MOCK_WORKER_ID}`, heading: /E2E Field Technician/i },
  { path: '/admin/settings', heading: /Settings|Company Profile/i },
  { path: '/admin/notifications', heading: /Notifications/i },
  { path: '/admin/audit-logs', heading: /Audit Logs/i },
]

const WORKER_SMOKE_ROUTES: { path: string }[] = [
  { path: '/worker' },
  { path: '/worker/visits' },
  { path: `/worker/visits/${MOCK_IDS.visitId}` },
  { path: '/worker/notifications' },
]

test.describe('Route Smoke, Navigation, Refresh & Recovery Tests (Mocked Safe Environment)', () => {
  test.beforeEach(async ({ page }) => {
    await installSupabaseMock(page)
  })

  test('all admin primary and nested routes render cleanly with zero uncaught errors', async ({
    page,
  }) => {
    const pageErrors: string[] = []
    page.on('pageerror', (err) => pageErrors.push(err.message))

    await signInAs(page, 'admin')

    for (const item of ADMIN_SMOKE_ROUTES) {
      await page.goto(item.path)
      await expect(page.getByText(/Something Went Wrong/i)).toHaveCount(0)
      await expect(page.locator('main')).toContainText(item.heading)
    }

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join('; ')}`).toEqual([])
  })

  test('all worker primary and nested routes render cleanly with zero uncaught errors', async ({
    page,
  }) => {
    const pageErrors: string[] = []
    page.on('pageerror', (err) => pageErrors.push(err.message))

    await signInAs(page, 'worker')

    for (const item of WORKER_SMOKE_ROUTES) {
      await page.goto(item.path)
      await expect(page.getByText(/Something Went Wrong/i)).toHaveCount(0)
      await expect(page.locator('main')).not.toBeEmpty()
    }

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join('; ')}`).toEqual([])
  })

  test('nested route browser refresh, back, and forward navigation work after code splitting', async ({
    page,
  }) => {
    await signInAs(page, 'admin')

    await page.goto('/admin/contracts')
    await expect(page.locator('main')).toContainText(/AMC Contracts/i)

    await page.goto(`/admin/contracts/${MOCK_IDS.contractId}`)
    await expect(page.locator('main')).toContainText(/AMC-E2E-0001/i)

    // Direct refresh on nested route
    await page.reload()
    await expect(page).toHaveURL(new RegExp(`/admin/contracts/${MOCK_IDS.contractId}$`))
    await expect(page.locator('main')).toContainText(/AMC-E2E-0001/i)

    // Navigate deeper, then back and forward
    await page.goto('/admin/audit-logs')
    await expect(page.getByRole('heading', { name: 'Audit Logs' })).toBeVisible()

    await page.goBack()
    await expect(page).toHaveURL(new RegExp(`/admin/contracts/${MOCK_IDS.contractId}$`))

    await page.goForward()
    await expect(page).toHaveURL(/\/admin\/audit-logs$/)
  })

  test('ErrorBoundary recovers cleanly when a lazy-loaded route module fails to fetch', async ({
    page,
  }) => {
    await signInAs(page, 'admin')

    // Simulate network failure on lazy AuditLogsPage module
    await page.route('**/AuditLogsPage*', (route) => route.abort('failed'))

    await page.getByRole('link', { name: 'Audit Logs' }).click()

    const alert = page.getByRole('alert')
    await expect(alert).toBeVisible()
    await expect(alert).toContainText(/Unable to Load Page Module|Something Went Wrong/i)
    await expect(
      page.getByRole('button', { name: /Reload Application|Try Again/i })
    ).toBeVisible()
    await expect(page.getByRole('button', { name: 'Return to Dashboard' })).toBeVisible()
  })

  test('responsive mobile drawer opens and closes cleanly on mobile viewport', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await signInAs(page, 'admin')

    const menuButton = page.getByRole('button', { name: 'Open navigation menu' })
    await expect(menuButton).toBeVisible()

    await menuButton.click()
    await expect(page.getByRole('button', { name: 'Close navigation menu' })).toBeVisible()

    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: 'Close navigation menu' })).toHaveCount(0)
  })
})
