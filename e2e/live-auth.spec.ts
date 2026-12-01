import { expect, test } from '@playwright/test'

const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD
const WORKER_EMAIL = process.env.E2E_WORKER_EMAIL
const WORKER_PASSWORD = process.env.E2E_WORKER_PASSWORD

const ADMIN_ROUTES = [
  '/admin',
  '/admin/customers',
  '/admin/contracts',
  '/admin/quotations',
  '/admin/repair-invoices',
  '/admin/payments',
  '/admin/reports',
  '/admin/settings',
  '/admin/audit-logs',
  '/admin/service-operations',
]

test.describe('Live Supabase Read-Only Auth & Role Smoke Tests', () => {
  test('live admin login, session refresh, read-only route smoke, and logout', async ({ page }) => {
    test.skip(
      !ADMIN_EMAIL || !ADMIN_PASSWORD,
      'BLOCKED: Set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD to run live read-only admin auth tests.'
    )

    await page.goto('/login')
    await page.getByLabel('Email').fill(ADMIN_EMAIL!)
    await page.getByLabel('Password').fill(ADMIN_PASSWORD!)
    await page.getByRole('button', { name: 'Sign In' }).click()
    await page.waitForURL(/\/admin$/)

    await page.reload()
    await expect(page).toHaveURL(/\/admin$/)

    for (const route of ADMIN_ROUTES) {
      await page.goto(route)
      await expect(page).toHaveURL(new RegExp(`${route.replace(/\//g, '\\/')}$`))
      await expect(page.getByText(/Something Went Wrong/i)).toHaveCount(0)
    }

    await page.getByRole('button', { name: 'Sign Out' }).click()
    await expect(page).toHaveURL(/\/login$/)
  })

  test('live worker login, admin route blocking, session refresh, and logout', async ({ page }) => {
    test.skip(
      !WORKER_EMAIL || !WORKER_PASSWORD,
      'BLOCKED: Set E2E_WORKER_EMAIL and E2E_WORKER_PASSWORD to run live read-only worker auth tests.'
    )

    await page.goto('/login')
    await page.getByLabel('Email').fill(WORKER_EMAIL!)
    await page.getByLabel('Password').fill(WORKER_PASSWORD!)
    await page.getByRole('button', { name: 'Sign In' }).click()
    await page.waitForURL(/\/worker$/)

    await page.reload()
    await expect(page).toHaveURL(/\/worker$/)

    for (const route of ADMIN_ROUTES) {
      await page.goto(route)
      await expect(page).toHaveURL(/\/worker$/)
    }

    await page.getByRole('button', { name: 'Logout' }).click()
    await expect(page).toHaveURL(/\/login$/)
  })
})
