import { expect, test } from '@playwright/test'
import { installSupabaseMock, signInAs } from './helpers/supabaseMock'

const PROTECTED_ADMIN_ROUTES = [
  '/admin',
  '/admin/customers',
  '/admin/contracts',
  '/admin/quotations',
  '/admin/repair-invoices',
  '/admin/materials',
  '/admin/payments',
  '/admin/reports',
  '/admin/settings',
  '/admin/audit-logs',
  '/admin/service-operations',
]

const ALL_ADMIN_ROUTES = [
  ...PROTECTED_ADMIN_ROUTES,
  '/admin/generators',
  '/admin/visits',
  '/admin/workers',
  '/admin/notifications',
]

test.describe('Role Protection & Direct URL Access Control (Mocked Safe Environment)', () => {
  test.beforeEach(async ({ page }) => {
    await installSupabaseMock(page)
  })

  test('unauthenticated user is redirected to /login on direct navigation to protected routes', async ({
    page,
  }) => {
    for (const routePath of [...PROTECTED_ADMIN_ROUTES, '/worker', '/worker/visits']) {
      await page.goto(routePath)
      await expect(page, `Expected ${routePath} to redirect unauthenticated user`).toHaveURL(
        /\/login$/
      )
    }
  })

  test('worker account is blocked from all 10 protected admin routes via direct URL navigation', async ({
    page,
  }) => {
    await signInAs(page, 'worker')

    for (const adminRoute of PROTECTED_ADMIN_ROUTES) {
      await page.goto(adminRoute)
      await expect(
        page,
        `Worker must be redirected away from ${adminRoute} to /worker`
      ).toHaveURL(/\/worker$/)
    }
  })

  test('admin account can access all protected admin pages directly', async ({ page }) => {
    await signInAs(page, 'admin')

    for (const adminRoute of ALL_ADMIN_ROUTES) {
      await page.goto(adminRoute)
      await expect(page).toHaveURL(new RegExp(`${adminRoute.replace(/\//g, '\\/')}$`))
      await expect(page.getByText(/Something Went Wrong/i)).toHaveCount(0)
    }
  })
})
