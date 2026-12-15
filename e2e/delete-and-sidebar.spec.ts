import { expect, test } from '@playwright/test'
import {
  installSupabaseMock,
  MOCK_IDS,
  MOCK_WORKER_ID,
  signInAs,
} from './helpers/supabaseMock'

const UNLINKED_CUSTOMER_ID = '10000000-0000-4000-8000-000000000099'
const UNLINKED_GENERATOR_ID = '20000000-0000-4000-8000-000000000099'
const DRAFT_QUOTATION_ID = '50000000-0000-4000-8000-000000000099'
const EMPTY_CONTRACT_ID = '30000000-0000-4000-8000-000000000099'
const DRAFT_INVOICE_ID = '60000000-0000-4000-8000-000000000099'
const UNLINKED_MATERIAL_ID = '90000000-0000-4000-8000-000000000098'
const LINKED_MATERIAL_ID = '90000000-0000-4000-8000-000000000099'

test.describe('Auto-Hide Hover Sidebar & Mobile Drawer Behavior', () => {
  test('desktop sidebar starts collapsed (icons only), expands on hover without overlapping main, and collapses on mouse leave', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await installSupabaseMock(page)
    await signInAs(page, 'admin')

    const sidebar = page.getByTestId('admin-desktop-sidebar')
    const main = page.locator('main')

    await expect(sidebar).toBeVisible()
    await expect(sidebar).toHaveAttribute('data-expanded', 'false')

    const collapsedSidebarBox = await sidebar.boundingBox()
    const collapsedMainBox = await main.boundingBox()
    expect(collapsedSidebarBox).not.toBeNull()
    expect(collapsedMainBox).not.toBeNull()
    expect(collapsedSidebarBox!.width).toBeLessThanOrEqual(72)
    // Sidebar never overlaps main content when collapsed
    expect(collapsedSidebarBox!.x + collapsedSidebarBox!.width).toBeLessThanOrEqual(
      collapsedMainBox!.x + 1
    )

    // Hover over sidebar -> expands automatically
    await sidebar.hover()
    await expect(sidebar).toHaveAttribute('data-expanded', 'true')
    await expect
      .poll(async () => (await sidebar.boundingBox())?.width ?? 0)
      .toBeGreaterThanOrEqual(240)

    const expandedSidebarBox = await sidebar.boundingBox()
    const expandedMainBox = await main.boundingBox()
    expect(expandedSidebarBox).not.toBeNull()
    expect(expandedMainBox).not.toBeNull()
    // Main content shifts smoothly so sidebar still does not overlap main content
    expect(expandedSidebarBox!.x + expandedSidebarBox!.width).toBeLessThanOrEqual(
      expandedMainBox!.x + 2
    )

    // Move cursor outside sidebar into main area -> collapses back to icons-only
    await page.mouse.move(expandedMainBox!.x + 200, expandedMainBox!.y + 200)
    await expect(sidebar).toHaveAttribute('data-expanded', 'false')
    await expect
      .poll(async () => (await sidebar.boundingBox())?.width ?? 999)
      .toBeLessThanOrEqual(72)
  })

  test('mobile hamburger opens sidebar, outside tap closes it, and selecting a nav item closes it', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await installSupabaseMock(page)
    await signInAs(page, 'admin')

    const openBtn = page.getByRole('button', { name: 'Open navigation menu' })
    await expect(openBtn).toBeVisible()

    // Open mobile drawer
    await openBtn.click()
    const mobileDrawer = page.getByTestId('admin-mobile-sidebar')
    await expect(mobileDrawer).toBeVisible()

    // Tap outside backdrop -> closes drawer
    await page.mouse.click(375, 400)
    await expect(mobileDrawer).toHaveCount(0)

    // Open again and select a navigation item -> navigates and closes drawer
    await openBtn.click()
    await expect(mobileDrawer).toBeVisible()
    await mobileDrawer.getByRole('link', { name: 'Customers' }).click()
    await expect(page).toHaveURL(/\/admin\/customers$/)
    await expect(mobileDrawer).toHaveCount(0)
  })
})

