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
    const logo = sheet.locator('img[src="/yk-infra-logo.svg"]')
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
    await expect(sheet).toContainText('Tax is payable on reverse charge')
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
    await expect(sheet).toContainText('LABOUR / SERVICE CHARGES')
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
})
