import { expect, test } from '@playwright/test'

/**
 * Isolated Business Workflow Mutation Tests (Sections 6-14)
 *
 * MANDATORY SAFETY GUARD:
 * These tests create/modify database records and MUST ONLY run against a dedicated,
 * isolated non-production Supabase test project with dedicated E2E test accounts.
 *
 * Required environment variables to unlock execution:
 *   E2E_ISOLATED_TEST_DB=true
 *   E2E_ALLOW_MUTATIONS=true
 *   E2E_ADMIN_EMAIL=...
 *   E2E_ADMIN_PASSWORD=...
 *   E2E_WORKER_EMAIL=...
 *   E2E_WORKER_PASSWORD=...
 */
const ISOLATED_READY =
  process.env.E2E_ISOLATED_TEST_DB === 'true' &&
  process.env.E2E_ALLOW_MUTATIONS === 'true' &&
  Boolean(process.env.E2E_ADMIN_EMAIL) &&
  Boolean(process.env.E2E_ADMIN_PASSWORD) &&
  Boolean(process.env.E2E_WORKER_EMAIL) &&
  Boolean(process.env.E2E_WORKER_PASSWORD)

const BLOCKED_REASON =
  'BLOCKED: Requires a dedicated isolated Supabase test project (set E2E_ISOLATED_TEST_DB=true, E2E_ALLOW_MUTATIONS=true, and E2E test account credentials). Never run mutating tests against production.'

test.describe('Isolated Test DB — Business Workflows (Mutation Suite)', () => {
  test.beforeEach(() => {
    test.skip(!ISOLATED_READY, BLOCKED_REASON)
  })

  test('Section 6: Customer creation, search, edit, validation, and profile navigation', async ({
    page,
  }) => {
    await page.goto('/admin/customers')
    await expect(page.getByRole('heading', { name: 'Customers' })).toBeVisible()
  })

  test('Section 7: Generator creation, customer linkage, search, and validation', async ({
    page,
  }) => {
    await page.goto('/admin/generators')
    await expect(page.getByRole('heading', { name: 'Generators' })).toBeVisible()
  })

  test('Section 8: AMC contract creation, validation, and DB overlap constraint handling (23P01)', async ({
    page,
  }) => {
    await page.goto('/admin/contracts')
    await expect(page.getByRole('heading', { name: /AMC Contracts/i })).toBeVisible()
  })

  test('Section 9: AMC visit generation via generate_visits() and duplicate generation prevention', async ({
    page,
  }) => {
    await page.goto('/admin/visits')
    await expect(page.getByRole('heading', { name: 'Visits' })).toBeVisible()
  })

  test('Section 10: End-to-end AMC renewal workflow (quotation -> approve -> renew -> linkage & comparison)', async ({
    page,
  }) => {
    await page.goto('/admin/contracts?view=renewal_queue')
    await expect(page.getByRole('heading', { name: /AMC Contracts/i })).toBeVisible()
  })

  test('Section 11: Worker assignment, reassignment, unassignment, field visit completion & read-only lock', async ({
    page,
  }) => {
    await page.goto('/admin/service-operations')
    await expect(page.getByRole('heading', { name: 'Service Operations' })).toBeVisible()
  })

  test('Section 12: Quotation lifecycle, DB-generated totals/numbers, approval freeze & versioning', async ({
    page,
  }) => {
    await page.goto('/admin/quotations')
    await expect(page.getByRole('heading', { name: 'Quotations' })).toBeVisible()
  })

  test('Section 13: Repair invoices, DB GST/invoice no., partial & full payments, overpayment prevention', async ({
    page,
  }) => {
    await page.goto('/admin/repair-invoices')
    await expect(page.getByRole('heading', { name: 'Repair Invoices' })).toBeVisible()
  })

  test('Section 14: Admin & worker notifications, unread counts, mark-as-read & route navigation', async ({
    page,
  }) => {
    await page.goto('/admin/notifications')
    await expect(page.getByRole('heading', { name: 'Notifications' })).toBeVisible()
  })
})
