import { expect, test } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { installSupabaseMock, signInAs } from './helpers/supabaseMock'

const ARTIFACT_DIR = process.env.NORMAL_QUOTATION_ARTIFACT_DIR || ''

const CUST_ID = '10000000-0000-4000-8000-000000001401'
const GEN_ID = '20000000-0000-4000-8000-000000001401'
const EXISTING_AMC_ID = '50000000-0000-4000-8000-000000001401'

test.describe('AMC & Normal Quotations Unified Module', () => {
  test('supports type selection modal, Normal Quotation CRUD/PDF/approval/delete, dashboard filters, and preserves AMC quotations', async ({
    page,
  }) => {
    const consoleErrors: string[] = []
    const pageErrors: string[] = []
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text())
    })
    page.on('pageerror', (err) => pageErrors.push(err.message))

    await page.setViewportSize({ width: 1280, height: 1000 })
    const mock = await installSupabaseMock(page, {
      customers: [
        {
          id: CUST_ID,
          customer_code: '001/26-27',
          name: 'M/S. Autumn West Apartment',
          contact_person: 'Mr. Ramesh Kumar',
          phone: '9848011122',
          email: null,
          address: 'Film Nagar, Hyderabad',
          state: 'Telangana',
          pincode: '500096',
          gst_no: '36AABCA1234B1Z2',
          site_location: 'Film Nagar, Hyderabad',
        },
      ],
      generators: [
        {
          id: GEN_ID,
          customer_id: CUST_ID,
          manufacturer: 'KOEL',
          model: 'RB33',
          kva: 30,
          serial_number: '47.9015/1000046',
          installation_date: '2024-01-01',
        },
      ],
      materials: [
        {
          id: '70000000-0000-4000-8000-000000001401',
          name: 'Engine Oil Filter',
          part_no: '006002508F1-PB',
          hsn: '84212300',
          description: null,
          unit: 'nos',
          default_price: 550,
          stock_quantity: 20,
          is_active: true,
        },
      ],
      quotations: [
        {
          id: EXISTING_AMC_ID,
          quotation_no: 'YK/AMC-001-26/27',
          version: 1,
          parent_quotation_id: null,
          status: 'sent',
          customer_id: CUST_ID,
          generator_id: GEN_ID,
          quote_date: '2026-12-10',
          start_date: '2027-01-01',
          end_date: '2027-12-31',
          duration_months: 12,
          visits_count: 12,
          contact_person: 'Mr. Ramesh Kumar',
          contact_phone: '9848011122',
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
          created_at: '2026-12-10T04:00:00.000Z',
        },
      ],
      quotation_items: [
        {
          id: '51000000-0000-4000-8000-000000001401',
          quotation_id: EXISTING_AMC_ID,
          sort_order: 1,
          description: 'Annual Maintenance Contract for 30 KVA KOEL DG Set',
          amount: 12000,
        },
      ],
    })
    mock.tables.company_settings = []

    await signInAs(page, 'admin')
    await page.goto('/admin/quotations')

    // 1. Clicking Create Quotation opens the Quotation Type Selection modal
    await page.getByRole('button', { name: 'Create Quotation' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await expect(page.getByTestId('select-amc-quotation-btn')).toBeVisible()
    await expect(page.getByTestId('select-normal-quotation-btn')).toBeVisible()

    // 2. Selecting AMC opens existing AMC Quotation form
    await page.getByTestId('select-amc-quotation-btn').click()
    await expect(page).toHaveURL(/\/admin\/quotations\/new$/)
    await expect(page.getByRole('heading', { name: 'Create Quotation' })).toBeVisible()

    // 3. Go back and select Normal Quotation
    await page.goto('/admin/quotations')
    await page.getByRole('button', { name: 'Create Quotation' }).click()
    await page.getByTestId('select-normal-quotation-btn').click()
    await expect(page).toHaveURL(/\/admin\/quotations\/new\/normal$/)
    await expect(page.getByTestId('next-normal-quotation-no-preview')).toContainText(
      'YK/QTN-001-26/27'
    )

    // AMC-specific fields (AMC Visits / Service Start Date) must NOT appear in Normal Quotation form
    await expect(page.locator('#visits_count')).toHaveCount(0)
    await expect(page.locator('#start_date')).toHaveCount(0)

    // 4. Create a Normal Quotation WITHOUT selecting a generator or AMC contract
    await page.locator('#nq_customer_id').selectOption(CUST_ID)
    await page.locator('#nq_payment_terms').fill('50% advance, 50% on delivery')
    await page.locator('#nq_remarks').fill('Genuine OEM spare parts with 6 months warranty.')

    // Item 1: exact Repair Invoice calculation example (Qty 2, Unit Price 100 -> Amount 84.75, Total Value 169.50, Tax 30.51)
    await page.getByLabel('Item 1 Name').fill('Diesel Filter')
    await page.getByLabel('Item 1 Part No.').fill('DF-100-A')
    await page.getByLabel('Item 1 HSN').fill('84212300')
    await page.getByLabel('Item 1 Qty').fill('2')
    await page.getByLabel('Item 1 Unit Price').fill('100')
    await expect(page.getByText(/Amount \(Before GST\): ₹84\.75 · Total Value: ₹169\.50/)).toBeVisible()

    // Item 2: via bottom Add Item + Materials Catalog quick-fill, then override Unit Price to 200 (-> Amount 169.49, Total Value 169.49, Tax 30.51)
    await page.getByTestId('nq-add-item-bottom-btn').click()
    await page.locator('select').filter({ hasText: 'Custom item (enter manually)' }).nth(1).selectOption('70000000-0000-4000-8000-000000001401')
    await expect(page.getByLabel('Item 2 Name')).toHaveValue('Engine Oil Filter')
    await expect(page.getByLabel('Item 2 Part No.')).toHaveValue('006002508F1-PB')
    await expect(page.getByLabel('Item 2 HSN')).toHaveValue('84212300')
    await expect(page.getByLabel('Item 2 Unit Price')).toHaveValue('550')
    await page.getByLabel('Item 2 Unit Price').fill('200')
    await expect(page.getByText(/Amount \(Before GST\): ₹169\.49 · Total Value: ₹169\.49/)).toBeVisible()

    // Verify all 4 default Normal Quotation Terms & Conditions are auto-populated (and Invoiced Material is NOT present)
    await expect(page.getByLabel('Condition 1', { exact: true })).toHaveValue(
      'Payment Terms: 100% payment shall be made in advance before the delivery of materials.'
    )
    await expect(page.getByLabel('Condition 2', { exact: true })).toHaveValue(
      'Return & Refund Policy: Once the material is accepted, it shall not be returned or refunded under any circumstances.'
    )
    await expect(page.getByLabel('Condition 3', { exact: true })).toHaveValue(
      'Quotation Validity: This quotation shall remain valid for a period of 30 days from the date of issue.'
    )
    await expect(page.getByLabel('Condition 4', { exact: true })).toHaveValue(
      'Jurisdiction: All disputes, if any, shall be subject to the exclusive jurisdiction of the courts in Rangareddy District, Telangana.'
    )
    await expect(page.getByText(/Invoiced Material:/i)).toHaveCount(0)

    // Customize Condition 1 & add Condition 5
    await page
      .getByLabel('Condition 1', { exact: true })
      .fill('Prices are valid for 30 days from quotation date.')
    await page.getByTestId('nq-add-condition-bottom-btn').click()
    await page
      .getByLabel('Condition 5', { exact: true })
      .fill('Delivery within 5 working days of advance payment.')

    await page.getByRole('button', { name: /Create Normal Quotation/i }).click()
    await expect(page).toHaveURL(/\/admin\/quotations\/[0-9a-f-]+$/)
    await expect(page.getByRole('heading', { name: /YK\/QTN-001-26\/27/i })).toBeVisible()
    // Detail page shows full Normal Quotation item breakdown matching Invoice calculation
    await expect(page.locator('table')).toContainText('84.75')
    await expect(page.locator('table')).toContainText('169.50')
    await expect(page.locator('table')).toContainText('169.49')

    // 5. Reopen in Edit mode -> routes automatically to NormalQuotationFormPage with all values preserved cleanly (no double-division)
    await page.getByRole('link', { name: 'Edit', exact: true }).click()
    await expect(page.getByRole('heading', { name: /Edit Normal Quotation YK\/QTN-001-26\/27/i })).toBeVisible()
    await expect(page.getByLabel('Item 1 Part No.')).toHaveValue('DF-100-A')
    await expect(page.getByText(/Amount \(Before GST\): ₹84\.75 · Total Value: ₹169\.50/)).toBeVisible()
    await expect(page.getByLabel('Condition 1', { exact: true })).toHaveValue(
      'Prices are valid for 30 days from quotation date.'
    )
    await page.getByRole('button', { name: /Save Quotation Changes/i }).click()
    await expect(page).toHaveURL(/\/admin\/quotations\/[0-9a-f-]+$/)

    // 6. Open Normal Quotation PDF -> must be QUOTATION (NOT Invoice) matching Invoice PDF layout & math identically
    await page.getByRole('link', { name: /Preview \/ Print PDF/i }).click()
    const nqSheet = page.getByTestId('yk-normal-quotation-pdf-sheet')
    await expect(nqSheet).toBeVisible()
    await expect(nqSheet.locator('img[src="/yk-infra-logo.svg"]')).toBeVisible()
    await expect(nqSheet).toContainText('QUOTATION')
    await expect(nqSheet).not.toContainText('Invoice No:')
    await expect(nqSheet).not.toContainText('Tax is payable on reverse charge')
    await expect(nqSheet).toContainText('YK/QTN-001-26/27')
    await expect(nqSheet).toContainText('Valid Until:')

    const itemsTable = nqSheet.locator('table.yk-quotation-table').first()
    const row1Cells = itemsTable.locator('tbody tr', { hasText: 'Diesel Filter' }).first().locator('td')
    await expect(row1Cells.nth(2)).toHaveText('DF-100-A')
    await expect(row1Cells.nth(3)).toHaveText('84212300')
    await expect(row1Cells.nth(4)).toHaveText('2.00')
    await expect(row1Cells.nth(5)).toHaveText('84.75')
    await expect(row1Cells.nth(6)).toHaveText('169.50')
    await expect(row1Cells.nth(7)).toHaveText('18%')
    await expect(row1Cells.nth(8)).toHaveText('30.51')

    const row2Cells = itemsTable.locator('tbody tr', { hasText: 'Engine Oil Filter' }).first().locator('td')
    await expect(row2Cells.nth(4)).toHaveText('1.00')
    await expect(row2Cells.nth(5)).toHaveText('169.49')
    await expect(row2Cells.nth(6)).toHaveText('169.49')
    await expect(row2Cells.nth(7)).toHaveText('18%')
    await expect(row2Cells.nth(8)).toHaveText('30.51')

    await expect(nqSheet).toContainText('338.99')
    await expect(nqSheet).toContainText('61.02')
    await expect(nqSheet).toContainText('400.01')
    await expect(nqSheet).toContainText('50% advance, 50% on delivery')
    await expect(nqSheet).toContainText('Genuine OEM spare parts with 6 months warranty.')
    await expect(nqSheet.getByTestId('yk-nq-terms-table')).toContainText(
      '1) Prices are valid for 30 days from quotation date.'
    )
    await expect(nqSheet.getByTestId('yk-nq-terms-table')).toContainText(
      '3) Quotation Validity: This quotation shall remain valid for a period of 30 days from the date of issue.'
    )
    await expect(nqSheet.getByTestId('yk-nq-terms-table')).toContainText(
      '5) Delivery within 5 working days of advance payment.'
    )
    await expect(nqSheet.getByTestId('yk-nq-terms-table')).not.toContainText('Invoiced Material:')
    await expect(nqSheet).toContainText('50200069821612')
    await expect(nqSheet).toContainText('Authorised Signatory')

    // Customer address vertical partition has 2 bordered columns
    await expect(nqSheet.getByTestId('yk-nq-customer-partition-row').locator('td')).toHaveCount(2)

    if (ARTIFACT_DIR) {
      fs.mkdirSync(ARTIFACT_DIR, { recursive: true })
      await nqSheet.screenshot({
        path: path.join(ARTIFACT_DIR, 'sample-normal-quotation.png'),
      })
      const pdfBytes = await page.pdf({
        format: 'A4',
        printBackground: true,
        preferCSSPageSize: true,
      })
      fs.writeFileSync(path.join(ARTIFACT_DIR, 'sample-normal-quotation.pdf'), pdfBytes)
      expect(pdfBytes.toString('latin1').startsWith('%PDF-')).toBe(true)
      expect(pdfBytes.toString('latin1').trimEnd().endsWith('%%EOF')).toBe(true)
    }

    // 7. Dashboard displays BOTH types with badges & Type Filter works accurately
    await page.goto('/admin/quotations')
    await expect(page.locator('tr', { hasText: 'YK/AMC-001-26/27' })).toContainText('AMC')
    await expect(page.locator('tr', { hasText: 'YK/QTN-001-26/27' })).toContainText('Normal')

    // Filter: Normal Quotations only
    await page.getByLabel('Filter by Quotation Type').selectOption('normal')
    await expect(page.locator('tr', { hasText: 'YK/QTN-001-26/27' })).toBeVisible()
    await expect(page.locator('tr', { hasText: 'YK/AMC-001-26/27' })).toHaveCount(0)

    // Filter: AMC Quotations only
    await page.getByLabel('Filter by Quotation Type').selectOption('amc')
    await expect(page.locator('tr', { hasText: 'YK/AMC-001-26/27' })).toBeVisible()
    await expect(page.locator('tr', { hasText: 'YK/QTN-001-26/27' })).toHaveCount(0)

    // Filter: All Types
    await page.getByLabel('Filter by Quotation Type').selectOption('')
    await expect(page.locator('tr', { hasText: 'YK/AMC-001-26/27' })).toBeVisible()
    await expect(page.locator('tr', { hasText: 'YK/QTN-001-26/27' })).toBeVisible()

    // 8. Verify AMC quotation PDF continues using AMC template unchanged
    await page.goto(`/admin/quotations/${EXISTING_AMC_ID}/pdf`)
    await expect(page.getByTestId('yk-quotation-pdf-sheet')).toBeVisible()
    await expect(page.getByTestId('yk-quotation-pdf-sheet')).toContainText(
      'QUOTATION FOR DGSET ANNUAL MAINTENANCE CONTRACT'
    )

    // 9. Approve Normal Quotation from Dashboard
    await page.goto('/admin/quotations')
    const normalRow = page.locator('tr', { hasText: 'YK/QTN-001-26/27' })
    await normalRow.getByRole('button', { name: 'Approve' }).click()
    await page.getByRole('button', { name: /Confirm Approve/i }).click()
    await expect(normalRow).toContainText(/Approved/i)

    // 10. Create a second Normal Quotation (YK/QTN-002-26/27) and Delete it cleanly
    await page.goto('/admin/quotations/new/normal')
    await expect(page.getByTestId('next-normal-quotation-no-preview')).toContainText(
      'YK/QTN-002-26/27'
    )
    await page.locator('#nq_customer_id').selectOption(CUST_ID)
    await page.getByLabel('Item 1 Name').fill('Labour Visit')
    await page.getByLabel('Item 1 Qty').fill('1')
    await page.getByLabel('Item 1 Unit Price').fill('1500')
    await page.getByRole('button', { name: /Create Normal Quotation/i }).click()
    await expect(page).toHaveURL(/\/admin\/quotations\/[0-9a-f-]+$/)

    await page.goto('/admin/quotations')
    const secondRow = page.locator('tr', { hasText: 'YK/QTN-002-26/27' })
    await expect(secondRow).toBeVisible()
    await secondRow.getByRole('button', { name: /Delete/i }).click()
    await page.getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(page.locator('tr', { hasText: 'YK/QTN-002-26/27' })).toHaveCount(0)

    expect(consoleErrors).toEqual([])
    expect(pageErrors).toEqual([])
  })

  test('supports editable Quotation Number with duplicate validation for both AMC and Normal Quotations', async ({
    page,
  }) => {
    const consoleErrors: string[] = []
    const pageErrors: string[] = []
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text())
    })
    page.on('pageerror', (err) => pageErrors.push(err.message))

    const mock = await installSupabaseMock(page, {
      customers: [
        {
          id: CUST_ID,
          customer_code: '001/26-27',
          name: 'M/S. Autumn West Apartment',
          contact_person: 'Mr. Ramesh Kumar',
          phone: '9848011122',
          email: null,
          address: 'Film Nagar, Hyderabad',
          state: 'Telangana',
          pincode: '500096',
          gst_no: '36AABCA1234B1Z2',
          site_location: 'Film Nagar, Hyderabad',
        },
      ],
      generators: [
        {
          id: GEN_ID,
          customer_id: CUST_ID,
          manufacturer: 'KOEL',
          model: 'RB33',
          kva: 30,
          serial_number: '47.9015/1000046',
          installation_date: '2024-01-01',
        },
      ],
      quotations: [
        {
          id: EXISTING_AMC_ID,
          quotation_no: 'YK/AMC-001-26/27',
          quotation_type: 'amc',
          version: 1,
          parent_quotation_id: null,
          status: 'draft',
          customer_id: CUST_ID,
          generator_id: GEN_ID,
          quote_date: '2026-12-10',
          start_date: '2027-01-01',
          end_date: '2027-12-31',
          duration_months: 12,
          visits_count: 12,
          contact_person: 'Mr. Ramesh Kumar',
          contact_phone: '9848011122',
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
          created_at: '2026-12-10T04:00:00.000Z',
        },
      ],
      quotation_items: [
        {
          id: '51000000-0000-4000-8000-000000001401',
          quotation_id: EXISTING_AMC_ID,
          sort_order: 1,
          description: 'Annual Maintenance Contract for 30 KVA KOEL DG Set',
          amount: 12000,
        },
      ],
    })
    mock.tables.company_settings = []

    await signInAs(page, 'admin')

    // 1. AMC Quotation: auto-populated YK/AMC-002-26/27, duplicate blocked, custom number saved & editable
    await page.goto('/admin/quotations/new')
    await expect(page.locator('#quotation_no')).toHaveValue('YK/AMC-002-26/27')
    await page.locator('#customer_id').selectOption(CUST_ID)
    await page.locator('#generator_id').selectOption(GEN_ID)
    await page.locator('#start_date').fill('2027-01-01')
    await page.locator('#end_date').fill('2027-12-31')
    await page.locator('#visits_count').fill('12')
    await page.locator('textarea[id^="desc_"]').first().fill('AMC Service')
    await page.locator('input[id^="amt_"]').first().fill('10000')

    // Duplicate check
    await page.locator('#quotation_no').fill('YK/AMC-001-26/27')
    await page.getByRole('button', { name: /Create Quotation/i }).click()
    await expect(page.getByRole('alert')).toContainText(/already exists/i)

    // Manual AMC number
    await page.locator('#quotation_no').fill('YK/AMC-105-26/27')
    await page.getByRole('button', { name: /Create Quotation/i }).click()
    await expect(page).toHaveURL(/\/admin\/quotations\/[0-9a-f-]+$/)
    await expect(page.getByRole('heading', { name: /YK\/AMC-105-26\/27/i })).toBeVisible()

    // Edit AMC Quotation number
    await page.getByRole('link', { name: 'Edit', exact: true }).click()
    await expect(page.locator('#quotation_no')).toHaveValue('YK/AMC-105-26/27')
    await page.locator('#quotation_no').fill('YK/AMC-106-26/27')
    await page.getByRole('button', { name: /Save Quotation Changes/i }).click()
    await expect(page).toHaveURL(/\/admin\/quotations\/[0-9a-f-]+$/)
    await expect(page.getByRole('heading', { name: /YK\/AMC-106-26\/27/i })).toBeVisible()

    // 2. Normal Quotation: editable number, duplicate blocked, custom number saved & editable
    await page.goto('/admin/quotations/new/normal')
    await expect(page.locator('#nq_quotation_no')).toHaveValue('YK/QTN-001-26/27')
    await page.locator('#nq_customer_id').selectOption(CUST_ID)
    await page.getByLabel('Item 1 Name').fill('Air Filter')
    await page.getByLabel('Item 1 Qty').fill('1')
    await page.getByLabel('Item 1 Unit Price').fill('500')

    // Duplicate against existing AMC number blocked
    await page.locator('#nq_quotation_no').fill('YK/AMC-106-26/27')
    await page.getByRole('button', { name: /Create Normal Quotation/i }).click()
    await expect(page.getByRole('alert')).toContainText(/already exists/i)

    // Manual Normal Quotation number
    await page.locator('#nq_quotation_no').fill('YK/QTN-050-26/27')
    await page.getByRole('button', { name: /Create Normal Quotation/i }).click()
    await expect(page).toHaveURL(/\/admin\/quotations\/[0-9a-f-]+$/)
    await expect(page.getByRole('heading', { name: /YK\/QTN-050-26\/27/i })).toBeVisible()

    // Edit Normal Quotation number
    await page.getByRole('link', { name: 'Edit', exact: true }).click()
    await expect(page.locator('#nq_quotation_no')).toHaveValue('YK/QTN-050-26/27')
    await page.locator('#nq_quotation_no').fill('YK/QTN-051-26/27')
    await page.getByRole('button', { name: /Save Quotation Changes/i }).click()
    await expect(page).toHaveURL(/\/admin\/quotations\/[0-9a-f-]+$/)
    await expect(page.getByRole('heading', { name: /YK\/QTN-051-26\/27/i })).toBeVisible()

    await page.getByRole('link', { name: /Preview \/ Print PDF/i }).click()
    await expect(page.getByTestId('yk-normal-quotation-pdf-sheet')).toContainText('YK/QTN-051-26/27')

    expect(consoleErrors).toEqual([])
    expect(pageErrors).toEqual([])
  })
})
