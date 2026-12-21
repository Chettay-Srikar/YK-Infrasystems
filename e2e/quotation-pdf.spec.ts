import { expect, test } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { installSupabaseMock, signInAs } from './helpers/supabaseMock'

const ARTIFACT_DIR = process.env.QUOTATION_PDF_ARTIFACT_DIR || ''

const SAMPLE_CUSTOMER_ID = '10000000-0000-4000-8000-000000000701'
const SAMPLE_GENERATOR_ID = '20000000-0000-4000-8000-000000000701'
const SAMPLE_QUOTATION_ID = '50000000-0000-4000-8000-000000000701'

const MULTI_CUSTOMER_ID = '10000000-0000-4000-8000-000000000702'
const MULTI_QUOTATION_ID = '50000000-0000-4000-8000-000000000702'

test.describe('YK Infra Systems Official Quotation PDF Template', () => {
  test('renders exact company header, local SVG logo, dynamic fields, pricing, terms, bank details, and generates clean A4 PDF', async ({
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
          id: SAMPLE_CUSTOMER_ID,
          customer_code: 'CUST-701',
          name: 'M/S. Sai Enclave GreenHills Colony Road',
          contact_person: 'Sri Venkateshwar Rao',
          phone: '9491069028',
          email: null,
          address: 'Road no-2, Saroor Nagar,\nHyderabad',
          state: 'Telangana',
          pincode: '500035',
          gst_no: null,
          site_location: 'Saroor Nagar',
        },
      ],
      generators: [
        {
          id: SAMPLE_GENERATOR_ID,
          customer_id: SAMPLE_CUSTOMER_ID,
          manufacturer: 'KOEL',
          model: 'RB33',
          kva: 30,
          serial_number: '47.9015/1000046',
          installation_date: '2024-01-01',
        },
      ],
      quotations: [
        {
          id: SAMPLE_QUOTATION_ID,
          quotation_no: 'YK/AMC-103-26/29',
          version: 1,
          parent_quotation_id: null,
          status: 'draft',
          customer_id: SAMPLE_CUSTOMER_ID,
          generator_id: SAMPLE_GENERATOR_ID,
          quote_date: '2027-01-01',
          start_date: '2027-01-01',
          end_date: '2027-12-31',
          duration_months: 12,
          visits_count: 6,
          contact_person: 'Sri Venkateshwar Rao',
          contact_phone: '9491069028',
          tax_rate: 18,
          gst_type: 'intra_state',
          subtotal: 8000,
          cgst: 720,
          sgst: 720,
          igst: 0,
          total: 9440,
          terms: [],
          snapshot: null,
          converted_contract_id: null,
          created_at: '2026-10-31T04:00:00.000Z',
        },
      ],
      quotation_items: [
        {
          id: '51000000-0000-4000-8000-000000000701',
          quotation_id: SAMPLE_QUOTATION_ID,
          sort_order: 1,
          description: 'Annual maintenance contract for 20 KVA EICHER DG set for\nOne year',
          amount: 8000,
        },
      ],
    })

    // Clear mock company_settings so official YK defaults are tested end-to-end
    mock.tables.company_settings = []

    await signInAs(page, 'admin')
    await page.goto(`/admin/quotations/${SAMPLE_QUOTATION_ID}/pdf`)

    const sheet = page.getByTestId('yk-quotation-pdf-sheet')
    await expect(sheet).toBeVisible()

    // 1. Verify local SVG logo loads with non-zero dimensions
    const logo = sheet.locator('img[src="/yk-infra-logo.jpg"]')
    await expect(logo).toBeVisible()
    const logoReady = await logo.evaluate(
      (img) => (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth > 0
    )
    expect(logoReady).toBe(true)

    // 2. Verify exact company header, dealer line, GST, phone
    await expect(sheet).toContainText('YK INFRA SYSTEMS')
    await expect(sheet).toContainText('+91 9063074434')
    await expect(sheet).toContainText('36DFKPP7441J2ZW')
    await expect(sheet).toContainText('Dhanalaxmi Apartments')
    await expect(sheet).toContainText('Hemannagar, Boduppal, Hyderabad - 500039.')
    await expect(sheet).toContainText('M/s Mahindra Powerol')
    await expect(sheet).toContainText('Sales & Service')

    // 3. Verify quotation header (uses created_at issue date, NOT AMC start_date), Engine Details row, AMC schedule
    await expect(sheet).toContainText('QUOTATION FOR DGSET ANNUAL MAINTENANCE CONTRACT')
    await expect(sheet).toContainText('YK/AMC-103-26/29')
    await expect(sheet).toContainText('Date: 31/Oct/2026')
    await expect(sheet).not.toContainText('Date: 01/Jan/2027')
    await expect(sheet).toContainText('Engine Number :')
    const engineNoCell = sheet.getByTestId('yk-quotation-engine-number-cell')
    const modelCell = sheet.getByTestId('yk-quotation-model-cell')
    const kvaCell = sheet.getByTestId('yk-quotation-kva-cell')
    await expect(engineNoCell).toHaveText('47.9015/1000046')
    await expect(modelCell).toHaveText('RB33')
    await expect(modelCell).not.toContainText('KOEL')
    await expect(kvaCell).toHaveText('30 KVA')
    await expect(sheet).toContainText('M/S. Sai Enclave GreenHills Colony Road')
    await expect(sheet).toContainText('PIN: 500035')
    await expect(sheet).toContainText('CONTACT NO : 9491069028')
    await expect(sheet).toContainText('06 Visits')
    await expect(sheet).toContainText('01-Jan-27')
    await expect(sheet).toContainText('31-Dec-27')
    await expect(sheet).toContainText('12 Months')
    await expect(sheet).toContainText('8,000.00')
    await expect(sheet).toContainText('18%')
    await expect(sheet).toContainText('9,440.00')
    // Consistent visit count & interval (6 visits over 12 months => 60 days interval)
    await expect(sheet).toContainText('6 visits/ 60 days intervals/unlimited Breakdown.')
    await expect(sheet).toContainText('For : Y K INFRA SYSTEMS')
    await expect(sheet).toContainText('Authorised Signatory')
    await expect(sheet).toContainText('50200069821612')
    await expect(sheet).toContainText('HDFC BANK')
    await expect(sheet).toContainText('Nacharam')
    await expect(sheet).toContainText('HDFC0007513')

    // 4. Verify Print button triggers window.print()
    await page.evaluate(() => {
      ;(window as unknown as { __printCalled?: boolean }).__printCalled = false
      window.print = () => {
        ;(window as unknown as { __printCalled?: boolean }).__printCalled = true
      }
    })
    await page.getByRole('button', { name: /Print \/ Save as PDF/i }).click()
    const printCalled = await page.evaluate(
      () => (window as unknown as { __printCalled?: boolean }).__printCalled
    )
    expect(printCalled).toBe(true)

    // 5. Generate real A4 PDF & visual PNG screenshot when artifact dir is provided
    if (ARTIFACT_DIR) {
      fs.mkdirSync(ARTIFACT_DIR, { recursive: true })
      await sheet.screenshot({
        path: path.join(ARTIFACT_DIR, 'sample-quotation-single-page.png'),
      })
      const pdfBytes = await page.pdf({
        format: 'A4',
        printBackground: true,
        preferCSSPageSize: true,
      })
      fs.writeFileSync(path.join(ARTIFACT_DIR, 'sample-quotation-single-page.pdf'), pdfBytes)
      expect(pdfBytes.length).toBeGreaterThan(5000)
      const pdfText = pdfBytes.toString('latin1')
      expect(pdfText.startsWith('%PDF-')).toBe(true)
      expect(pdfText.trimEnd().endsWith('%%EOF')).toBe(true)
    }

    expect(consoleErrors).toEqual([])
    expect(pageErrors).toEqual([])
  })

  test('handles long customer details, multiple line items, and multi-page A4 PDF overflow cleanly', async ({
    page,
  }) => {
    const consoleErrors: string[] = []
    const pageErrors: string[] = []
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text())
    })
    page.on('pageerror', (err) => pageErrors.push(err.message))

    await page.setViewportSize({ width: 1024, height: 1400 })
    const manyItems = Array.from({ length: 14 }, (_, idx) => ({
      id: `51000000-0000-4000-8000-0000000008${String(idx + 1).padStart(2, '0')}`,
      quotation_id: MULTI_QUOTATION_ID,
      sort_order: idx + 1,
      description: `Line Item ${idx + 1}: Comprehensive Preventive Maintenance & Inspection Scope for 250 KVA Cummins DG Set (Engine, Alternator, Control Panel & Load Bank Test)`,
      amount: 2500,
    }))

    const mock = await installSupabaseMock(page, {
      customers: [
        {
          id: MULTI_CUSTOMER_ID,
          customer_code: 'CUST-LONG-702',
          name: 'M/S. Sri Venkateswara Precision Engineering & Industrial Logistics Park Private Limited (Phase II)',
          contact_person: 'Mr. Satyanarayana Murthy (VP Facilities)',
          phone: '+91 98480 11223',
          email: 'facilities@svlogistics.example',
          address: 'Plot No. 142/A & 143/B, IDA Nacharam Industrial Estate, Mallapur Main Road, Medchal-Malkajgiri District',
          state: 'Telangana',
          pincode: '500076',
          gst_no: '36AABCS1429B1Z5',
          site_location: 'Nacharam, Hyderabad',
        },
      ],
      generators: [
        {
          id: SAMPLE_GENERATOR_ID,
          customer_id: MULTI_CUSTOMER_ID,
          manufacturer: 'Cummins',
          model: 'C250D5P',
          kva: 250,
          serial_number: 'CUM-250-99881',
          installation_date: '2023-05-10',
        },
      ],
      quotations: [
        {
          id: MULTI_QUOTATION_ID,
          quotation_no: 'YK/AMC-204-26/27',
          version: 2,
          parent_quotation_id: null,
          status: 'sent',
          customer_id: MULTI_CUSTOMER_ID,
          generator_id: SAMPLE_GENERATOR_ID,
          quote_date: '2026-12-14',
          start_date: '2027-01-01',
          end_date: '2027-12-31',
          duration_months: 12,
          visits_count: 12,
          contact_person: 'Mr. Satyanarayana Murthy (VP Facilities)',
          contact_phone: '+91 98480 11223',
          tax_rate: 18,
          gst_type: 'inter_state',
          subtotal: 35000,
          cgst: 0,
          sgst: 0,
          igst: 6300,
          total: 41300,
          terms: [
            'Under AMC we are agreed for 12 visits/ 30 days intervals/unlimited Breakdown.',
            'Customer should maintain sufficient diesel in fuel tank.',
            'We will provide strictly for labour only. If any material required, customer scope.',
            'Any major breakdown due to the natural calamity and other reasons will cost extra.',
            'During visit any one of your person should present.',
            'Payment: 100% in advance.',
          ],
          snapshot: null,
          converted_contract_id: null,
          created_at: '2026-12-14T04:00:00.000Z',
        },
      ],
      quotation_items: manyItems,
    })

    mock.tables.company_settings = []

    await signInAs(page, 'admin')
    await page.goto(`/admin/quotations/${MULTI_QUOTATION_ID}/pdf`)

    const sheet = page.getByTestId('yk-quotation-pdf-sheet')
    await expect(sheet).toBeVisible()
    await expect(sheet).toContainText('YK/AMC-204-26/27')
    await expect(sheet).toContainText('(v2)')
    await expect(sheet).toContainText('14/Dec/2026')
    await expect(sheet).toContainText('IGST 18%')
    await expect(sheet).toContainText('41,300.00')
    await expect(sheet).toContainText('Line Item 14')

    // Ensure no horizontal overflow on A4 sheet
    const overflow = await sheet.evaluate((el) => el.scrollWidth - el.clientWidth)
    expect(overflow).toBeLessThanOrEqual(2)

    if (ARTIFACT_DIR) {
      fs.mkdirSync(ARTIFACT_DIR, { recursive: true })
      const pdfBytes = await page.pdf({
        format: 'A4',
        printBackground: true,
        preferCSSPageSize: true,
      })
      fs.writeFileSync(path.join(ARTIFACT_DIR, 'sample-quotation-multipage.pdf'), pdfBytes)
      // Multi-page PDF should be a valid PDF with multiple /Type /Page objects
      expect(pdfBytes.length).toBeGreaterThan(5000)
      const pdfText = pdfBytes.toString('latin1')
      expect(pdfText.startsWith('%PDF-')).toBe(true)
      expect(pdfText.trimEnd().endsWith('%%EOF')).toBe(true)
      const pageMatches = pdfText.match(/\/Type\s*\/Page\b/g) ?? []
      expect(pageMatches.length).toBeGreaterThanOrEqual(2)
    }

    expect(consoleErrors).toEqual([])
    expect(pageErrors).toEqual([])
  })

  test('new quotation creation and all quotation entry points (list, detail, customer profile) use the single official template', async ({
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
          id: SAMPLE_CUSTOMER_ID,
          customer_code: 'CUST-701',
          name: 'M/S. Sai Enclave GreenHills Colony Road',
          contact_person: 'Sri Venkateshwar Rao',
          phone: '9491069028',
          email: null,
          address: 'Road no-2, Saroor Nagar,\nHyderabad',
          state: 'Telangana',
          pincode: '500035',
          gst_no: null,
          site_location: 'Saroor Nagar',
        },
      ],
      generators: [
        {
          id: SAMPLE_GENERATOR_ID,
          customer_id: SAMPLE_CUSTOMER_ID,
          manufacturer: 'KOEL',
          model: 'RB33',
          kva: 30,
          serial_number: '47.9015/1000046',
          installation_date: '2024-01-01',
        },
      ],
      quotations: [
        {
          id: SAMPLE_QUOTATION_ID,
          quotation_no: 'YK/AMC-001-25/26',
          version: 1,
          parent_quotation_id: null,
          status: 'approved',
          customer_id: SAMPLE_CUSTOMER_ID,
          generator_id: SAMPLE_GENERATOR_ID,
          quote_date: '2025-04-15',
          start_date: '2025-05-01',
          end_date: '2026-04-30',
          duration_months: 12,
          visits_count: 6,
          contact_person: 'Sri Venkateshwar Rao',
          contact_phone: '9491069028',
          tax_rate: 18,
          gst_type: 'intra_state',
          subtotal: 8000,
          cgst: 720,
          sgst: 720,
          igst: 0,
          total: 9440,
          terms: [],
          snapshot: null,
          converted_contract_id: null,
          created_at: '2025-04-15T04:00:00.000Z',
        },
      ],
      quotation_items: [
        {
          id: '51000000-0000-4000-8000-000000000701',
          quotation_id: SAMPLE_QUOTATION_ID,
          sort_order: 1,
          description: 'Older Approved AMC for 20 KVA EICHER DG Set',
          amount: 8000,
        },
      ],
    })
    mock.tables.company_settings = []

    await signInAs(page, 'admin')

    // 1. Create a NEW quotation via /admin/quotations/new
    await page.goto('/admin/quotations/new')
    await page.locator('#customer_id').selectOption(SAMPLE_CUSTOMER_ID)
    await page.locator('#generator_id').selectOption(SAMPLE_GENERATOR_ID)
    await page.locator('#start_date').fill('2026-12-15')
    await page.locator('#end_date').fill('2027-12-14')
    await page.locator('#visits_count').fill('12')
    await page.locator('textarea[id^="desc_"]').first().fill('New Test AMC for 20 KVA EICHER DG Set (12 Months)')
    await page.locator('input[id^="amt_"]').first().fill('10000')
    await page.getByRole('button', { name: /Create Quotation/i }).click()

    // Lands on QuotationDetailPage -> click "Preview / Print PDF"
    await expect(page).toHaveURL(/\/admin\/quotations\/[0-9a-f-]+$/)
    await page.getByRole('link', { name: /Preview \/ Print PDF/i }).click()
    await expect(page).toHaveURL(/\/admin\/quotations\/[0-9a-f-]+\/pdf$/)

    const sheet = page.getByTestId('yk-quotation-pdf-sheet')
    await expect(sheet).toBeVisible()
    await expect(sheet.locator('img[src="/yk-infra-logo.jpg"]')).toBeVisible()
    await expect(sheet).toContainText('YK INFRA SYSTEMS')
    await expect(sheet).toContainText('New Test AMC for 20 KVA EICHER DG Set (12 Months)')
    await expect(sheet).toContainText('10,000.00')

    // Trigger Print / Save as PDF on the newly created quotation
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
        path: path.join(ARTIFACT_DIR, 'sample-quotation-new-created.png'),
      })
      const newPdf = await page.pdf({
        format: 'A4',
        printBackground: true,
        preferCSSPageSize: true,
      })
      expect(newPdf.toString('latin1').startsWith('%PDF-')).toBe(true)
      expect(newPdf.toString('latin1').trimEnd().endsWith('%%EOF')).toBe(true)
    }

    // 2. Open OLDER quotation from /admin/quotations list via "PDF" button
    await page.goto('/admin/quotations')
    const olderRow = page.locator('tr', { hasText: 'YK/AMC-001-25/26' })
    await expect(olderRow).toBeVisible()
    await olderRow.getByRole('link', { name: 'PDF', exact: true }).click()
    await expect(page).toHaveURL(`/admin/quotations/${SAMPLE_QUOTATION_ID}/pdf`)
    await expect(sheet).toBeVisible()
    await expect(sheet).toContainText('YK/AMC-001-25/26')
    await expect(sheet).toContainText('Older Approved AMC for 20 KVA EICHER DG Set')
    await expect(sheet.locator('img[src="/yk-infra-logo.jpg"]')).toBeVisible()

    // 3. Open OLDER quotation from Customer Profile page via "PDF" button
    await page.goto(`/admin/customers/${SAMPLE_CUSTOMER_ID}`)
    const profileRow = page.locator('tr', { hasText: 'YK/AMC-001-25/26' })
    await expect(profileRow).toBeVisible()
    await profileRow.getByRole('link', { name: 'PDF', exact: true }).click()
    await expect(page).toHaveURL(`/admin/quotations/${SAMPLE_QUOTATION_ID}/pdf`)
    await expect(sheet).toBeVisible()
    await expect(sheet).toContainText('YK/AMC-001-25/26')

    expect(consoleErrors).toEqual([])
    expect(pageErrors).toEqual([])
  })
})
