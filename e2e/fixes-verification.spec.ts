import { expect, test } from '@playwright/test'
import {
  installSupabaseMock,
  MOCK_IDS,
  MOCK_WORKER_ID,
  signInAs,
} from './helpers/supabaseMock'

test.describe('Customer Code Auto-Gen, Editable Visit Dates & Quotation Approval', () => {
  test('auto-generates sequential permanent customer codes (11 -> 12 -> 13, delete 5 -> 14) and hides manual input on create', async ({
    page,
  }) => {
    const existingCustomers = Array.from({ length: 11 }, (_, i) => {
      const num = i + 1
      return {
        id: `10000000-0000-4000-8000-${String(100 + num).padStart(12, '0')}`,
        customer_code: String(num),
        name: `Existing Customer ${num}`,
        contact_person: 'Contact',
        phone: `90000000${String(num).padStart(2, '0')}`,
        email: null,
        address: 'Hyderabad',
        state: 'Telangana',
        pincode: '500039',
        gst_no: null,
        site_location: 'Site',
        created_at: '2026-01-01T00:00:00.000Z',
      }
    })

    const mock = await installSupabaseMock(page, { customers: existingCustomers })
    await signInAs(page, 'admin')
    await page.goto('/admin/customers')

    // Create customer -> no manual Customer Code input, receives code 12
    await page.getByRole('button', { name: 'Add Customer' }).first().click()
    await expect(page.getByLabel('Customer Code')).toHaveCount(0)
    await page.getByLabel(/Name/i).fill('New Customer Twelve')
    await page.getByRole('button', { name: 'Add Customer' }).last().click()
    await expect(page.getByText('New Customer Twelve')).toBeVisible()
    expect(mock.tables.customers.find((c) => c.name === 'New Customer Twelve')?.customer_code).toBe(
      '12'
    )

    // Create another customer -> receives code 13
    await page.getByRole('button', { name: 'Add Customer' }).first().click()
    await page.getByLabel(/Name/i).fill('New Customer Thirteen')
    await page.getByRole('button', { name: 'Add Customer' }).last().click()
    await expect(page.getByText('New Customer Thirteen')).toBeVisible()
    expect(
      mock.tables.customers.find((c) => c.name === 'New Customer Thirteen')?.customer_code
    ).toBe('13')

    // Edit form shows Customer Code as read-only & disabled
    const row12 = page.locator('tbody tr', { hasText: 'New Customer Twelve' })
    await row12.getByRole('button', { name: 'Edit' }).click()
    await expect(page.getByLabel('Customer Code')).toBeDisabled()
    await expect(page.getByLabel('Customer Code')).toHaveValue('12')
    await page.getByRole('button', { name: 'Cancel' }).click()

    // Delete customer 5 -> remaining codes stay unchanged
    await page.getByRole('button', { name: 'Delete Existing Customer 5' }).click()
    await page.getByTestId('confirm-delete-modal').getByRole('button', { name: 'Delete' }).click()
    await expect(page.getByText('Existing Customer 5', { exact: true })).toHaveCount(0)
    expect(mock.tables.customers.find((c) => c.name === 'Existing Customer 6')?.customer_code).toBe(
      '6'
    )
    expect(mock.tables.customers.find((c) => c.name === 'Existing Customer 11')?.customer_code).toBe(
      '11'
    )

    // Next customer receives 14 (never reuses 5)
    await page.getByRole('button', { name: 'Add Customer' }).first().click()
    await page.getByLabel(/Name/i).fill('New Customer Fourteen')
    await page.getByRole('button', { name: 'Add Customer' }).last().click()
    await expect(page.getByText('New Customer Fourteen')).toBeVisible()
    expect(
      mock.tables.customers.find((c) => c.name === 'New Customer Fourteen')?.customer_code
    ).toBe('14')
  })

  test('admin can edit AMC visit scheduled date inline, it persists on reload, and shows in Worker Portal', async ({
    page,
  }) => {
    await installSupabaseMock(page, {
      v_visits: [
        {
          id: '40000000-0000-4000-8000-000000000901',
          contract_id: MOCK_IDS.contractId,
          visit_no: 9,
          scheduled_date: '2026-12-28',
          worker_id: MOCK_WORKER_ID,
          status: 'assigned',
          pending_reason: null,
          rescheduled_from: null,
          started_at: null,
          completed_at: null,
          effective_status: 'assigned',
          scheduled_date_manual: false,
        },
      ],
    })

    await signInAs(page, 'admin')
    await page.goto('/admin/visits')

    const row = page.locator('tbody tr', { hasText: 'Visit #9' })
    await expect(row).toContainText('28/12/2026')
    await row.getByRole('button', { name: 'Edit scheduled date for Visit #9' }).click()
    await row.getByLabel('Scheduled date for Visit #9').fill('2027-01-15')
    await row.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByTestId('toast-success')).toContainText(/15\/01\/2027/)

    // Persists across full reload
    await page.reload()
    await expect(page.locator('tbody tr', { hasText: 'Visit #9' })).toContainText('15/01/2027')

    // Sign out and check Worker Portal reflects updated scheduled date
    const sidebar = page.getByTestId('admin-desktop-sidebar')
    await sidebar.hover()
    await sidebar.getByRole('button', { name: 'Sign Out' }).click()
    await expect(page).toHaveURL(/\/login$/)

    await signInAs(page, 'worker')
    await page.goto('/worker/visits')
    await expect(page.getByText('15/01/2027')).toBeVisible()
  })

  test('approves AMC and Normal Quotations via approve_quotation_with_stock and deducts stock once', async ({
    page,
  }) => {
    const matId = '70000000-0000-4000-8000-000000000901'
    const normalQtId = '50000000-0000-4000-8000-000000000901'
    const amcQtId = '50000000-0000-4000-8000-000000000902'

    const mock = await installSupabaseMock(page, {
      materials: [
        {
          id: matId,
          name: 'Oil Filter Pro',
          part_no: 'OFP-1',
          hsn: '84212300',
          description: null,
          unit: 'nos',
          stock_quantity: 10,
          default_price: 500,
          is_active: true,
        },
      ],
      quotations: [
        {
          id: normalQtId,
          quotation_no: 'YK/QTN-901-26/27',
          quotation_type: 'normal',
          version: 1,
          parent_quotation_id: null,
          status: 'sent',
          customer_id: MOCK_IDS.customerId,
          generator_id: MOCK_IDS.generatorId,
          quote_date: '2026-12-25',
          start_date: null,
          end_date: null,
          duration_months: 12,
          visits_count: 1,
          contact_person: null,
          contact_phone: null,
          tax_rate: 18,
          gst_type: 'intra_state',
          subtotal: 1500,
          cgst: 135,
          sgst: 135,
          igst: 0,
          total: 1770,
          terms: [],
          snapshot: {
            quotation_type: 'normal',
            items: [
              {
                material_id: matId,
                name: 'Oil Filter Pro',
                qty: 3,
                unit_price: 500,
              },
            ],
          },
          converted_contract_id: null,
          stock_deducted: false,
          created_at: '2026-12-25T05:00:00.000Z',
        },
        {
          id: amcQtId,
          quotation_no: 'YK/AMC-902-26/27',
          quotation_type: 'amc',
          version: 1,
          parent_quotation_id: null,
          status: 'sent',
          customer_id: MOCK_IDS.customerId,
          generator_id: MOCK_IDS.generatorId,
          quote_date: '2026-12-25',
          start_date: '2027-01-01',
          end_date: '2027-12-31',
          duration_months: 12,
          visits_count: 4,
          contact_person: null,
          contact_phone: null,
          tax_rate: 18,
          gst_type: 'intra_state',
          subtotal: 12000,
          cgst: 1080,
          sgst: 1080,
          igst: 0,
          total: 14160,
          terms: [],
          snapshot: null,
          converted_contract_id: null,
          stock_deducted: false,
          created_at: '2026-12-25T05:05:00.000Z',
        },
      ],
    })

    await signInAs(page, 'admin')
    await page.goto('/admin/quotations')

    // Approve Normal Quotation -> deducts 3 from stock (10 -> 7)
    const normalRow = page.locator('tbody tr', { hasText: 'YK/QTN-901-26/27' })
    await normalRow.getByRole('button', { name: 'Approve' }).click()
    await page.getByRole('button', { name: 'Confirm Approve' }).click()
    await expect(page.locator('tbody tr', { hasText: 'YK/QTN-901-26/27' })).toContainText(
      'Approved'
    )
    expect(mock.tables.materials[0].stock_quantity).toBe(7)
    await expect(page.getByText(/Could not find the function/i)).toHaveCount(0)

    // Approve AMC Quotation -> status changes to Approved, stock stays 7
    const amcRow = page.locator('tbody tr', { hasText: 'YK/AMC-902-26/27' })
    await amcRow.getByRole('button', { name: 'Approve' }).click()
    await page.getByRole('button', { name: 'Confirm Approve' }).click()
    await expect(page.locator('tbody tr', { hasText: 'YK/AMC-902-26/27' })).toContainText('Approved')
    expect(mock.tables.materials[0].stock_quantity).toBe(7)
  })
})
