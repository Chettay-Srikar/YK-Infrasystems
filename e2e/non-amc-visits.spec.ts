import { expect, test } from '@playwright/test'
import {
  installSupabaseMock,
  MOCK_ADMIN_ID,
  MOCK_IDS,
  MOCK_WORKER_ID,
  signInAs,
} from './helpers/supabaseMock'

test.describe('Non-AMC Visits Management Module (Refined UI, Sync & Sidebar)', () => {
  test('table has simplified columns/actions, worker name (not email), Not Completed/Completed status, safe delete, bell-only notifications, and hover sidebar', async ({
    page,
  }) => {
    const mock = await installSupabaseMock(page)
    await signInAs(page, 'admin')

    // 1. Dashboard: URGENT NON-AMC VISITS is completely hidden when 0 active visits exist;
    //    no standalone Notification Center / Attention Required panel; Notification Bell works
    await expect(page.getByTestId('admin-urgent-non-amc-section')).toHaveCount(0)
    await expect(
      page.getByText('No active urgent Non-AMC service visits pending right now.')
    ).toHaveCount(0)
    await expect(page.getByText('Attention Required')).toHaveCount(0)
    await expect(page.getByText(/Notification Center/i)).toHaveCount(0)
    const bellBtn = page.getByRole('button', { name: /Notifications/i })
    await expect(bellBtn).toBeVisible()
    await bellBtn.click()
    await expect(page.getByText('Test Notification')).toBeVisible()
    await page.keyboard.press('Escape')

    // 2. Desktop sidebar: hidden scrollbar class + expands on hover without shifting main content
    await page.setViewportSize({ width: 1280, height: 800 })
    const sidebar = page.getByTestId('admin-desktop-sidebar')
    await expect(sidebar).toHaveAttribute('data-expanded', 'false')
    const sidebarNav = sidebar.locator('nav')
    await expect(sidebarNav).toHaveClass(/sidebar-scroll-hidden/)
    const navOverflow = await sidebarNav.evaluate((el) => getComputedStyle(el).overflowY)
    expect(navOverflow).toBe('auto')

    const mainBefore = await page.locator('main').boundingBox()
    await sidebar.hover()
    await expect(sidebar).toHaveAttribute('data-expanded', 'true')
    const mainAfter = await page.locator('main').boundingBox()
    expect(mainBefore).not.toBeNull()
    expect(mainAfter).not.toBeNull()
    expect(Math.abs(mainAfter!.x - mainBefore!.x)).toBeLessThanOrEqual(1)

    // Verify exact Admin sidebar nav order starting from Service Operations
    const navLabels = await sidebarNav.locator('a').evaluateAll((els) =>
      els.map((el) => el.getAttribute('aria-label') || '')
    )
    const opsIdx = navLabels.indexOf('Service Operations')
    expect(opsIdx).toBe(4)
    expect(navLabels.slice(opsIdx, opsIdx + 10)).toEqual([
      'Service Operations',
      'Non-AMC Visits',
      'AMC Visits',
      'Quotations',
      'Delivery Challans',
      'Repair Invoices',
      'Materials & Spare Parts',
      'Payments',
      'Reports',
      'Workers',
    ])

    // 3. Open Non-AMC Visits and schedule a new urgent visit
    await page.goto('/admin/non-amc-visits')
    await expect(page.getByRole('heading', { name: 'Non-AMC Visits' })).toBeVisible()

    await page.getByRole('button', { name: '+ Schedule New Visit' }).click()
    const modal = page.getByRole('dialog')
    await modal.locator('#nav_customer_id').selectOption(MOCK_IDS.customerId)
    await modal.locator('#nav_generator_id').selectOption(MOCK_IDS.generatorId)
    await modal
      .locator('#nav_complaint')
      .fill('DG set failed to crank during power outage — urgent starter check required')
    await modal.locator('#nav_scheduled_time').fill('14:30')
    await modal.locator('#nav_worker_id').selectOption(MOCK_WORKER_ID)
    await modal.getByRole('button', { name: 'Schedule Visit' }).click()

    // 4. Verify simplified table columns (Complaint & FSR Status removed)
    const headers = await page.locator('thead th').allInnerTexts()
    expect(headers.some((h) => /complaint/i.test(h))).toBe(false)
    expect(headers.some((h) => /fsr status/i.test(h))).toBe(false)

    // 5. Verify row shows worker name (not email), Not Completed status, and ONLY View + Delete actions
    const row = page.locator('tbody tr', { hasText: 'NAMC-001/26-27' })
    await expect(row).toBeVisible()
    await expect(row).toContainText('E2E Field Technician')
    await expect(row).not.toContainText('@')
    await expect(row).toContainText('Not Completed')
    await expect(row.getByRole('link', { name: 'View' })).toBeVisible()
    await expect(row.getByRole('button', { name: /Delete/i })).toBeVisible()
    await expect(row.getByRole('button', { name: 'Edit' })).toHaveCount(0)
    await expect(row.getByRole('button', { name: 'Reschedule' })).toHaveCount(0)
    await expect(row.getByRole('button', { name: 'Reassign' })).toHaveCount(0)
    await expect(row.getByRole('button', { name: 'Cancel' })).toHaveCount(0)

    // 6. Verify Admin Dashboard shows URGENT NON-AMC VISITS above AMC & Service Operations
    await page.goto('/admin')
    const urgentSection = page.getByTestId('admin-urgent-non-amc-section')
    await expect(urgentSection).toContainText('NAMC-001/26-27')
    await expect(urgentSection).toContainText('E2E Field Technician')
    const urgentBox = await urgentSection.boundingBox()
    const amcBox = await page.getByText('AMC & Service Operations').boundingBox()
    expect(urgentBox!.y).toBeLessThan(amcBox!.y)

    // 7. Verify safe delete from Non-AMC table does not delete AMC visits
    const amcVisitsBefore = mock.tables.visits.length
    await page.goto('/admin/non-amc-visits')
    await row.getByRole('button', { name: /Delete/i }).click()
    const delDialog = page.getByRole('dialog')
    await expect(delDialog).toContainText('NAMC-001/26-27')
    await delDialog.getByRole('button', { name: 'Delete' }).click()
    await expect(page.locator('tbody tr', { hasText: 'NAMC-001/26-27' })).toHaveCount(0)
    expect(mock.tables.visits.length).toBe(amcVisitsBefore)
  })

  test('checklist worker reassignment, Worker FSR submission, Admin FSR PDF via View, and completion synchronization across dashboards', async ({
    page,
  }) => {
    test.setTimeout(60_000)
    const mock = await installSupabaseMock(page)

    const secondWorkerId = '00000000-0000-4000-8000-000000000099'
    mock.tables.profiles.push({
      id: secondWorkerId,
      full_name: 'Rafi',
      phone: '9876543210',
      role: 'worker',
      is_active: true,
      created_at: '2026-01-01T00:00:00.000Z',
    })

    const assignedNonAmcId = '91000000-0000-4000-8000-000000000001'
    mock.tables.non_amc_visits.push({
      id: assignedNonAmcId,
      visit_code: 'NAMC-012/26-27',
      customer_id: MOCK_IDS.customerId,
      generator_id: MOCK_IDS.generatorId,
      assigned_worker_id: secondWorkerId,
      complaint_description: 'Coolant overheating alarm on 125 KVA DG set',
      site_address: 'Banjara Hills Site, Hyderabad',
      scheduled_date: '2026-12-22',
      scheduled_time: '11:00',
      priority: 'urgent',
      visit_type: 'emergency_breakdown',
      status: 'assigned',
      quotation_id: null,
      invoice_id: null,
      admin_remarks: 'Carry coolant & hose clamps',
      started_at: null,
      completed_at: null,
      created_by: MOCK_ADMIN_ID,
      created_at: '2026-12-22T05:00:00.000Z',
      updated_at: '2026-12-22T05:00:00.000Z',
    })

    // 1. Admin opens View page and reassigns worker via checklist modal (Rafi -> E2E Field Technician)
    await signInAs(page, 'admin')
    await page.goto(`/admin/non-amc-visits/${assignedNonAmcId}`)
    await expect(page.getByText('Rafi')).toBeVisible()
    await page.getByRole('button', { name: 'Reassign Worker' }).click()

    const reassignDialog = page.getByRole('dialog')
    await expect(reassignDialog.getByRole('heading', { name: 'Reassign Worker' })).toBeVisible()
    await expect(reassignDialog.getByRole('radio', { name: /Rafi/i })).toBeChecked()
    await reassignDialog.getByLabel('Search workers').fill('E2E')
    await reassignDialog.getByRole('radio', { name: /E2E Field Technician/i }).check()
    await reassignDialog.getByRole('button', { name: 'Confirm Reassignment' }).click()

    await expect(page.getByText('E2E Field Technician').first()).toBeVisible()

    // 2. Worker logs in -> sees urgent Non-AMC visit above AMC visits, starts visit, submits DG PM Check Sheet FSR
    await page.getByRole('button', { name: 'Sign Out' }).click()
    await page.waitForURL(/\/login$/)
    await signInAs(page, 'worker')

    await expect(page.getByText(/View Alerts/i)).toHaveCount(0)
    const workerUrgent = page.getByTestId('worker-urgent-non-amc-section')
    await expect(workerUrgent).toContainText('NAMC-012/26-27')

    await page.goto(`/worker/non-amc-visits/${assignedNonAmcId}`)
    await page.getByRole('button', { name: 'Start Visit' }).click()
    await page.getByRole('button', { name: 'Confirm Start Visit' }).click()
    await page.getByRole('radio', { name: 'Cleaned' }).first().check()
    await page.getByRole('button', { name: 'Submit FSR / Check Sheet' }).click()
    await page.getByRole('button', { name: 'Confirm & Submit FSR' }).click()
    await expect(page.getByText(/YK\/FSR\/001\/26-27/).first()).toBeVisible()

    // 3. Admin logs in -> views FSR & PDF via View page -> clicks Approve & Complete Visit
    await page.getByRole('button', { name: 'Logout' }).click()
    await page.waitForURL(/\/login$/)
    await signInAs(page, 'admin')

    await page.goto(`/admin/non-amc-visits/${assignedNonAmcId}`)
    await expect(page.getByText('YK/FSR/001/26-27').first()).toBeVisible()

    await page.getByRole('link', { name: /Preview \/ Download FSR PDF/i }).click()
    await expect(page.getByTestId('yk-dg-pm-pdf-sheet')).toBeVisible()
    await expect(page.getByText('YK/FSR/001/26-27').first()).toBeVisible()

    await page.goto(`/admin/non-amc-visits/${assignedNonAmcId}`)
    await page.getByRole('button', { name: /Approve & Complete Visit/i }).click()
    await page.getByRole('button', { name: 'Confirm Complete' }).click()
    await expect(page.getByText('Completed').first()).toBeVisible()

    // 4. Verify synchronization: table shows Completed, Admin Dashboard urgent queue removes it, Worker Dashboard removes it
    await page.goto('/admin/non-amc-visits')
    const completedRow = page.locator('tbody tr', { hasText: 'NAMC-012/26-27' })
    await expect(completedRow).toContainText('Completed')
    await expect(completedRow).not.toContainText('Not Completed')

    await page.goto('/admin')
    await expect(page.getByTestId('admin-urgent-non-amc-section')).toHaveCount(0)

    await page.getByRole('button', { name: 'Sign Out' }).click()
    await page.waitForURL(/\/login$/)
    await signInAs(page, 'worker')
    await expect(page.getByTestId('worker-urgent-non-amc-section')).toHaveCount(0)

    // 6. Verify completed Non-AMC visit appears in Worker Portal -> My Visits -> Completed
    //    alongside AMC visits, with Check Sheet & FSR PDF accessible
    await page.goto('/worker/visits?filter=completed')
    await expect(page.getByText('NAMC-012/26-27')).toBeVisible()
    await expect(page.getByText('YK/FSR/001/26-27')).toBeVisible()
    await expect(page.getByRole('link', { name: 'View Check Sheet' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'FSR PDF' })).toBeVisible()

    // Worker can open the completed Non-AMC visit and view the Check Sheet / FSR
    await page.getByRole('link', { name: 'View Check Sheet' }).click()
    await expect(page.getByText('NAMC-012/26-27')).toBeVisible()
    await expect(page.getByText('YK/FSR/001/26-27').first()).toBeVisible()
    await expect(page.getByRole('link', { name: /Preview \/ Download FSR PDF/i })).toBeVisible()

    // 7. Admin toggles status OFF -> disappears from Worker Completed, reappears in Admin Urgent Queue
    await page.getByRole('button', { name: 'Logout' }).click()
    await page.waitForURL(/\/login$/)
    await signInAs(page, 'admin')

    await page.goto('/admin/non-amc-visits')
    const toggleRow = page.locator('tbody tr', { hasText: 'NAMC-012/26-27' })
    await toggleRow.getByRole('switch').click()
    await page.getByRole('button', { name: 'Confirm Not Completed' }).click()
    await expect(toggleRow.getByRole('switch')).toHaveAttribute('aria-checked', 'false')

    // Reappears in Admin Dashboard URGENT NON-AMC VISITS (1)
    await page.goto('/admin')
    await expect(page.getByTestId('admin-urgent-non-amc-section')).toContainText(
      'URGENT NON-AMC VISITS (1)'
    )
    await expect(page.getByTestId('admin-urgent-non-amc-section')).toContainText('NAMC-012/26-27')

    // Removed from Worker Completed & restored to Worker active visits (All + Today/Upcoming + Urgent)
    await page.getByRole('button', { name: 'Sign Out' }).click()
    await page.waitForURL(/\/login$/)
    await signInAs(page, 'worker')
    await expect(page.getByTestId('worker-urgent-non-amc-section')).toContainText('NAMC-012/26-27')

    await page.goto('/worker/visits?filter=completed')
    await expect(page.getByText('NAMC-012/26-27')).toHaveCount(0)

    await page.goto('/worker/visits')
    await expect(page.getByText('NAMC-012/26-27')).toBeVisible()
    // AMC visit still visible alongside Non-AMC visit
    await expect(page.getByText('AMC-E2E-0001 · Visit #1')).toBeVisible()
  })
})
