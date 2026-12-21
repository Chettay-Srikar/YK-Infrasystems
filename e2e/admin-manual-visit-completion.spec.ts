import { expect, test } from '@playwright/test'
import { installSupabaseMock, MOCK_IDS, signInAs } from './helpers/supabaseMock'

test.describe('Admin Visit Completion Toggle Switch', () => {
  test('toggle reflects DB state, cancels without flipping, marks overdue visit Completed, and updates dashboard', async ({
    page,
  }) => {
    const mock = await installSupabaseMock(page)

    const overdueVisit = {
      id: '40000000-0000-4000-8000-000000000099',
      contract_id: MOCK_IDS.contractId,
      visit_no: 2,
      scheduled_date: '2026-01-15',
      worker_id: null,
      status: 'scheduled',
      pending_reason: null,
      rescheduled_from: null,
      started_at: null,
      completed_at: null,
      effective_status: 'overdue',
    }
    mock.tables.visits.push({ ...overdueVisit })
    mock.tables.v_visits.push({ ...overdueVisit })

    await signInAs(page, 'admin')

    // Dashboard initially shows 1 Overdue Visit
    await expect(page.locator('a', { hasText: 'Overdue Visits' })).toContainText('1')

    // Visits list: Visit #2 toggle starts OFF (Pending)
    await page.goto('/admin/visits')
    const visitRow = page.locator('tbody tr', { hasText: 'Visit #2' })
    const toggle = visitRow.getByRole('switch')
    await expect(toggle).toHaveAttribute('aria-checked', 'false')
    await expect(visitRow).toContainText('Pending')
    await expect(visitRow).toContainText('Overdue')

    // Clicking toggle opens modal; canceling must NOT flip toggle state
    await toggle.click()
    await expect(page.getByRole('heading', { name: 'Mark Visit as Completed' })).toBeVisible()
    await page.getByRole('button', { name: 'Cancel' }).click()
    await expect(toggle).toHaveAttribute('aria-checked', 'false')

    // Switch ON with optional remarks and confirm
    await toggle.click()
    await page
      .getByLabel(/Completion Remarks/i)
      .fill('Paper check sheet #1535 received and verified by Admin.')
    await page.getByRole('button', { name: 'Confirm Completed' }).click()

    // Toggle should now be ON (Completed) and Overdue removed
    await expect(toggle).toHaveAttribute('aria-checked', 'true')
    await expect(visitRow).toContainText('Completed')
    await expect(visitRow).not.toContainText('Overdue')

    // Visit Detail page shows Completion Remarks and ON toggle
    await visitRow.getByRole('link', { name: 'View' }).click()
    await page.waitForURL(/\/admin\/visits\/40000000-0000-4000-8000-000000000099$/)
    await expect(page.getByRole('heading', { name: 'Visit Information' })).toBeVisible()
    await expect(page.getByRole('switch', { name: /Visit #2/ })).toHaveAttribute(
      'aria-checked',
      'true'
    )
    await expect(page.getByText('Completion Remarks')).toBeVisible()
    await expect(
      page.getByText('Paper check sheet #1535 received and verified by Admin.').first()
    ).toBeVisible()

    // Dashboard Overdue Visits count is now 0
    await page.goto('/admin')
    await expect(page.locator('a', { hasText: 'Overdue Visits' })).toContainText('0')
  })

  test('switching toggle OFF requires reason (predefined & custom Other) and reverts visit to Not Completed', async ({
    page,
  }) => {
    const mock = await installSupabaseMock(page)
    // Start Visit #1 as Completed so toggle is ON
    mock.tables.visits[0].status = 'completed'
    mock.tables.visits[0].completed_at = '2026-06-15T10:00:00.000Z'
    mock.tables.v_visits[0].status = 'completed'
    mock.tables.v_visits[0].effective_status = 'completed'
    mock.tables.v_visits[0].completed_at = '2026-06-15T10:00:00.000Z'

    await signInAs(page, 'admin')

    await page.goto('/admin/visits')
    const visitRow = page.locator('tbody tr', { hasText: 'Visit #1' })
    const toggle = visitRow.getByRole('switch')
    await expect(toggle).toHaveAttribute('aria-checked', 'true')

    // Switch OFF -> cancel must keep toggle ON
    await toggle.click()
    await expect(page.getByRole('heading', { name: 'Mark Visit as Not Completed' })).toBeVisible()
    await page.getByRole('button', { name: 'Cancel' }).click()
    await expect(toggle).toHaveAttribute('aria-checked', 'true')

    // Switch OFF -> choose "Other" and enter custom reason
    await toggle.click()
    await page.getByLabel(/^Reason/i).selectOption('Other')
    await page
      .getByLabel(/Custom Reason/i)
      .fill('Customer requested service postponement to next Tuesday')
    await page.getByRole('button', { name: 'Confirm Not Completed' }).click()

    // Toggle must now be OFF (Pending) and row shows Not Completed + custom reason
    await expect(toggle).toHaveAttribute('aria-checked', 'false')
    await expect(visitRow).toContainText('Not Completed')
    await expect(visitRow).toContainText('Customer requested service postponement to next Tuesday')

    // Visit Detail page displays Not Completed Reason and OFF toggle
    await visitRow.getByRole('link', { name: 'View' }).click()
    await page.waitForURL(new RegExp(`/admin/visits/${MOCK_IDS.visitId}$`))
    await expect(page.getByRole('switch')).toHaveAttribute('aria-checked', 'false')
    await expect(page.getByText('Not Completed Reason')).toBeVisible()
    await expect(
      page.getByText('Customer requested service postponement to next Tuesday')
    ).toBeVisible()
  })

  test('worker cannot access Admin visit toggle pages', async ({ page }) => {
    await installSupabaseMock(page)
    await signInAs(page, 'worker')

    await page.goto('/admin/visits')
    await page.waitForURL(/\/worker$/)

    await page.goto(`/admin/visits/${MOCK_IDS.visitId}`)
    await page.waitForURL(/\/worker$/)
  })
})
