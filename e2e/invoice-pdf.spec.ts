import { expect, test } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { installSupabaseMock, signInAs } from './helpers/supabaseMock'

const ARTIFACT_DIR = process.env.INVOICE_PDF_ARTIFACT_DIR || ''

const INV_CUSTOMER_ID = '10000000-0000-4000-8000-000000000901'
const INV_GENERATOR_ID = '20000000-0000-4000-8000-000000000901'
const SAMPLE_INVOICE_ID = '60000000-0000-4000-8000-000000000901'
const MULTI_INVOICE_ID = '60000000-0000-4000-8000-000000000902'

test.describe('YK Infra Systems Official Invoice PDF Template', () => {
  test('reproduces the official invoice layout with dynamic data, local SVG logo, totals, words, bank details, and generates valid A4 PDF', async ({
    page,
  }) => {
    const consoleErrors: string[] = []
    const pageErrors: string[] = []
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text())
    })
    page.on('pageerror', (err) => pageErrors.push(err.message))

    await page.setViewportSize({ width: 1024, height: 1400 })
    const mock = await installSupabaseMock(page, {
      customers: [
        {
          id: INV_CUSTOMER_ID,
          customer_code: 'CUST-901',
          name: 'M/S. AUTUMN WEST APRTMENT',
          contact_person: null,
          phone: null,
          email: null,
          address: 'HYDERABAD',
          state: 'Telangana',
          pincode: null,
          gst_no: null,
          site_location: 'FILM NAGAR',
        },
      ],
      generators: [
        {
          id: INV_GENERATOR_ID,
          customer_id: INV_CUSTOMER_ID,
          manufacturer: 'Eicher',
          model: '',
          kva: 35,
          serial_number: null,
          installation_date: '2024-01-01',
        },
      ],
      repair_invoices: [
        {
          id: SAMPLE_INVOICE_ID,
          invoice_no: 'pro/3016',
          status: 'approved',
          visit_id: null,
          contract_id: null,
          customer_id: INV_CUSTOMER_ID,
          generator_id: INV_GENERATOR_ID,
          repair_description: 'OIL SERVICE',
          photo_paths: [],
          technician_remarks: null,
          labour_charges: 0,
          additional_charges: 0,
          tax_rate: 0,
          gst_type: 'intra_state',
          materials_total: 7330,
          subtotal: 7330,
          cgst: 0,
          sgst: 0,
          igst: 0,
          total: 7330,
          created_by: null,
          approved_by: null,
          approved_at: '2026-12-13T05:00:00.000Z',
          rejection_reason: null,
          created_at: '2026-12-13T05:00:00.000Z',
        },
      ],
      invoice_items: [
        {
          id: '61000000-0000-4000-8000-000000000901',
          invoice_id: SAMPLE_INVOICE_ID,
          material_id: null,
          name: 'AMARON HI-LIFE LUBS',
          description: 'Part No: 27101980 | HSN: 27101980',
          quantity: 12,
          unit: 'ltr',
          unit_price: 460,
          line_total: 5520,
        },
        {
          id: '61000000-0000-4000-8000-000000000902',
          invoice_id: SAMPLE_INVOICE_ID,
          material_id: null,
          name: 'ENGINE OIL FILTER',
          description: 'Part No: 006002508F1-PB | HSN: 84212300',
          quantity: 1,
          unit: 'pcs',
          unit_price: 550,
          line_total: 550,
        },
        {
          id: '61000000-0000-4000-8000-000000000903',
          invoice_id: SAMPLE_INVOICE_ID,
          material_id: null,
          name: 'SERVICE KIT FOR ELEMENTS OF FUEL FILTER',
          description: 'Part No: 006001918A91-PB | HSN: 84212900',
          quantity: 1,
          unit: 'kit',
          unit_price: 350,
          line_total: 350,
        },
        {
          id: '61000000-0000-4000-8000-000000000904',
          invoice_id: SAMPLE_INVOICE_ID,
          material_id: null,
          name: 'Distilled water',
          description: null,
          quantity: 2,
          unit: 'ltr',
          unit_price: 30,
          line_total: 60,
        },
        {
          id: '61000000-0000-4000-8000-000000000905',
          invoice_id: SAMPLE_INVOICE_ID,
          material_id: null,
          name: 'AIRFILTER',
          description: 'Part No: 93273830 | HSN: 84219900',
          quantity: 1,
          unit: 'pcs',
          unit_price: 850,
          line_total: 850,
        },
      ],
      payments: [],
    })
    mock.tables.company_settings = []

    await signInAs(page, 'admin')
    await page.goto(`/admin/repair-invoices/${SAMPLE_INVOICE_ID}/pdf`)

    const sheet = page.getByTestId('yk-invoice-pdf-sheet')
    await expect(sheet).toBeVisible()

    // Logo check
    const logo = sheet.locator('img[src="/yk-infra-logo.jpg"]')
    await expect(logo).toBeVisible()
    const logoReady = await logo.evaluate(
      (img) => (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth > 0
    )
    expect(logoReady).toBe(true)

    // Verify all reference fields
    await expect(sheet).toContainText('Y K INFRA SYSTEMS')
    await expect(sheet).toContainText('GSTIN: 36DFKPP7441J2ZW')
    await expect(sheet).toContainText('OIL SERVICE')
    await expect(sheet).toContainText('35KVA')
    await expect(sheet).toContainText('Eicher')
    await expect(sheet).toContainText('FILM NAGAR')
    await expect(sheet).toContainText('pro/3016')
    await expect(sheet).toContainText('13-Dec-26')
    await expect(sheet).not.toContainText('Tax is payable on reverse charge')
    await expect(sheet).toContainText('M/S. AUTUMN WEST APRTMENT')
    await expect(sheet).toContainText('AMARON HI-LIFE LUBS')
    await expect(sheet).toContainText('27101980')
    await expect(sheet).toContainText('006002508F1-PB')
    await expect(sheet).toContainText('84212300')
    await expect(sheet).toContainText('5520.00')
    await expect(sheet).toContainText('7330.00')
    await expect(sheet).toContainText('7,330.00')
    await expect(sheet).toContainText('Rupees Seven Thousand Three Hundred Thirty only.')
    await expect(sheet).toContainText('50200069821612')
    await expect(sheet).toContainText('HDFC BANK')
    await expect(sheet).toContainText('Nacharam')
    await expect(sheet).toContainText('HDFC0007513')
    await expect(sheet).toContainText('For : Y K INFRA SYSTEMS')
    await expect(sheet).toContainText('Authorised Signatory')

    // No horizontal overflow
    const overflow = await sheet.evaluate((el) => el.scrollWidth - el.clientWidth)
    expect(overflow).toBeLessThanOrEqual(2)

    // Verify Print button triggers window.print()
    await page.evaluate(() => {
      ;(window as unknown as { __printCalled?: boolean }).__printCalled = false
      window.print = () => {
        ;(window as unknown as { __printCalled?: boolean }).__printCalled = true
      }
    })
    await page.getByRole('button', { name: /Print \/ Save as PDF/i }).click()
    expect(
      await page.evaluate(() => (window as unknown as { __printCalled?: boolean }).__printCalled)
    ).toBe(true)

    if (ARTIFACT_DIR) {
      fs.mkdirSync(ARTIFACT_DIR, { recursive: true })
      await sheet.screenshot({
        path: path.join(ARTIFACT_DIR, 'sample-invoice-single-page.png'),
      })
      const pdfBytes = await page.pdf({
        format: 'A4',
        printBackground: true,
        preferCSSPageSize: true,
      })
      fs.writeFileSync(path.join(ARTIFACT_DIR, 'sample-invoice-single-page.pdf'), pdfBytes)
      const pdfText = pdfBytes.toString('latin1')
      expect(pdfText.startsWith('%PDF-')).toBe(true)
      expect(pdfText.trimEnd().endsWith('%%EOF')).toBe(true)
    }

    // Also verify ALL invoice entry points open the exact same locked template:
    // 1. Repair Invoices list -> PDF link
    await page.goto('/admin/repair-invoices')
    const row = page.locator('tr', { hasText: 'pro/3016' })
    await expect(row).toBeVisible()
    await row.getByRole('link', { name: 'PDF', exact: true }).click()
    await expect(page).toHaveURL(`/admin/repair-invoices/${SAMPLE_INVOICE_ID}/pdf`)
    await expect(sheet).toBeVisible()

    // 2. Repair Invoice Detail -> Preview / Print PDF button
    await page.goto(`/admin/repair-invoices/${SAMPLE_INVOICE_ID}`)
    await page.getByRole('link', { name: /Preview \/ Print PDF|Print|PDF/i }).first().click()
    await expect(page).toHaveURL(`/admin/repair-invoices/${SAMPLE_INVOICE_ID}/pdf`)
    await expect(sheet).toBeVisible()
    await expect(sheet).toContainText('pro/3016')

    // 3. Customer Profile -> Repair Invoices -> PDF link
    await page.goto(`/admin/customers/${INV_CUSTOMER_ID}`)
    const custInvRow = page.locator('tr', { hasText: 'pro/3016' })
    await expect(custInvRow).toBeVisible()
    await custInvRow.getByRole('link', { name: 'PDF', exact: true }).click()
    await expect(page).toHaveURL(`/admin/repair-invoices/${SAMPLE_INVOICE_ID}/pdf`)
    await expect(sheet).toBeVisible()
    await expect(sheet).toContainText('pro/3016')

    expect(consoleErrors).toEqual([])
    expect(pageErrors).toEqual([])
  })

  test('handles GST breakdown, labour/additional charges, and multi-page invoice overflow cleanly', async ({
    page,
  }) => {
    const consoleErrors: string[] = []
    const pageErrors: string[] = []
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text())
    })
    page.on('pageerror', (err) => pageErrors.push(err.message))

    await page.setViewportSize({ width: 1024, height: 1400 })
    const manyItems = Array.from({ length: 18 }, (_, idx) => ({
      id: `61000000-0000-4000-8000-0000000010${String(idx + 1).padStart(2, '0')}`,
      invoice_id: MULTI_INVOICE_ID,
      material_id: null,
      name: `SPARE PART #${idx + 1} - DG SET PREVENTIVE REPLACEMENT COMPONENT`,
      description: `Part No: YK-PN-${100 + idx} | HSN: 84212300`,
      quantity: 2,
      unit: 'pcs',
      unit_price: 500,
      line_total: 1000,
    }))

    const mock = await installSupabaseMock(page, {
      customers: [
        {
          id: INV_CUSTOMER_ID,
          customer_code: 'CUST-901',
          name: 'M/S. AUTUMN WEST APRTMENT',
          contact_person: 'Mr. Ramesh Kumar',
          phone: '+91 98480 55443',
          email: null,
          address: 'Plot 18, Film Nagar Main Road, Hyderabad',
          state: 'Telangana',
          pincode: '500096',
          gst_no: '36AABCA1234B1Z2',
          site_location: 'FILM NAGAR',
        },
      ],
      generators: [
        {
          id: INV_GENERATOR_ID,
          customer_id: INV_CUSTOMER_ID,
          manufacturer: 'Cummins',
          model: 'C125D5P',
          kva: 125,
          serial_number: 'ENG-CUM-88421',
          installation_date: '2024-01-01',
        },
      ],
      repair_invoices: [
        {
          id: MULTI_INVOICE_ID,
          invoice_no: 'YK/INV-2026-042',
          status: 'approved',
          visit_id: null,
          contract_id: null,
          customer_id: INV_CUSTOMER_ID,
          generator_id: INV_GENERATOR_ID,
          repair_description: 'MAJOR OVERHAUL & OIL SERVICE',
          photo_paths: [],
          technician_remarks: 'Completed full load test after parts replacement.',
          labour_charges: 2500,
          additional_charges: 500,
          tax_rate: 18,
          gst_type: 'intra_state',
          materials_total: 18000,
          subtotal: 21000,
          cgst: 1890,
          sgst: 1890,
          igst: 0,
          total: 24780,
          created_by: null,
          approved_by: null,
          approved_at: '2026-12-14T06:00:00.000Z',
          rejection_reason: null,
          created_at: '2026-12-14T06:00:00.000Z',
        },
      ],
      invoice_items: manyItems,
      payments: [],
    })
    mock.tables.company_settings = []

    await signInAs(page, 'admin')
    await page.goto(`/admin/repair-invoices/${MULTI_INVOICE_ID}/pdf`)

    const sheet = page.getByTestId('yk-invoice-pdf-sheet')
    await expect(sheet).toBeVisible()
    await expect(sheet).toContainText('YK/INV-2026-042')
    await expect(sheet).toContainText('CGST (9%)')
    await expect(sheet).toContainText('SGST (9%)')
    await expect(sheet).toContainText('24,780.00')
    await expect(sheet).not.toContainText('LABOUR / SERVICE CHARGES')
    await expect(sheet).toContainText('ADDITIONAL CHARGES')

    const overflow = await sheet.evaluate((el) => el.scrollWidth - el.clientWidth)
    expect(overflow).toBeLessThanOrEqual(2)

    if (ARTIFACT_DIR) {
      fs.mkdirSync(ARTIFACT_DIR, { recursive: true })
      const pdfBytes = await page.pdf({
        format: 'A4',
        printBackground: true,
        preferCSSPageSize: true,
      })
      fs.writeFileSync(path.join(ARTIFACT_DIR, 'sample-invoice-multipage.pdf'), pdfBytes)
      const pdfText = pdfBytes.toString('latin1')
      expect(pdfText.startsWith('%PDF-')).toBe(true)
      expect(pdfText.trimEnd().endsWith('%%EOF')).toBe(true)
      const pageMatches = pdfText.match(/\/Type\s*\/Page\b/g) ?? []
      expect(pageMatches.length).toBeGreaterThanOrEqual(2)
    }

    expect(consoleErrors).toEqual([])
    expect(pageErrors).toEqual([])
  })

  test('assigns sequential FY invoice numbers (001/26-27, 002/26-27), maps Part No & HSN, removes Unit, and renders Terms table in PDF', async ({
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
          id: INV_CUSTOMER_ID,
          customer_code: '001/26-27',
          name: 'M/S. Autumn West Apartment',
          contact_person: 'Mr. Ramesh',
          phone: '9848011122',
          email: null,
          address: 'Film Nagar, Hyderabad',
          state: 'Telangana',
          pincode: '500096',
          gst_no: null,
          site_location: 'Film Nagar, Hyderabad',
        },
      ],
      generators: [
        {
          id: INV_GENERATOR_ID,
          customer_id: INV_CUSTOMER_ID,
          manufacturer: 'KOEL',
          model: 'RB33',
          kva: 30,
          serial_number: '47.9015/1000046',
          installation_date: '2024-01-01',
        },
      ],
    })
    // Clear pre-seeded repair_invoices so sequential series starts cleanly at 001/26-27
    mock.tables.repair_invoices = []
    mock.tables.invoice_items = []
    mock.tables.company_settings = []

    await signInAs(page, 'admin')

    // 1. Create FIRST invoice -> should get 001/26-27 (not DRAFT-...)
    await page.goto('/admin/repair-invoices/new')
    await expect(page.getByTestId('next-invoice-no-preview')).toContainText('001/26-27')
    await expect(page.locator('#invoice_no')).toHaveValue('001/26-27')
    // Unit input and standalone Labour Charges input must NOT exist in the invoice form
    await expect(page.locator('input[placeholder="nos"]')).toHaveCount(0)
    await expect(page.locator('#labour_charges')).toHaveCount(0)

    await page.locator('#customer_id').selectOption(INV_CUSTOMER_ID)
    await page.locator('#generator_id').selectOption(INV_GENERATOR_ID)
    await page.locator('#repair_description').fill('OIL SERVICE')
    await page.getByLabel('Item 1 Name').fill('Air Filter')
    await page.getByLabel('Item 1 Part No.').fill('00611571H1')
    await page.getByLabel('Item 1 HSN').fill('84219900')
    await page.getByLabel('Item 1 Qty').fill('2')
    await page.getByLabel('Item 1 Unit Price').fill('850')
    await page.getByRole('button', { name: /Create Repair Invoice/i }).click()

    // Detail page shows exact same invoice number 001/26-27 and Part No / HSN columns
    await expect(page).toHaveURL(/\/admin\/repair-invoices\/[0-9a-f-]+$/)
    await expect(page.getByRole('heading', { name: '001/26-27' })).toBeVisible()
    await expect(page.locator('table')).toContainText('00611571H1')
    await expect(page.locator('table')).toContainText('84219900')

    // Open Edit page -> Part No. and HSN are retained cleanly
    await page.getByRole('link', { name: 'Edit', exact: true }).click()
    await expect(page.getByLabel('Item 1 Name')).toHaveValue('Air Filter')
    await expect(page.getByLabel('Item 1 Part No.')).toHaveValue('00611571H1')
    await expect(page.getByLabel('Item 1 HSN')).toHaveValue('84219900')
    await page.getByRole('link', { name: /Back to Invoice Details/i }).click()

    // Open PDF Preview -> verify 001/26-27, Part No column, HSN column, NO Part No under Description, and Terms table
    await page.getByRole('link', { name: /Preview \/ Print PDF/i }).click()
    const sheet = page.getByTestId('yk-invoice-pdf-sheet')
    await expect(sheet).toBeVisible()
    await expect(sheet).toContainText('001/26-27')
    await expect(sheet).not.toContainText('DRAFT-')

    // Verify row 1 cells: Description = Air Filter only, Part No. = 00611571H1, HSN = 84219900
    const itemRow = sheet
      .locator('table.yk-quotation-table')
      .first()
      .locator('tbody tr', { hasText: 'Air Filter' })
      .first()
    const cells = itemRow.locator('td')
    await expect(cells.nth(1)).toHaveText('Air Filter')
    await expect(cells.nth(2)).toHaveText('00611571H1')
    await expect(cells.nth(3)).toHaveText('84219900')

    // Verify Terms & Conditions table is present with the 4 official Repair Invoice default conditions
    const termsTable = sheet.getByTestId('yk-invoice-terms-table')
    await expect(termsTable).toBeVisible()
    await expect(termsTable).toContainText('Pls find the terms & Conditions:')
    await expect(termsTable).toContainText(
      'Payment Terms: 100% payment shall be made in advance before the delivery of materials.'
    )
    await expect(termsTable).toContainText(
      'Return & Refund Policy: Once the material is accepted, it shall not be returned or refunded under any circumstances.'
    )
    await expect(termsTable).toContainText(
      'Invoiced Material: Once the material has been invoiced, it shall not be accepted for return or taken back under any circumstances.'
    )
    await expect(termsTable).toContainText(
      'Jurisdiction: All disputes, if any, shall be subject to the exclusive jurisdiction of the courts in Rangareddy District, Telangana.'
    )
    await expect(termsTable).not.toContainText('Quotation Validity:')

    if (ARTIFACT_DIR) {
      fs.mkdirSync(ARTIFACT_DIR, { recursive: true })
      await sheet.screenshot({
        path: path.join(ARTIFACT_DIR, 'sample-invoice-v2-with-terms.png'),
      })
      const pdfBytes = await page.pdf({
        format: 'A4',
        printBackground: true,
        preferCSSPageSize: true,
      })
      fs.writeFileSync(path.join(ARTIFACT_DIR, 'sample-invoice-v2-with-terms.pdf'), pdfBytes)
      const pdfText = pdfBytes.toString('latin1')
      expect(pdfText.startsWith('%PDF-')).toBe(true)
      expect(pdfText.trimEnd().endsWith('%%EOF')).toBe(true)
    }

    // 2. Create SECOND invoice -> should get 002/26-27
    await page.goto('/admin/repair-invoices/new')
    await expect(page.getByTestId('next-invoice-no-preview')).toContainText('002/26-27')
    await page.locator('#customer_id').selectOption(INV_CUSTOMER_ID)
    await page.getByLabel('Item 1 Name').fill('Oil Filter')
    await page.getByLabel('Item 1 Part No.').fill('OF-902')
    await page.getByLabel('Item 1 Qty').fill('1')
    await page.getByLabel('Item 1 Unit Price').fill('550')
    await page.getByRole('button', { name: /Create Repair Invoice/i }).click()

    await expect(page).toHaveURL(/\/admin\/repair-invoices\/[0-9a-f-]+$/)
    await expect(page.getByRole('heading', { name: '002/26-27' })).toBeVisible()

    // Dashboard list shows both 001/26-27 and 002/26-27
    await page.goto('/admin/repair-invoices')
    await expect(page.locator('table')).toContainText('001/26-27')
    await expect(page.locator('table')).toContainText('002/26-27')

    expect(consoleErrors).toEqual([])
    expect(pageErrors).toEqual([])
  })

  test('computes pre-GST Amount (287 / 1.18 = 243.22), renders customer address vertical divider, supports per-invoice editable Terms, and places Add Item at bottom', async ({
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
          id: INV_CUSTOMER_ID,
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
          id: INV_GENERATOR_ID,
          customer_id: INV_CUSTOMER_ID,
          manufacturer: 'KOEL',
          model: 'RB33',
          kva: 30,
          serial_number: '47.9015/1000046',
          installation_date: '2024-01-01',
        },
      ],
    })
    mock.tables.repair_invoices = []
    mock.tables.invoice_items = []
    mock.tables.company_settings = []

    await signInAs(page, 'admin')
    await page.goto('/admin/repair-invoices/new')

    await page.locator('#customer_id').selectOption(INV_CUSTOMER_ID)
    await page.locator('#generator_id').selectOption(INV_GENERATOR_ID)
    await page.locator('#repair_description').fill('FILTER REPLACEMENT')

    // Item 1: exact prompt example (Qty 2, Unit Price 100 -> Amount 84.75, Total Value 169.50, Tax 30.51)
    await page.getByLabel('Item 1 Name').fill('Diesel Filter')
    await page.getByLabel('Item 1 Part No.').fill('DF-100-A')
    await page.getByLabel('Item 1 HSN').fill('84212300')
    await page.getByLabel('Item 1 Qty').fill('2')
    await page.getByLabel('Item 1 Unit Price').fill('100')
    await expect(page.getByText(/Amount \(Before GST\): ₹84\.75 · Total Value: ₹169\.50/)).toBeVisible()

    // Click bottom "+ Add Item" button to add Item 2 (Qty 1, Unit Price 200 -> Amount 169.49, Total Value 169.49)
    await page.getByTestId('add-item-bottom-btn').click()
    await page.getByLabel('Item 2 Name').fill('Air Filter')
    await page.getByLabel('Item 2 Part No.').fill('00611571H1')
    await page.getByLabel('Item 2 HSN').fill('84219900')
    await page.getByLabel('Item 2 Qty').fill('1')
    await page.getByLabel('Item 2 Unit Price').fill('200')
    await expect(page.getByText(/Amount \(Before GST\): ₹169\.49 · Total Value: ₹169\.49/)).toBeVisible()

    // Customize Terms & Conditions for this invoice only:
    // Verify the 4 default Repair Invoice conditions first, then edit condition 1, delete condition 4, and add a new custom condition
    await expect(page.getByLabel('Condition 1', { exact: true })).toHaveValue(
      'Payment Terms: 100% payment shall be made in advance before the delivery of materials.'
    )
    await expect(page.getByLabel('Condition 3', { exact: true })).toHaveValue(
      'Invoiced Material: Once the material has been invoiced, it shall not be accepted for return or taken back under any circumstances.'
    )
    await page
      .getByLabel('Condition 1', { exact: true })
      .fill('Warranty valid for 6 months on replaced spare parts.')
    await page.getByLabel('Delete Condition 4', { exact: true }).click()
    await page.getByTestId('add-condition-bottom-btn').click()
    await page
      .getByLabel('Condition 4', { exact: true })
      .fill('Payment: Net 7 days from invoice date.')

    await page.getByRole('button', { name: /Create Repair Invoice/i }).click()
    await expect(page).toHaveURL(/\/admin\/repair-invoices\/[0-9a-f-]+$/)

    // Reopen Edit mode, verify customized terms & prices round-trip without double-division, and re-save
    await page.getByRole('link', { name: 'Edit', exact: true }).click()
    await expect(page.getByLabel('Condition 1', { exact: true })).toHaveValue(
      'Warranty valid for 6 months on replaced spare parts.'
    )
    await expect(page.getByLabel('Condition 4', { exact: true })).toHaveValue(
      'Payment: Net 7 days from invoice date.'
    )
    await expect(page.getByText(/Amount \(Before GST\): ₹84\.75 · Total Value: ₹169\.50/)).toBeVisible()
    await page.getByRole('button', { name: /Save Invoice Changes/i }).click()
    await expect(page).toHaveURL(/\/admin\/repair-invoices\/[0-9a-f-]+$/)

    // Open PDF preview and verify all calculations & features
    await page.getByRole('link', { name: /Preview \/ Print PDF/i }).click()
    const sheet = page.getByTestId('yk-invoice-pdf-sheet')
    await expect(sheet).toBeVisible()

    // 1. Row 1: Qty 2.00 | Amount 84.75 | Total Value 169.50 (NOT 200.00!) | Tax Rate 18% | Tax Amount 30.51
    const itemsTable = sheet.locator('table.yk-quotation-table').first()
    const dieselCells = itemsTable.locator('tbody tr', { hasText: 'Diesel Filter' }).first().locator('td')
    await expect(dieselCells.nth(1)).toHaveText('Diesel Filter')
    await expect(dieselCells.nth(2)).toHaveText('DF-100-A')
    await expect(dieselCells.nth(3)).toHaveText('84212300')
    await expect(dieselCells.nth(4)).toHaveText('2.00')
    await expect(dieselCells.nth(5)).toHaveText('84.75')
    await expect(dieselCells.nth(6)).toHaveText('169.50')
    await expect(dieselCells.nth(7)).toHaveText('18%')
    await expect(dieselCells.nth(8)).toHaveText('30.51')

    // Row 2: Qty 1.00 | Amount 169.49 | Total Value 169.49 | Tax Rate 18% | Tax Amount 30.51
    const airCells = itemsTable.locator('tbody tr', { hasText: 'Air Filter' }).first().locator('td')
    await expect(airCells.nth(4)).toHaveText('1.00')
    await expect(airCells.nth(5)).toHaveText('169.49')
    await expect(airCells.nth(6)).toHaveText('169.49')
    await expect(airCells.nth(7)).toHaveText('18%')
    await expect(airCells.nth(8)).toHaveText('30.51')

    // Total Row & Summary: Qty 3.00 | Amount 254.24 | Total Value 338.99 | Tax 61.02 | Grand Total 400.01
    const totalCells = itemsTable.locator('tbody tr', { hasText: 'Total' }).last().locator('td')
    await expect(totalCells.nth(4)).toHaveText('3.00')
    await expect(totalCells.nth(5)).toHaveText('254.24')
    await expect(totalCells.nth(6)).toHaveText('338.99')
    await expect(totalCells.nth(8)).toHaveText('61.02')
    await expect(sheet).toContainText('338.99')
    await expect(sheet).toContainText('30.51')
    await expect(sheet).toContainText('61.02')
    await expect(sheet).toContainText('400.01')

    // 2. Customer Address vertical partition row has 2 distinct bordered cells
    const partitionRow = sheet.getByTestId('yk-invoice-customer-partition-row')
    await expect(partitionRow.locator('td')).toHaveCount(2)

    // 3. Customized per-invoice Terms & Conditions appear in PDF
    const termsTable = sheet.getByTestId('yk-invoice-terms-table')
    await expect(termsTable).toContainText('1) Warranty valid for 6 months on replaced spare parts.')
    await expect(termsTable).toContainText('4) Payment: Net 7 days from invoice date.')
    await expect(termsTable).not.toContainText('Jurisdiction:')

    if (ARTIFACT_DIR) {
      fs.mkdirSync(ARTIFACT_DIR, { recursive: true })
      await sheet.screenshot({
        path: path.join(ARTIFACT_DIR, 'sample-invoice-v3-all-fixes.png'),
      })
    }

    // 4. Verify a new second invoice still gets untouched 4 default Repair Invoice Terms & Conditions
    await page.goto('/admin/repair-invoices/new')
    await expect(page.getByLabel('Condition 1', { exact: true })).toHaveValue(
      'Payment Terms: 100% payment shall be made in advance before the delivery of materials.'
    )
    await expect(page.getByLabel('Condition 2', { exact: true })).toHaveValue(
      'Return & Refund Policy: Once the material is accepted, it shall not be returned or refunded under any circumstances.'
    )
    await expect(page.getByLabel('Condition 3', { exact: true })).toHaveValue(
      'Invoiced Material: Once the material has been invoiced, it shall not be accepted for return or taken back under any circumstances.'
    )
    await expect(page.getByLabel('Condition 4', { exact: true })).toHaveValue(
      'Jurisdiction: All disputes, if any, shall be subject to the exclusive jurisdiction of the courts in Rangareddy District, Telangana.'
    )

    expect(consoleErrors).toEqual([])
    expect(pageErrors).toEqual([])
  })

  test('supports editing Invoice Number on Create and Edit with duplicate validation', async ({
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
          id: INV_CUSTOMER_ID,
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
          id: INV_GENERATOR_ID,
          customer_id: INV_CUSTOMER_ID,
          manufacturer: 'KOEL',
          model: 'RB33',
          kva: 30,
          serial_number: '47.9015/1000046',
          installation_date: '2024-01-01',
        },
      ],
    })
    mock.tables.repair_invoices = [
      {
        id: SAMPLE_INVOICE_ID,
        invoice_no: '015/26-27',
        status: 'approved',
        visit_id: null,
        contract_id: null,
        customer_id: INV_CUSTOMER_ID,
        generator_id: INV_GENERATOR_ID,
        repair_description: 'EXISTING ISSUED INVOICE',
        photo_paths: [],
        technician_remarks: null,
        labour_charges: 0,
        additional_charges: 0,
        tax_rate: 18,
        gst_type: 'intra_state',
        materials_total: 1000,
        subtotal: 1000,
        cgst: 90,
        sgst: 90,
        igst: 0,
        total: 1180,
        created_by: null,
        approved_by: null,
        approved_at: '2026-12-13T05:00:00.000Z',
        rejection_reason: null,
        created_at: '2026-12-13T05:00:00.000Z',
      },
    ]
    mock.tables.invoice_items = []
    mock.tables.company_settings = []

    await signInAs(page, 'admin')
    await page.goto('/admin/repair-invoices/new')

    // Default auto-populated next sequential number is 016/26-27
    await expect(page.locator('#invoice_no')).toHaveValue('016/26-27')
    await page.locator('#customer_id').selectOption(INV_CUSTOMER_ID)
    await page.getByLabel('Item 1 Name').fill('Oil Filter')
    await page.getByLabel('Item 1 Qty').fill('1')
    await page.getByLabel('Item 1 Unit Price').fill('500')

    // 1. Attempt duplicate invoice number 015/26-27 -> blocked with clear error
    await page.locator('#invoice_no').fill('015/26-27')
    await page.getByRole('button', { name: /Create Repair Invoice/i }).click()
    await expect(page.getByRole('alert')).toContainText(/already exists/i)

    // 2. Enter manual custom number 025/26-27 -> saved cleanly without overwriting
    await page.locator('#invoice_no').fill('025/26-27')
    await page.getByRole('button', { name: /Create Repair Invoice/i }).click()
    await expect(page).toHaveURL(/\/admin\/repair-invoices\/[0-9a-f-]+$/)
    await expect(page.getByRole('heading', { name: '025/26-27' })).toBeVisible()

    // 3. Edit saved invoice number -> change to 026/26-27 and verify detail + PDF + dashboard
    await page.getByRole('link', { name: 'Edit', exact: true }).click()
    await expect(page.locator('#invoice_no')).toHaveValue('025/26-27')
    await page.locator('#invoice_no').fill('026/26-27')
    await page.getByRole('button', { name: /Save Invoice Changes/i }).click()
    await expect(page).toHaveURL(/\/admin\/repair-invoices\/[0-9a-f-]+$/)
    await expect(page.getByRole('heading', { name: '026/26-27' })).toBeVisible()

    await page.getByRole('link', { name: /Preview \/ Print PDF/i }).click()
    await expect(page.getByTestId('yk-invoice-pdf-sheet')).toContainText('026/26-27')

    await page.goto('/admin/repair-invoices')
    await expect(page.locator('table')).toContainText('026/26-27')
    await expect(page.locator('table')).toContainText('015/26-27')

    expect(consoleErrors).toEqual([])
    expect(pageErrors).toEqual([])
  })
})
