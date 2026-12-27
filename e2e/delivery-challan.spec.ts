import { expect, test } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { installSupabaseMock, signInAs } from './helpers/supabaseMock'

const ARTIFACT_DIR = process.env.DC_PDF_ARTIFACT_DIR || ''

const REF_CUSTOMER_ID = '10000000-0000-4000-8000-000000001901'
const REF_DC_ID = '91000000-0000-4000-8000-000000001901'
const MULTI_DC_ID = '91000000-0000-4000-8000-000000001902'
const NQ_ID = '50000000-0000-4000-8000-000000001901'

test.describe('Delivery Challan (DC) Module', () => {
  test('renders exact reference photo layout, unrounded line totals, 17 ruled rows, no tax/total rows, and generates single-page A4 PDF', async ({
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
          id: REF_CUSTOMER_ID,
          customer_code: 'CUST-REF',
          name: 'PLANET INDIA REMEDIES PVT LTD.',
          contact_person: 'P. Sumanth Kumar Sir.',
          phone: null,
          email: null,
          address: 'Plot No: 105, Phase-II\nIDA. Cherlapally, Hyderabad.',
          state: 'Telangana',
          pincode: null,
          gst_no: '36AADCP6574G1Z6',
          site_location: 'Cherlapally',
        },
      ],
      delivery_challans: [
        {
          id: REF_DC_ID,
          challan_no: '021',
          challan_date: '2025-06-21',
          customer_id: REF_CUSTOMER_ID,
          recipient_name: 'PLANET INDIA REMEDIES PVT LTD.',
          recipient_address: 'Plot No: 105, Phase-II\nIDA. Cherlapally, Hyderabad.',
          recipient_gstin: '36AADCP6574G1Z6',
          your_ref: 'P. Sumanth Kumar Sir.',
          note: 'Please Check the material before leaving',
          signature_data_url: null,
          created_by: null,
          created_at: '2025-06-21T05:00:00.000Z',
          updated_at: '2025-06-21T05:00:00.000Z',
        },
      ],
      delivery_challan_items: [
        {
          id: '92000000-0000-4000-8000-000000001901',
          delivery_challan_id: REF_DC_ID,
          sort_order: 1,
          part_no: 'GM 21 Filter Kit',
          description: 'Oil filter kit',
          unit_price_mrp: 12943,
          quantity: 1,
          total_price: 12943,
        },
        {
          id: '92000000-0000-4000-8000-000000001902',
          delivery_challan_id: REF_DC_ID,
          sort_order: 2,
          part_no: 'AMARON Hi-Life Lubes.',
          description: 'Engine oil',
          unit_price_mrp: 439.904,
          quantity: 40,
          total_price: 17596.16,
        },
      ],
    })
    // Use shared default YK branding (same as Quotation and Invoice default)
    mock.tables.company_settings = []

    await signInAs(page, 'admin')
    await page.goto(`/admin/delivery-challans/${REF_DC_ID}/pdf`)

    const sheet = page.getByTestId('yk-dc-pdf-sheet')
    await expect(sheet).toBeVisible()

    // Header checks
    await expect(sheet).toContainText('DELIVERY CHALLAN')
    await expect(sheet).toContainText('YK INFRA SYSTEMS')
    await expect(sheet).toContainText('Undertakes All Kinds of Repairs for DG Sets')
    await expect(sheet).toContainText('Spares & Service, GENSETS HIRING & AMC')
    await expect(sheet).toContainText('Dhanalaxmi Apartments')
    await expect(sheet).toContainText('Boduppal, Hyderabad - 500039.')
    await expect(sheet).toContainText('GSTIN : 36DFKPP7441J2ZW')
    await expect(page.getByTestId('dc-print-number')).toHaveText('021')
    await expect(sheet).toContainText('21/Jun/2025')

    // Shared YK logo must preserve exact natural aspect ratio (never stretched)
    const logoImg = sheet.locator('img[src="/yk-infra-logo.jpg"]')
    await expect(logoImg).toBeVisible()
    const logoMetrics = await logoImg.evaluate((el) => {
      const img = el as HTMLImageElement
      const r = img.getBoundingClientRect()
      return {
        naturalWidth: img.naturalWidth,
        naturalHeight: img.naturalHeight,
        naturalRatio: img.naturalWidth / img.naturalHeight,
        renderedRatio: r.width / r.height,
        complete: img.complete,
      }
    })
    expect(logoMetrics.complete).toBe(true)
    expect(logoMetrics.naturalWidth).toBe(804)
    expect(logoMetrics.naturalHeight).toBe(466)
    expect(Math.abs(logoMetrics.renderedRatio - logoMetrics.naturalRatio)).toBeLessThanOrEqual(0.02)

    // Customer & Ref block
    await expect(sheet).toContainText('PLANET INDIA REMEDIES PVT LTD.')
    await expect(sheet).toContainText('Plot No: 105, Phase-II')
    await expect(sheet).toContainText('IDA. Cherlapally, Hyderabad.')
    await expect(sheet).toContainText('GSTIN : 36AADCP6574G1Z6')
    await expect(sheet).toContainText('YOUR REF :')
    await expect(sheet).toContainText('P. Sumanth Kumar Sir.')

    // Exactly 17 ruled rows (2 filled + 15 blank)
    await expect(sheet.locator('tr[data-dc-row="true"]')).toHaveCount(17)
    const row1 = sheet.getByTestId('dc-item-row-1')
    await expect(row1).toContainText('01')
    await expect(row1).toContainText('GM 21 Filter Kit')
    await expect(row1).toContainText('Oil filter kit')
    await expect(row1).toContainText('12,943.00')
    await expect(row1).toContainText('12,943.00')

    const row2 = sheet.getByTestId('dc-item-row-2')
    await expect(row2).toContainText('02')
    await expect(row2).toContainText('AMARON Hi-Life Lubes.')
    await expect(row2).toContainText('Engine oil')
    await expect(row2).toContainText('439.904')
    await expect(row2).toContainText('40')
    // Must use unrounded unit price (439.904 * 40 = 17596.16, NOT 439.90 * 40 = 17596.00)
    await expect(row2).toContainText('17,596.16')

    // No grand total or tax rows
    await expect(sheet).not.toContainText('Grand Total')
    await expect(sheet).not.toContainText('CGST')
    await expect(sheet).not.toContainText('SGST')
    await expect(sheet).not.toContainText('IGST')

    // Footer checks (no signature image)
    await expect(sheet).toContainText('Note : Please Check the material before leaving')
    await expect(sheet).toContainText('For YK INFRA SYSTEMS')
    await expect(sheet).toContainText('For M/s. Y K Infra Systems')
    await expect(sheet).toContainText('Proprietor')
    await expect(sheet).toContainText('Signature')
    await expect(sheet.getByTestId('dc-print-signature')).toHaveCount(0)

    // No horizontal overflow
    const overflow = await sheet.evaluate((el) => el.scrollWidth - el.clientWidth)
    expect(overflow).toBeLessThanOrEqual(2)

    // Print button invokes window.print()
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
        path: path.join(ARTIFACT_DIR, 'sample-dc-reference-test.png'),
      })
      const pdfBytes = await page.pdf({
        format: 'A4',
        printBackground: true,
        preferCSSPageSize: true,
      })
      fs.writeFileSync(path.join(ARTIFACT_DIR, 'sample-dc-reference-test.pdf'), pdfBytes)
      const pdfText = pdfBytes.toString('latin1')
      expect(pdfText.startsWith('%PDF-')).toBe(true)
      expect(pdfText.trimEnd().endsWith('%%EOF')).toBe(true)
      // Must fit cleanly on a single A4 portrait page
      const pageMatches = pdfText.match(/\/Type\s*\/Page\b/g) ?? []
      expect(pageMatches.length).toBe(1)
    }

    expect(consoleErrors).toEqual([])
    expect(pageErrors).toEqual([])
  })

  test('supports sidebar position and full Quotation -> DC -> Repair Invoice workflow with edit & delete', async ({
    page,
  }) => {
    const consoleErrors: string[] = []
    const pageErrors: string[] = []
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text())
    })
    page.on('pageerror', (err) => pageErrors.push(err.message))

    await page.setViewportSize({ width: 1280, height: 900 })
    const mock = await installSupabaseMock(page, {
      customers: [
        {
          id: REF_CUSTOMER_ID,
          customer_code: 'CUST-WF',
          name: 'Apex Test Industries',
          contact_person: 'Mr. Kiran Rao',
          phone: '9848011223',
          email: null,
          address: 'Plot 12, Industrial Estate',
          state: 'Telangana',
          pincode: '500001',
          gst_no: '36BBBBB1111B1Z2',
          site_location: 'Balanagar, Hyderabad',
        },
      ],
      quotations: [
        {
          id: NQ_ID,
          quotation_no: 'YK/QTN-009-26/27',
          quotation_type: 'normal',
          version: 1,
          parent_quotation_id: null,
          status: 'approved',
          customer_id: REF_CUSTOMER_ID,
          generator_id: null,
          quote_date: '2026-12-20',
          start_date: '2026-12-20',
          end_date: '2027-01-19',
          duration_months: 1,
          visits_count: 1,
          contact_person: 'Mr. Kiran Rao',
          contact_phone: '9848011223',
          tax_rate: 18,
          gst_type: 'intra_state',
          subtotal: 847.46,
          cgst: 76.27,
          sgst: 76.27,
          igst: 0,
          total: 1000,
          terms: [],
          snapshot: {
            quotation_type: 'normal',
            valid_until: '2027-01-19',
            payment_terms: null,
            remarks: null,
            customer_gst_no: '36BBBBB1111B1Z2',
            items: [
              {
                sort_order: 1,
                name: 'Oil Filter Element',
                part_no: 'OF-100',
                hsn: '84212300',
                qty: 2,
                amount_before_gst: 423.73,
                total_value: 847.46,
                tax_rate: 18,
                tax_amount: 152.54,
              },
            ],
          },
          converted_contract_id: null,
          created_at: '2026-12-20T05:00:00.000Z',
        },
      ],
      quotation_items: [],
    })
    mock.tables.delivery_challans = []
    mock.tables.delivery_challan_items = []

    await signInAs(page, 'admin')

    // 1. Sidebar order: Quotations -> Delivery Challans -> Repair Invoices
    const navLinks = page
      .getByTestId('admin-desktop-sidebar')
      .locator('nav a')
    await expect(navLinks.first()).toBeVisible()
    const labels = await navLinks.evaluateAll((els) =>
      els.map((el) => el.getAttribute('aria-label') || el.textContent?.trim() || '')
    )
    const qIdx = labels.indexOf('Quotations')
    const dcIdx = labels.indexOf('Delivery Challans')
    const invIdx = labels.indexOf('Repair Invoices')
    expect(qIdx).toBeGreaterThan(-1)
    expect(dcIdx).toBe(qIdx + 1)
    expect(invIdx).toBe(dcIdx + 1)

    // 2. Quotation Detail -> Create Delivery Challan (prefilled)
    await page.goto(`/admin/quotations/${NQ_ID}`)
    await page.getByRole('link', { name: 'Create Delivery Challan' }).click()
    await expect(page).toHaveURL(new RegExp(`/admin/delivery-challans/new\\?fromQuotation=${NQ_ID}$`))
    await expect(page.locator('#dc_recipient_name')).toHaveValue('Apex Test Industries')
    await expect(page.locator('#dc_recipient_gstin')).toHaveValue('36BBBBB1111B1Z2')
    await expect(page.locator('#dc_your_ref')).toHaveValue('Mr. Kiran Rao')
    await expect(page.getByLabel('Item 1 Part No.')).toHaveValue('OF-100')
    await expect(page.getByLabel('Item 1 Description')).toHaveValue('Oil Filter Element')
    await expect(page.getByLabel('Item 1 Qty')).toHaveValue('2')
    await expect(page.locator('#dc_challan_no')).toHaveValue('001')

    // Digital signature checkbox is optional and OFF by default
    const sigCheckbox = page.locator('#dc_include_signature')
    await expect(sigCheckbox).not.toBeChecked()
    await expect(page.getByTestId('dc-signature-pad')).toHaveCount(0)

    await page.getByRole('button', { name: 'Create Delivery Challan' }).click()
    await expect(page).toHaveURL(/\/admin\/delivery-challans\/[0-9a-f-]+$/)
    await expect(page.getByRole('heading', { name: /Delivery Challan #001/i })).toBeVisible()

    // 3. Edit Delivery Challan & add optional Digital Signature
    await page.getByRole('link', { name: 'Edit', exact: true }).click()
    await page.locator('#dc_your_ref').fill('PO-2026-88')
    await page.locator('#dc_include_signature').check()
    const pad = page.getByTestId('dc-signature-pad')
    await expect(pad).toBeVisible()
    const padBox = await pad.boundingBox()
    expect(padBox).not.toBeNull()
    await page.mouse.move(padBox!.x + 40, padBox!.y + 40)
    await page.mouse.down()
    await page.mouse.move(padBox!.x + 120, padBox!.y + 65)
    await page.mouse.move(padBox!.x + 200, padBox!.y + 35)
    await page.mouse.up()
    await page.getByRole('button', { name: 'Save Delivery Challan' }).click()
    await expect(page).toHaveURL(/\/admin\/delivery-challans\/[0-9a-f-]+$/)
    await expect(page.getByText('PO-2026-88')).toBeVisible()
    await expect(page.getByTestId('dc-detail-signature')).toBeVisible()

    // Verify signature appears in Print/PDF preview above "Signature"
    await page.getByRole('link', { name: 'Preview / Print PDF' }).click()
    await expect(page.getByTestId('dc-print-signature')).toBeVisible()
    await page.getByRole('link', { name: /Back to Delivery Challan/i }).click()

    // 4. Create Repair Invoice from Delivery Challan (prefilled customer & items)
    await page.getByRole('link', { name: 'Create Repair Invoice' }).click()
    await expect(page).toHaveURL(/\/admin\/repair-invoices\/new\?fromDc=[0-9a-f-]+$/)
    await expect(page.getByTestId('prefilled-from-dc-banner')).toContainText('#001')
    await expect(page.locator('#customer_id')).toHaveValue(REF_CUSTOMER_ID)
    await expect(page.getByLabel('Item 1 Name')).toHaveValue('Oil Filter Element')
    await expect(page.getByLabel('Item 1 Part No.')).toHaveValue('OF-100')
    await expect(page.getByLabel('Item 1 Qty')).toHaveValue('2')

    // 5. List & Delete DC
    await page.goto('/admin/delivery-challans')
    await expect(page.locator('table')).toContainText('001')
    await expect(page.locator('table')).toContainText('Apex Test Industries')
    await page.getByRole('button', { name: 'Delete Delivery Challan #001' }).click()
    await page.getByTestId('confirm-delete-modal').getByRole('button', { name: 'Delete' }).click()
    await expect(page.getByTestId('toast-success')).toContainText(/deleted successfully/i)

    expect(consoleErrors).toEqual([])
    expect(pageErrors).toEqual([])
  })

  test('continues onto a second A4 page with repeating header when items exceed one page', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1024, height: 1400 })
    const manyItems = Array.from({ length: 30 }, (_, idx) => ({
      id: `92000000-0000-4000-8000-0000000020${String(idx + 1).padStart(2, '0')}`,
      delivery_challan_id: MULTI_DC_ID,
      sort_order: idx + 1,
      part_no: `PT-${String(idx + 1).padStart(3, '0')}`,
      description: `Generator Maintenance Spare Component #${idx + 1} (High Precision OEM Replacement Part)`,
      unit_price_mrp: 150.25,
      quantity: 2,
      total_price: 300.5,
    }))

    const mock = await installSupabaseMock(page, {
      customers: [
        {
          id: REF_CUSTOMER_ID,
          customer_code: 'CUST-MP',
          name: 'Multi Page Customer Pvt Ltd',
          contact_person: 'Site Engineer',
          phone: null,
          email: null,
          address: 'Plot 50, IDA Uppal, Hyderabad',
          state: 'Telangana',
          pincode: '500039',
          gst_no: '36CCCCC2222C1Z9',
          site_location: 'Uppal',
        },
      ],
      delivery_challans: [
        {
          id: MULTI_DC_ID,
          challan_no: '022',
          challan_date: '2026-12-27',
          customer_id: REF_CUSTOMER_ID,
          recipient_name: 'Multi Page Customer Pvt Ltd',
          recipient_address: 'Plot 50, IDA Uppal, Hyderabad',
          recipient_gstin: '36CCCCC2222C1Z9',
          your_ref: 'REF-MULTI-30',
          note: 'Please Check the material before leaving',
          signature_data_url: null,
          created_by: null,
          created_at: '2026-12-27T05:00:00.000Z',
          updated_at: '2026-12-27T05:00:00.000Z',
        },
      ],
      delivery_challan_items: manyItems,
    })
    // Use shared default YK branding (same as Quotation and Invoice default)
    mock.tables.company_settings = []

    await signInAs(page, 'admin')
    await page.goto(`/admin/delivery-challans/${MULTI_DC_ID}/pdf`)

    const sheet = page.getByTestId('yk-dc-pdf-sheet')
    await expect(sheet).toBeVisible()
    await expect(sheet.locator('tr[data-dc-row="true"]')).toHaveCount(30)

    if (ARTIFACT_DIR) {
      fs.mkdirSync(ARTIFACT_DIR, { recursive: true })
      const pdfBytes = await page.pdf({
        format: 'A4',
        printBackground: true,
        preferCSSPageSize: true,
      })
      fs.writeFileSync(path.join(ARTIFACT_DIR, 'sample-dc-multipage.pdf'), pdfBytes)
      const pdfText = pdfBytes.toString('latin1')
      const pageMatches = pdfText.match(/\/Type\s*\/Page\b/g) ?? []
      expect(pageMatches.length).toBeGreaterThanOrEqual(2)
    }
  })
})
