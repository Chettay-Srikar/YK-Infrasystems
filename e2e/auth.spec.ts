import { expect, test } from '@playwright/test'
import {
  installSupabaseMock,
  MOCK_CREDENTIALS,
  MOCK_IDS,
  signInAs,
} from './helpers/supabaseMock'

test.describe('Authentication & Session Flows (Mocked Safe Environment)', () => {
  test.beforeEach(async ({ page }) => {
    await installSupabaseMock(page)
  })

  test('redirects unauthenticated root and protected routes to /login', async ({ page }) => {
    await page.goto('/')
    await expect(page).toHaveURL(/\/login$/)
    const logo = page.locator('img[src="/yk-infra-logo.svg"]')
    await expect(logo).toBeVisible()
    const logoReady = await logo.evaluate(
      (img) => (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth > 0
    )
    expect(logoReady).toBe(true)
    await expect(page.getByRole('heading', { name: /^YK INFRA SYSTEMS$/i })).toBeVisible()
    await expect(page.getByText(/^AMC MANAGEMENT PORTAL$/i)).toBeVisible()

    await page.goto('/admin/contracts')
    await expect(page).toHaveURL(/\/login$/)

    await page.goto('/worker/visits')
    await expect(page).toHaveURL(/\/login$/)
  })

  test('blocks empty login submission via required form fields', async ({ page }) => {
    await page.goto('/login')
    await page.getByRole('button', { name: 'Sign In' }).click()
    await expect(page).toHaveURL(/\/login$/)

    const emailValid = await page
      .getByLabel('Email')
      .evaluate((el) => (el as HTMLInputElement).checkValidity())
    expect(emailValid).toBe(false)
  })

  test('shows error alert on invalid credentials', async ({ page }) => {
    await page.goto('/login')
    await page.getByLabel('Email').fill('wrong@example.test')
    await page.getByLabel('Password').fill('wrong-password')
    await page.getByRole('button', { name: 'Sign In' }).click()

    const alert = page.getByRole('alert')
    await expect(alert).toBeVisible()
    await expect(alert).toContainText(/invalid login credentials/i)
    await expect(page).toHaveURL(/\/login$/)
  })

  test('blocks inactive user accounts and signs them out cleanly', async ({ page }) => {
    await page.goto('/login')
    await page.getByLabel('Email').fill(MOCK_CREDENTIALS.inactive.email)
    await page.getByLabel('Password').fill(MOCK_CREDENTIALS.inactive.password)
    await page.getByRole('button', { name: 'Sign In' }).click()

    const alert = page.getByRole('alert')
    await expect(alert).toBeVisible()
    await expect(alert).toContainText(/inactive/i)
    await expect(page).toHaveURL(/\/login$/)
  })

  test('admin login, session persistence on refresh, and logout', async ({ page }) => {
    await signInAs(page, 'admin')
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()

    // Session persistence across browser refresh
    await page.reload()
    await expect(page).toHaveURL(/\/admin$/)
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()

    // Logout
    await page.getByRole('button', { name: 'Sign Out' }).click()
    await expect(page).toHaveURL(/\/login$/)
  })

  test('worker login, visits & detail access, session persistence on refresh, and logout', async ({
    page,
  }) => {
    await signInAs(page, 'worker')
    await expect(page.getByText(/Worker Portal/i)).toBeVisible()

    await page.goto('/worker/visits')
    await expect(page).toHaveURL(/\/worker\/visits$/)

    await page.goto(`/worker/visits/${MOCK_IDS.visitId}`)
    await expect(page).toHaveURL(new RegExp(`/worker/visits/${MOCK_IDS.visitId}$`))

    // Session persistence on nested route refresh
    await page.reload()
    await expect(page).toHaveURL(new RegExp(`/worker/visits/${MOCK_IDS.visitId}$`))

    // Logout
    await page.getByRole('button', { name: 'Logout' }).click()
    await expect(page).toHaveURL(/\/login$/)
  })
})
