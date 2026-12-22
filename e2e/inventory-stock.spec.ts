import { expect, test } from '@playwright/test'
import { installSupabaseMock, MOCK_IDS, signInAs } from './helpers/supabaseMock'

const AIR_FILTER_ID = '70000000-0000-4000-8000-000000009101'

test.describe('Materials Catalog & Atomic Approval Stock Deduction', () => {
  test('manages full material fields, keeps stock unchanged on drafts, deducts once on approval, blocks over-deduction & concurrent double-deduction, and ignores custom items', async ({
    page,
  }) => {
    const consoleErrors: string[] = []
    const pageErrors: string[] = []
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text())
    })
    page.on('pageerror', (err) => pageErrors.push(err.message))

    const mock = await installSupabaseMock(page, {
      materials: [
        {
          id: AIR_FILTER_ID,
          name: 'Air Filter',
          part_no: '00611571H1',
          hsn: '84219900',
          description: 'OEM Primary Air Filter Element',
          unit: 'nos',
          default_price: 850,
          stock_quantity: 12,
          is_active: true,
        },
      ],
    })
    mock.tables.repair_invoices = []
    mock.tables.invoice_items = []
    mock.tables.company_settings = []

    await signInAs(page, 'admin')

    // 1. Verify Materials & Spare Parts displays Item Name, Part No., HSN, Available Stock (12), Unit Price, Total Amount (10,200.00)
    await page.goto('/admin/materials')
    const airFilterRow = page.locator('tr', { hasText: 'Air Filter' })
    await expect(airFilterRow).toBeVisible()
    await expect(airFilterRow).toContainText('00611571H1')
    await expect(airFilterRow).toContainText('84219900')
    await expect(page.getByTestId(`material-stock-${AIR_FILTER_ID}`)).toHaveText('12')
    await expect(airFilterRow).toContainText('850.00')
    await expect(airFilterRow).toContainText('10,200.00')

    // 2. Create a draft Repair Invoice with 10 Air Filters + 1 custom manual item
    await page.goto('/admin/repair-invoices/new')
    await page.locator('#customer_id').selectOption(MOCK_IDS.customerId)
    await page.locator('#repair_description').fill('AIR FILTER REPLACEMENT')

    // Select Air Filter from catalog -> auto-populates Item Name, Part No., HSN, Unit Price, Description
    await page
      .locator('select')
      .filter({ hasText: 'Custom item (enter manually)' })
      .first()
      .selectOption(AIR_FILTER_ID)
    await expect(page.getByLabel('Item 1 Name')).toHaveValue('Air Filter')
    await expect(page.getByLabel('Item 1 Part No.')).toHaveValue('00611571H1')
    await expect(page.getByLabel('Item 1 HSN')).toHaveValue('84219900')
    await expect(page.getByLabel('Item 1 Unit Price')).toHaveValue('850')
    await expect(page.getByLabel('Item 1 Description')).toHaveValue('OEM Primary Air Filter Element')

    // Change quantity to 10 -> live Total Amount = 10 × 850 = ₹8,500.00
    await page.getByLabel('Item 1 Qty').fill('10')
    await expect(page.getByText(/Total Amount: ₹8,500\.00/)).toBeVisible()

    // Add a custom manual item (not linked to catalog)
    await page.getByTestId('add-item-bottom-btn').click()
    await page.getByLabel('Item 2 Name').fill('Emergency Service Callout')
    await page.getByLabel('Item 2 Qty').fill('1')
    await page.getByLabel('Item 2 Unit Price').fill('1000')

    const getAirFilterStock = () =>
      mock.tables.materials.find((m) => String(m.id) === AIR_FILTER_ID)?.stock_quantity

    // Stock must STILL be 12 before saving
    expect(getAirFilterStock()).toBe(12)

    // Save draft invoice
    await page.getByRole('button', { name: /Create Repair Invoice/i }).click()
    await expect(page).toHaveURL(/\/admin\/repair-invoices\/[0-9a-f-]+$/)
    const firstInvoiceUrl = page.url()
    const firstInvoiceId = firstInvoiceUrl.split('/').pop() as string

    // 3. Verify inventory STILL shows 12 after saving draft
    await page.goto('/admin/materials')
    await expect(page.getByTestId(`material-stock-${AIR_FILTER_ID}`)).toHaveText('12')

    // 4. Approve the invoice -> inventory deducts 10, leaving 2 (custom item does not touch inventory)
    await page.goto(firstInvoiceUrl)
    await page.getByRole('button', { name: 'Approve Invoice' }).click()
    await page.getByRole('button', { name: /Confirm Approve/i }).click()
    await expect(page.getByText(/Inventory stock updated for 1 linked material/i)).toBeVisible()

    // 5. Verify inventory now shows 2
    await page.goto('/admin/materials')
    await expect(page.getByTestId(`material-stock-${AIR_FILTER_ID}`)).toHaveText('2')

    // 6. Reopen the approved invoice -> stock remains 2
    await page.goto(firstInvoiceUrl)
    await expect(page.getByText(/Approved & Immutable/i)).toBeVisible()
    expect(getAirFilterStock()).toBe(2)

    // 7. Repeated approval attempt on the same invoice -> idempotent, stock remains 2
    const repeatResp = await page.evaluate(async (invId) => {
      const res = await fetch(
        `${window.location.origin}/rest/v1/rpc/approve_repair_invoice_with_stock`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ p_invoice_id: invId }),
        }
      )
      return res.json()
    }, firstInvoiceId)
    expect(repeatResp.already_approved).toBe(true)
    expect(getAirFilterStock()).toBe(2)

    // 8. Create a second draft invoice requesting 5 Air Filters (only 2 available) -> approval blocked
    await page.goto('/admin/repair-invoices/new')
    await page.locator('#customer_id').selectOption(MOCK_IDS.customerId)
    await page
      .locator('select')
      .filter({ hasText: 'Custom item (enter manually)' })
      .first()
      .selectOption(AIR_FILTER_ID)
    await page.getByLabel('Item 1 Qty').fill('5')
    await page.getByRole('button', { name: /Create Repair Invoice/i }).click()
    await expect(page).toHaveURL(/\/admin\/repair-invoices\/[0-9a-f-]+$/)

    await page.getByRole('button', { name: 'Approve Invoice' }).click()
    await page.getByRole('button', { name: /Confirm Approve/i }).click()
    await expect(page.getByRole('alert')).toContainText(
      /Insufficient stock for "Air Filter": requested 5, available 2/i
    )
    // Stock remains 2 and invoice remains unapproved
    expect(getAirFilterStock()).toBe(2)

    // 9. Two simultaneous approval requests for 2 units each when only 2 remain -> only one succeeds, stock never goes negative
    const invAId = '60000000-0000-4000-8000-000000009901'
    const invBId = '60000000-0000-4000-8000-000000009902'
    mock.tables.repair_invoices.push(
      {
        id: invAId,
        invoice_no: '098/26-27',
        status: 'draft',
        customer_id: MOCK_IDS.customerId,
        generator_id: null,
        visit_id: null,
        contract_id: null,
        repair_description: 'Concurrent A',
        photo_paths: [],
        technician_remarks: null,
        labour_charges: 0,
        additional_charges: 0,
        tax_rate: 18,
        gst_type: 'intra_state',
        materials_total: 1440.68,
        subtotal: 1440.68,
        cgst: 129.66,
        sgst: 129.66,
        igst: 0,
        total: 1700,
        created_by: null,
        approved_by: null,
        approved_at: null,
        rejection_reason: null,
        created_at: new Date().toISOString(),
      },
      {
        id: invBId,
        invoice_no: '099/26-27',
        status: 'draft',
        customer_id: MOCK_IDS.customerId,
        generator_id: null,
        visit_id: null,
        contract_id: null,
        repair_description: 'Concurrent B',
        photo_paths: [],
        technician_remarks: null,
        labour_charges: 0,
        additional_charges: 0,
        tax_rate: 18,
        gst_type: 'intra_state',
        materials_total: 1440.68,
        subtotal: 1440.68,
        cgst: 129.66,
        sgst: 129.66,
        igst: 0,
        total: 1700,
        created_by: null,
        approved_by: null,
        approved_at: null,
        rejection_reason: null,
        created_at: new Date().toISOString(),
      }
    )
    mock.tables.invoice_items.push(
      {
        id: '61000000-0000-4000-8000-000000009901',
        invoice_id: invAId,
        material_id: AIR_FILTER_ID,
        name: 'Air Filter',
        description: null,
        quantity: 2,
        unit: 'nos',
        unit_price: 720.34,
        line_total: 1440.68,
      },
      {
        id: '61000000-0000-4000-8000-000000009902',
        invoice_id: invBId,
        material_id: AIR_FILTER_ID,
        name: 'Air Filter',
        description: null,
        quantity: 2,
        unit: 'nos',
        unit_price: 720.34,
        line_total: 1440.68,
      }
    )

    const [resA, resB] = await page.evaluate(
      async ([idA, idB]) => {
        const call = (id: string) =>
          fetch(`${window.location.origin}/rest/v1/rpc/approve_repair_invoice_with_stock`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ p_invoice_id: id }),
          }).then(async (r) => ({ status: r.status, body: await r.json() }))
        return Promise.all([call(idA), call(idB)])
      },
      [invAId, invBId]
    )

    const statuses = [resA.status, resB.status].sort((a, b) => a - b)
    expect(statuses).toEqual([200, 400])
    expect(getAirFilterStock()).toBe(0)

    const unexpectedConsoleErrors = consoleErrors.filter(
      (msg) => !msg.includes('status of 400 (Bad Request)')
    )
    expect(unexpectedConsoleErrors).toEqual([])
    expect(pageErrors).toEqual([])
  })

  test('displays Red (0-10), Orange (11-19), Green (20+) indicators after Status and syncs Dashboard Low Stock Alerts on replenishment', async ({
    page,
  }) => {
    const id0 = '70000000-0000-4000-8000-000000009200'
    const id10 = '70000000-0000-4000-8000-000000009210'
    const id11 = '70000000-0000-4000-8000-000000009211'
    const id19 = '70000000-0000-4000-8000-000000009219'
    const id20 = '70000000-0000-4000-8000-000000009220'
    const id21 = '70000000-0000-4000-8000-000000009221'

    await installSupabaseMock(page, {
      materials: [
        {
          id: id0,
          name: 'Battery Pack',
          part_no: 'BT-000',
          hsn: '85071000',
          description: null,
          unit: 'nos',
          default_price: 4500,
          stock_quantity: 0,
          is_active: true,
        },
        {
          id: id10,
          name: 'Fuel Filter',
          part_no: 'FF-010',
          hsn: '84212300',
          description: null,
          unit: 'nos',
          default_price: 600,
          stock_quantity: 10,
          is_active: true,
        },
        {
          id: id11,
          name: 'Oil Filter',
          part_no: 'OF-011',
          hsn: '84212300',
          description: null,
          unit: 'nos',
          default_price: 450,
          stock_quantity: 11,
          is_active: true,
        },
        {
          id: id19,
          name: 'Coolant 5L',
          part_no: 'CL-019',
          hsn: '38200000',
          description: null,
          unit: 'ltr',
          default_price: 900,
          stock_quantity: 19,
          is_active: true,
        },
        {
          id: id20,
          name: 'Fan Belt',
          part_no: 'FB-020',
          hsn: '40103100',
          description: null,
          unit: 'nos',
          default_price: 350,
          stock_quantity: 20,
          is_active: true,
        },
        {
          id: id21,
          name: 'Engine Oil 15W40',
          part_no: 'EO-021',
          hsn: '27101980',
          description: null,
          unit: 'ltr',
          default_price: 320,
          stock_quantity: 21,
          is_active: true,
        },
      ],
    })

    await signInAs(page, 'admin')

    // 1. Admin Dashboard shows LOW STOCK ALERTS (2) for stock 0 and stock 10 (not 11+)
    const alertSection = page.getByTestId('admin-low-stock-alerts-section')
    await expect(alertSection).toBeVisible()
    await expect(alertSection).toContainText('LOW STOCK ALERTS (2)')
    await expect(alertSection).toContainText('Battery Pack')
    await expect(alertSection).toContainText('BT-000')
    await expect(alertSection).toContainText('Fuel Filter')
    await expect(alertSection).toContainText('FF-010')
    await expect(alertSection).toContainText('Low Stock — Replenishment Required')
    await expect(alertSection).not.toContainText('Oil Filter')
    await expect(alertSection).not.toContainText('Fan Belt')

    // Clicking View Inventory navigates to Materials & Spare Parts
    await alertSection.getByRole('link', { name: /View Inventory/i }).click()
    await expect(page).toHaveURL(/\/admin\/materials$/)
    await expect(page.getByTestId(`material-stock-${id0}`)).toBeVisible()

    // 2. Verify Indicator column is placed right after Status
    const headers = await page.locator('thead th').allInnerTexts()
    const statusIdx = headers.findIndex((h) => /^status$/i.test(h.trim()))
    const indicatorIdx = headers.findIndex((h) => /^indicator$/i.test(h.trim()))
    expect(statusIdx).toBeGreaterThan(-1)
    expect(indicatorIdx).toBe(statusIdx + 1)

    // 3. Verify all boundary stock indicators: 0 Red, 10 Red, 11 Orange, 19 Orange, 20 Green, 21 Green
    await expect(page.getByTestId(`material-indicator-${id0}`)).toHaveAttribute('data-stock-level', 'low')
    await expect(page.getByTestId(`material-indicator-${id0}`)).toContainText('Red')

    await expect(page.getByTestId(`material-indicator-${id10}`)).toHaveAttribute('data-stock-level', 'low')
    await expect(page.getByTestId(`material-indicator-${id10}`)).toContainText('Red')

    await expect(page.getByTestId(`material-indicator-${id11}`)).toHaveAttribute('data-stock-level', 'replenish')
    await expect(page.getByTestId(`material-indicator-${id11}`)).toContainText('Orange')

    await expect(page.getByTestId(`material-indicator-${id19}`)).toHaveAttribute('data-stock-level', 'replenish')
    await expect(page.getByTestId(`material-indicator-${id19}`)).toContainText('Orange')

    await expect(page.getByTestId(`material-indicator-${id20}`)).toHaveAttribute('data-stock-level', 'available')
    await expect(page.getByTestId(`material-indicator-${id20}`)).toContainText('Green')

    await expect(page.getByTestId(`material-indicator-${id21}`)).toHaveAttribute('data-stock-level', 'available')
    await expect(page.getByTestId(`material-indicator-${id21}`)).toContainText('Green')

    // 4. Replenish both low-stock items above 10 (Battery Pack -> 15 Orange, Fuel Filter -> 20 Green)
    await page.locator('tr', { hasText: 'Battery Pack' }).getByRole('button', { name: 'Edit' }).click()
    await page.getByLabel(/Available Quantity/i).fill('15')
    await page.getByRole('button', { name: 'Update Material' }).click()
    await expect(page.getByTestId(`material-indicator-${id0}`)).toHaveAttribute('data-stock-level', 'replenish')
    await expect(page.getByTestId(`material-indicator-${id0}`)).toContainText('Orange')

    await page.locator('tr', { hasText: 'Fuel Filter' }).getByRole('button', { name: 'Edit' }).click()
    await page.getByLabel(/Available Quantity/i).fill('20')
    await page.getByRole('button', { name: 'Update Material' }).click()
    await expect(page.getByTestId(`material-indicator-${id10}`)).toHaveAttribute('data-stock-level', 'available')
    await expect(page.getByTestId(`material-indicator-${id10}`)).toContainText('Green')

    // 5. Return to Admin Dashboard -> LOW STOCK ALERTS section is completely hidden
    await page.goto('/admin')
    await expect(page.getByTestId('admin-low-stock-alerts-section')).toHaveCount(0)
  })
})