test.describe('Delete Confirmation, Cancel Safety, Permitted Deletions & Restrictions', () => {
  test('customers: restricts deleting customer with dependents, cancels cleanly, and deletes unlinked customer with toast', async ({
    page,
  }) => {
    const mock = await installSupabaseMock(page, {
      customers: [
        {
          id: UNLINKED_CUSTOMER_ID,
          customer_code: 'CUST-TEMP-99',
          name: 'Standalone Delete Customer',
          contact_person: 'Kiran',
          phone: '9111111111',
          email: null,
          address: 'Test Lane',
          state: 'Telangana',
          pincode: '500032',
          gst_no: null,
          site_location: 'Madhapur',
          created_at: '2026-02-01T00:00:00.000Z',
        },
      ],
    })

    await signInAs(page, 'admin')
    await page.goto('/admin/customers')

    // 1. Customer with linked records shows meaningful restriction dialog and cannot be deleted
    await page
      .getByRole('button', { name: /Delete Apex Test Industries \(restricted\)/i })
      .click()
    const modal = page.getByTestId('confirm-delete-modal')
    await expect(modal).toBeVisible()
    await expect(modal).toContainText('Cannot Delete Apex Test Industries')
    await expect(modal).toContainText(/dependent records exist/i)
    await modal.getByRole('button', { name: 'Close' }).click()
    await expect(modal).toHaveCount(0)
    expect(mock.deletedRequests.length).toBe(0)

    // 2. Unlinked customer: Cancel performs zero deletions
    await page.getByRole('button', { name: 'Delete Standalone Delete Customer' }).click()
    await expect(modal).toContainText('Delete Standalone Delete Customer?')
    await expect(modal).toContainText(
      'Are you sure you want to delete this record? This action may not be reversible.'
    )
    await modal.getByRole('button', { name: 'Cancel' }).click()
    await expect(modal).toHaveCount(0)
    expect(mock.deletedRequests.length).toBe(0)
    await expect(page.getByText('Standalone Delete Customer')).toBeVisible()

    // 3. Unlinked customer: Confirm Delete deletes record, refreshes list, and shows success toast
    await page.getByRole('button', { name: 'Delete Standalone Delete Customer' }).click()
    await modal.getByRole('button', { name: 'Delete' }).click()

    await expect(page.getByTestId('toast-success')).toContainText(
      /Customer "Standalone Delete Customer" deleted successfully/i
    )
    await expect(page.getByText('Standalone Delete Customer')).toHaveCount(0)
    await expect(page.getByText('Apex Test Industries')).toBeVisible()
    expect(mock.deletedRequests.some((r) => r.table === 'customers')).toBe(true)
  })

  test('generators, quotations, contracts, invoices, materials & notifications support safe delete and enforce restrictions', async ({
    page,
  }) => {
    const mock = await installSupabaseMock(page, {
      generators: [
        {
          id: UNLINKED_GENERATOR_ID,
          customer_id: MOCK_IDS.customerId,
          manufacturer: 'Cummins',
          model: 'C62.5D5',
          kva: 62.5,
          serial_number: 'SN-FREE-62',
          installation_date: '2026-03-01',
          customers: {
            id: MOCK_IDS.customerId,
            name: 'Apex Test Industries',
            customer_code: 'CUST-E2E-01',
          },
        },
      ],
      quotations: [
        {
          id: DRAFT_QUOTATION_ID,
          quotation_no: 'QTN-DRAFT-0099',
          version: 1,
          parent_quotation_id: null,
          status: 'draft',
          customer_id: MOCK_IDS.customerId,
          generator_id: MOCK_IDS.generatorId,
          quote_date: '2026-04-01',
          start_date: '2026-04-01',
          end_date: '2027-03-31',
          duration_months: 12,
          visits_count: 4,
          contact_person: 'Ramesh',
          contact_phone: '9876543210',
          tax_rate: 18,
          gst_type: 'intra_state',
          subtotal: 10000,
          cgst: 900,
          sgst: 900,
          igst: 0,
          total: 11800,
          terms: [],
          snapshot: null,
          converted_contract_id: null,
          created_at: '2026-04-01T00:00:00.000Z',
        },
      ],
      v_contracts: [
        {
          id: EMPTY_CONTRACT_ID,
          contract_no: 'AMC-EMPTY-0099',
          customer_id: MOCK_IDS.customerId,
          generator_id: MOCK_IDS.generatorId,
          quotation_id: null,
          renewed_from: null,
          start_date: '2027-01-01',
          end_date: '2027-12-31',
          amount: 25000,
          visits_count: 4,
          default_worker_id: null,
          terms: [],
          status: 'active',
          created_at: '2026-05-01T00:00:00.000Z',
          effective_status: 'active',
          next_visit_date: null,
        },
      ],
      repair_invoices: [
        {
          id: DRAFT_INVOICE_ID,
          invoice_no: null,
          status: 'draft',
          visit_id: null,
          contract_id: null,
          customer_id: MOCK_IDS.customerId,
          generator_id: MOCK_IDS.generatorId,
          repair_description: 'Draft repair',
          photo_paths: [],
          technician_remarks: null,
          labour_charges: 1000,
          additional_charges: 0,
          tax_rate: 18,
          gst_type: 'intra_state',
          materials_total: 0,
          subtotal: 1000,
          cgst: 90,
          sgst: 90,
          igst: 0,
          total: 1180,
          created_by: null,
          approved_by: null,
          approved_at: null,
          rejection_reason: null,
          created_at: '2026-07-01T00:00:00.000Z',
        },
      ],
      materials: [
        {
          id: UNLINKED_MATERIAL_ID,
          name: 'Unused Spare Belt',
          description: 'V-Belt',
          unit: 'nos',
          default_price: 450,
          is_active: true,
        },
        {
          id: LINKED_MATERIAL_ID,
          name: 'Used Fuel Filter',
          description: 'Referenced in invoice item',
          unit: 'nos',
          default_price: 2500,
          is_active: true,
        },
      ],
      invoice_items: [
        {
          id: '61000000-0000-4000-8000-000000000099',
          invoice_id: MOCK_IDS.invoiceId,
          material_id: LINKED_MATERIAL_ID,
          name: 'Used Fuel Filter',
          description: null,
          quantity: 1,
          unit: 'nos',
          unit_price: 2500,
          line_total: 2500,
        },
      ],
    })

    await signInAs(page, 'admin')

    // Generators: restricted vs permitted
    await page.goto('/admin/generators')
    await page.getByRole('button', { name: /Delete Kirloskar.*\(restricted\)/i }).click()
    await expect(page.getByTestId('confirm-delete-modal')).toContainText(/Cannot Delete/i)
    await page.getByTestId('confirm-delete-modal').getByRole('button', { name: 'Close' }).click()

    await page.getByRole('button', { name: /Delete Cummins C62\.5D5/i }).click()
    await page.getByTestId('confirm-delete-modal').getByRole('button', { name: 'Delete' }).click()
    await expect(page.locator('table').getByText('SN-FREE-62')).toHaveCount(0)

    // Quotations: approved restricted vs draft permitted
    await page.goto('/admin/quotations')
    await page.getByRole('button', { name: /Delete QTN-E2E-0001 \(v1\) \(restricted\)/i }).click()
    await expect(page.getByTestId('confirm-delete-modal')).toContainText(/frozen commercial records/i)
    await page.getByTestId('confirm-delete-modal').getByRole('button', { name: 'Close' }).click()

    await page.getByRole('button', { name: 'Delete QTN-DRAFT-0099 (v1)' }).click()
    await page.getByTestId('confirm-delete-modal').getByRole('button', { name: 'Delete' }).click()
    await expect(page.locator('table').getByText('QTN-DRAFT-0099')).toHaveCount(0)

    // Contracts: contract with visits restricted vs contract with 0 visits permitted
    await page.goto('/admin/contracts')
    await page.getByRole('button', { name: /Delete AMC-E2E-0001 \(restricted\)/i }).click()
    await expect(page.getByTestId('confirm-delete-modal')).toContainText(/generated maintenance visits/i)
    await page.getByTestId('confirm-delete-modal').getByRole('button', { name: 'Close' }).click()

    await page.getByRole('button', { name: 'Delete AMC-EMPTY-0099' }).click()
    await page.getByTestId('confirm-delete-modal').getByRole('button', { name: 'Delete' }).click()
    await expect(page.locator('table').getByText('AMC-EMPTY-0099')).toHaveCount(0)

    // Repair Invoices: approved restricted vs draft permitted
    await page.goto('/admin/repair-invoices')
    await page.getByRole('button', { name: /Delete INV-E2E-0001 \(restricted\)/i }).click()
    await expect(page.getByTestId('confirm-delete-modal')).toContainText(/immutable official GST records/i)
    await page.getByTestId('confirm-delete-modal').getByRole('button', { name: 'Close' }).click()

    await page.getByRole('button', { name: 'Delete Draft Repair Invoice' }).click()
    await page.getByTestId('confirm-delete-modal').getByRole('button', { name: 'Delete' }).click()
    await expect(page.getByTestId('confirm-delete-modal')).toHaveCount(0)
    expect(mock.deletedRequests.some((r) => r.table === 'repair_invoices')).toBe(true)

    // Materials & Spare Parts dedicated page: used material restricted vs unused material permitted
    await page.goto('/admin/materials')
    await page.getByRole('button', { name: /Delete Used Fuel Filter \(restricted\)/i }).click()
    await expect(page.getByTestId('confirm-delete-modal')).toContainText(/Deactivate it instead/i)
    await page.getByTestId('confirm-delete-modal').getByRole('button', { name: 'Close' }).click()

    await page.getByRole('button', { name: 'Delete Unused Spare Belt' }).click()
    await page.getByTestId('confirm-delete-modal').getByRole('button', { name: 'Delete' }).click()
    await expect(page.locator('table').getByText('Unused Spare Belt')).toHaveCount(0)

    // Payments Ledger: restricted financial records
    await page.goto('/admin/payments?tab=ledger')
    await page.getByRole('button', { name: /Delete Payment.*\(restricted\)/i }).click()
    await expect(page.getByTestId('confirm-delete-modal')).toContainText(
      /protected financial ledger records/i
    )
    await page.getByTestId('confirm-delete-modal').getByRole('button', { name: 'Close' }).click()

    // Workers: restricted with explanation pointing to Deactivate
    await page.goto('/admin/workers')
    await page
      .getByRole('button', { name: /Delete E2E Field Technician \(restricted\)/i })
      .click()
    await expect(page.getByTestId('confirm-delete-modal')).toContainText(/Use Deactivate instead/i)
    await page.getByTestId('confirm-delete-modal').getByRole('button', { name: 'Close' }).click()

    // Notifications: Admin can delete notification
    await page.goto('/admin/notifications')
    await page.getByRole('button', { name: 'Delete Test Notification' }).click()
    await page.getByTestId('confirm-delete-modal').getByRole('button', { name: 'Delete' }).click()
    await expect(page.locator('main').getByText('Test Notification')).toHaveCount(0)

    // Audit Logs: strictly read-only, zero Delete buttons
    await page.goto('/admin/audit-logs')
    await expect(page.getByRole('heading', { name: 'Audit Logs' })).toBeVisible()
    await expect(page.getByRole('button', { name: /^Delete/i })).toHaveCount(0)
  })

  test('visits, visit reports & invoice items support safe delete and protect completed historical records', async ({
    page,
  }) => {
    const COMPLETED_VISIT_ID = '40000000-0000-4000-8000-000000000088'
    const UNLINKED_VISIT_ID = '40000000-0000-4000-8000-000000000099'
    const DRAFT_INV_WITH_ITEMS_ID = '60000000-0000-4000-8000-000000000088'

    const mock = await installSupabaseMock(page, {
      v_visits: [
        {
          id: COMPLETED_VISIT_ID,
          contract_id: MOCK_IDS.contractId,
          visit_no: 2,
          scheduled_date: '2026-11-01',
          worker_id: MOCK_WORKER_ID,
          status: 'completed',
          pending_reason: null,
          rescheduled_from: null,
          started_at: '2026-11-01T04:00:00.000Z',
          completed_at: '2026-11-01T05:00:00.000Z',
          effective_status: 'completed',
        },
        {
          id: UNLINKED_VISIT_ID,
          contract_id: MOCK_IDS.contractId,
          visit_no: 3,
          scheduled_date: '2026-12-20',
          worker_id: null,
          status: 'scheduled',
          pending_reason: null,
          rescheduled_from: null,
          started_at: null,
          completed_at: null,
          effective_status: 'scheduled',
        },
      ],
      visit_reports: [
        {
          id: '45000000-0000-4000-8000-000000000088',
          visit_id: COMPLETED_VISIT_ID,
          worker_id: MOCK_WORKER_ID,
          remarks: 'Completed scheduled service',
          activities: ['Checked oil & filters'],
          photo_paths: [],
          customer_ack_name: 'Ramesh Rao',
          customer_signature_path: null,
          submitted_at: '2026-11-01T05:00:00.000Z',
        },
      ],
      repair_invoices: [
        {
          id: DRAFT_INV_WITH_ITEMS_ID,
          invoice_no: null,
          status: 'draft',
          visit_id: null,
          contract_id: null,
          customer_id: MOCK_IDS.customerId,
          generator_id: MOCK_IDS.generatorId,
          repair_description: 'Multi-item draft repair',
          photo_paths: [],
          technician_remarks: null,
          labour_charges: 500,
          additional_charges: 0,
          tax_rate: 18,
          gst_type: 'intra_state',
          materials_total: 1200,
          subtotal: 1700,
          cgst: 153,
          sgst: 153,
          igst: 0,
          total: 2006,
          created_by: null,
          approved_by: null,
          approved_at: null,
          rejection_reason: null,
          created_at: '2026-08-01T00:00:00.000Z',
        },
      ],
      invoice_items: [
        {
          id: '61000000-0000-4000-8000-000000000088',
          invoice_id: DRAFT_INV_WITH_ITEMS_ID,
          material_id: null,
          name: 'Coolant Hose',
          description: 'Upper radiator hose',
          quantity: 1,
          unit: 'nos',
          unit_price: 1200,
          line_total: 1200,
        },
      ],
    })

    await signInAs(page, 'admin')

    // Completed visit detail: both Delete Visit and Delete Report are restricted
    await page.goto(`/admin/visits/${COMPLETED_VISIT_ID}`)
    await page
      .getByRole('button', { name: /Delete AMC-E2E-0001 — Visit #2 \(restricted\)/i })
      .click()
    await expect(page.getByTestId('confirm-delete-modal')).toContainText(
      /Completed visits are historical service records/i
    )
    await page.getByTestId('confirm-delete-modal').getByRole('button', { name: 'Close' }).click()

    await page
      .getByRole('button', { name: /Delete Visit Report for AMC-E2E-0001 — Visit #2 \(restricted\)/i })
      .click()
    await expect(page.getByTestId('confirm-delete-modal')).toContainText(
      /Service reports for completed visits are permanent historical records/i
    )
    await page.getByTestId('confirm-delete-modal').getByRole('button', { name: 'Close' }).click()

    // Unstarted unlinked visit on VisitsPage: permitted deletion
    await page.goto('/admin/visits')
    await page.getByRole('button', { name: 'Delete AMC-E2E-0001 Visit #3' }).click()
    await page.getByTestId('confirm-delete-modal').getByRole('button', { name: 'Delete' }).click()
    await expect(page.locator('table').getByText('Visit #3')).toHaveCount(0)
    expect(mock.deletedRequests.some((r) => r.table === 'visits')).toBe(true)

    // Draft Repair Invoice detail: deleting an Invoice Item works cleanly
    await page.goto(`/admin/repair-invoices/${DRAFT_INV_WITH_ITEMS_ID}`)
    await page.getByRole('button', { name: 'Delete Coolant Hose' }).click()
    await page.getByTestId('confirm-delete-modal').getByRole('button', { name: 'Delete' }).click()
    await expect(page.locator('table').getByText('Coolant Hose')).toHaveCount(0)
    expect(mock.deletedRequests.some((r) => r.table === 'invoice_items')).toBe(true)
  })

  test('worker role does not see Delete button on worker notifications', async ({ page }) => {
    await installSupabaseMock(page, {
      notifications: [
        {
          id: '80000000-0000-4000-8000-000000000077',
          user_id: MOCK_WORKER_ID,
          type: 'visit_assigned',
          title: 'Worker Visit Alert',
          body: 'Assigned visit #1',
          link: `/worker/visits/${MOCK_IDS.visitId}`,
          is_read: false,
          created_at: '2026-12-01T04:00:00.000Z',
        },
      ],
    })

    await signInAs(page, 'worker')
    await page.goto('/worker/notifications')
    await expect(page.getByText('Worker Visit Alert')).toBeVisible()
    await expect(page.getByRole('button', { name: /Delete/i })).toHaveCount(0)
  })

  test('Materials & Spare Parts dedicated page: sidebar navigation, CRUD, search, deactivate, repair invoice integration, and Settings cleanup', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await installSupabaseMock(page, {
      materials: [
        {
          id: LINKED_MATERIAL_ID,
          name: 'Used Fuel Filter',
          description: 'OEM Filter',
          unit: 'nos',
          default_price: 2500,
          is_active: true,
        },
      ],
      invoice_items: [
        {
          id: '61000000-0000-4000-8000-000000000099',
          invoice_id: MOCK_IDS.invoiceId,
          material_id: LINKED_MATERIAL_ID,
          name: 'Used Fuel Filter',
          description: null,
          quantity: 1,
          unit: 'nos',
          unit_price: 2500,
          line_total: 2500,
        },
      ],
    })

    await signInAs(page, 'admin')

    // 1. Sidebar displays Materials & Spare Parts icon/link, expands on hover, and navigates to /admin/materials
    const sidebar = page.getByTestId('admin-desktop-sidebar')
    await sidebar.hover()
    const materialsLink = sidebar.getByRole('link', { name: 'Materials & Spare Parts' })
    await expect(materialsLink).toBeVisible()
    await materialsLink.click()
    await expect(page).toHaveURL(/\/admin\/materials$/)
    await expect(materialsLink).toHaveClass(/bg-slate-900/)
    await expect(page.getByRole('heading', { name: 'Materials & Spare Parts' })).toBeVisible()

    // 2. Add a new material
    await page.getByRole('button', { name: '+ Add Material' }).click()
    await page.getByLabel(/Material Name/i).fill('Air Filter Element')
    await page.getByLabel(/Unit/i).fill('pcs')
    await page.getByLabel(/Default Price/i).fill('850')
    await page.getByLabel(/Description/i).fill('Kirloskar 125kVA')
    await page.getByRole('button', { name: 'Save Material' }).click()
    await expect(page.locator('table').getByText('Air Filter Element')).toBeVisible()

    // 3. Search by name/description/unit
    const searchInput = page.getByPlaceholder(/Search by material name/i)
    await searchInput.fill('Kirloskar')
    await expect(page.locator('table').getByText('Air Filter Element')).toBeVisible()
    await expect(page.locator('table').getByText('Used Fuel Filter')).toHaveCount(0)
    await searchInput.fill('')

    // 4. Edit material
    const airRow = page.locator('tbody tr', { hasText: 'Air Filter Element' })
    await airRow.getByRole('button', { name: 'Edit' }).click()
    await page.getByLabel(/Default Price/i).fill('920')
    await page.getByRole('button', { name: 'Update Material' }).click()
    await expect(page.locator('tbody tr', { hasText: 'Air Filter Element' })).toContainText('920.00')

    // 5. Deactivate Used Fuel Filter, keep Air Filter Element active
    const usedRow = page.locator('tbody tr', { hasText: 'Used Fuel Filter' })
    await usedRow.getByRole('button', { name: 'Deactivate' }).click()
    await expect(usedRow).toContainText('Inactive')

    // 6. Verify Repair Invoice quick-fill dropdown shows active new/updated material and excludes deactivated material
    await page.goto('/admin/repair-invoices/new')
    const catalogSelect = page.locator('select', { hasText: 'Custom item (enter manually)' })
    await expect(catalogSelect).toContainText('Air Filter Element (pcs · ₹920.00)')
    await expect(catalogSelect).not.toContainText('Used Fuel Filter')

    // 7. Reactivate Used Fuel Filter back on /admin/materials
    await page.goto('/admin/materials')
    const usedRowAgain = page.locator('tbody tr', { hasText: 'Used Fuel Filter' })
    await usedRowAgain.getByRole('button', { name: 'Activate' }).click()
    await expect(usedRowAgain).toContainText('Active')

    // 8. Verify Settings page no longer displays the Materials catalog while preserving Company Settings & Logo
    await page.goto('/admin/settings')
    await expect(page.getByRole('heading', { name: 'Company Settings' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Logo & PDF Branding' })).toBeVisible()
    await expect(page.getByText(/Materials & Spare Parts Catalog/i)).toHaveCount(0)
  })
})
