import { expect, test } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { installSupabaseMock, MOCK_IDS, MOCK_WORKER_ID, signInAs } from './helpers/supabaseMock'

const ARTIFACT_DIR = process.env.DG_PM_ARTIFACT_DIR || ''

test.describe('YK Infra Systems DG Preventive Maintenance Check Sheet (Items 1–52)', () => {
  test('supports full Worker draft/resume/submit workflow, signatures, mobile layout without overflow, Admin view, and A4 PDF generation', async ({
    page,
  }) => {
    const consoleErrors: string[] = []
    const pageErrors: string[] = []
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text())
    })
    page.on('pageerror', (err) => pageErrors.push(err.message))

    const VISIT_PM_ID = '40000000-0000-4000-8000-000000007701'

    const mock = await installSupabaseMock(page, {
      materials: [
        {
          id: '70000000-0000-4000-8000-000000007701',
          name: 'Air Filter',
          part_no: 'AF-7701',
          hsn: '84219900',
          description: null,
          unit: 'nos',
          default_price: 850,
          stock_quantity: 12,
          is_active: true,
        },
      ],
      visits: [
        {
          id: VISIT_PM_ID,
          contract_id: MOCK_IDS.contractId,
          visit_no: 2,
          scheduled_date: '2026-12-20',
          worker_id: MOCK_WORKER_ID,
          status: 'in_progress',
          pending_reason: null,
          rescheduled_from: null,
          started_at: '2026-12-20T04:00:00.000Z',
          completed_at: null,
        },
      ],
      v_visits: [
        {
          id: VISIT_PM_ID,
          contract_id: MOCK_IDS.contractId,
          visit_no: 2,
          scheduled_date: '2026-12-20',
          worker_id: MOCK_WORKER_ID,
          status: 'in_progress',
          pending_reason: null,
          rescheduled_from: null,
          started_at: '2026-12-20T04:00:00.000Z',
          completed_at: null,
          effective_status: 'in_progress',
        },
      ],
    })
    mock.tables.visit_reports = []

    // 1. Mobile viewport test (390x844) — Worker logs in and opens assigned visit
    await page.setViewportSize({ width: 390, height: 844 })
    await signInAs(page, 'worker')
    await page.goto(`/worker/visits/${VISIT_PM_ID}`)

    const form = page.getByTestId('dg-pm-check-sheet-form')
    await expect(form).toBeVisible()
    await expect(form).toContainText('YK INFRA SYSTEMS')
    await expect(form).toContainText('GSTIN: 36DFKPP7441J1ZW')
    await expect(form).toContainText('DG PREVENTIVE MAINTENANCE CHECK SHEET')

    // Verify zero horizontal overflow on mobile
    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    )
    expect(mobileOverflow).toBeLessThanOrEqual(4)

    // Verify auto-populated Customer & Generator details
    await expect(page.getByLabel('Customer Name')).not.toHaveValue('')
    await expect(page.getByLabel('Report Number')).not.toHaveValue('')

    // Verify all 7 sections + Performance Parameters are rendered
    await expect(page.getByTestId('dg-pm-section-air_system')).toBeVisible()
    await expect(page.getByTestId('dg-pm-section-lub_system')).toBeVisible()
    await expect(page.getByTestId('dg-pm-section-cooling_system')).toBeVisible()
    await expect(page.getByTestId('dg-pm-section-fuel_system')).toBeVisible()
    await expect(page.getByTestId('dg-pm-section-engine_electrical_system')).toBeVisible()
    await expect(page.getByTestId('dg-pm-section-main_alternator_amf_panel')).toBeVisible()
    await expect(page.getByTestId('dg-pm-section-general_checks')).toBeVisible()
    await expect(page.getByTestId('dg-pm-section-performance')).toBeVisible()

    // 2. Fill sample items across sections + extra inputs + performance parameters
    await page.getByLabel('Genset Running Hours').fill('192')
    await page.getByRole('radio', { name: 'Item 1 - CLEANED' }).first().click()
    await page.getByRole('radio', { name: 'Item 12 - REPLACED' }).first().click()
    await page.getByLabel('Item 12 BRAND & GRADE').first().fill('15W40 Valvoline')
    await page.getByRole('radio', { name: 'Item 15 - CHECKED OK' }).first().click()
    await page.getByLabel('Item 31 VOLTAGE FOUND (VDC)').first().fill('12.4')
    await page.getByLabel('Item 31 MAKE & NO.').first().fill('Exide 12V')
    await page.getByRole('radio', { name: 'Item 44 - TIGHTENED' }).first().click()

    // Performance parameters (Items 45–52)
    await page.getByLabel('Item 45 On Load').fill('1500')
    await page.getByLabel('Item 46 On Load').fill('410')
    await page.getByLabel('Item 50 On Load').fill('5.0')
    await page.getByLabel('Solenoid Hold Time').fill('12 sec')
    await page.getByRole('radio', { name: 'Item 51 - OK' }).click()
    await page.getByLabel('Battery Backup Time').fill('24 hrs')
    await page.getByLabel('Item 52 On Load').fill('76')

    // Add a recommended part -> must NOT deduct inventory stock (remains 12)
    await page.getByTestId('add-recommended-part-btn').click()
    await page.getByLabel('Recommended Part 1 Name').fill('Air Filter')
    await page.getByLabel('Recommended Part 1 Number').fill('AF-7701')
    await page.getByLabel('Recommended Part 1 Quantity').fill('2')
    await page.getByLabel('Recommended Part 1 Remarks').fill('Replace at next service')

    await page.getByLabel('Customer Remarks').fill('Service performed satisfactorily.')
    await page.getByLabel('Customer Representative Name').fill('Sri Venkateshwar Rao')
    await page.getByLabel('Customer Representative Designation').fill('Facility Manager')

    // Capture Technician and Customer Signatures on Canvas
    for (const padId of ['technician-signature-pad', 'customer-signature-pad']) {
      const pad = page.getByTestId(padId)
      const box = await pad.boundingBox()
      expect(box).not.toBeNull()
      if (box) {
        await page.mouse.move(box.x + 20, box.y + 30)
        await page.mouse.down()
        await page.mouse.move(box.x + 120, box.y + 60)
        await page.mouse.up()
      }
    }

    // 3. Save as Draft -> navigate away -> reopen -> verify exact draft state resumed
    await page.getByTestId('save-pm-draft-btn').click()
    await expect(page.getByText(/Draft saved!/i)).toBeVisible()

    await page.goto('/worker/visits')
    await page.goto(`/worker/visits/${VISIT_PM_ID}`)
    await expect(page.getByLabel('Genset Running Hours')).toHaveValue('192')
    await expect(page.getByLabel('Item 12 BRAND & GRADE').first()).toHaveValue('15W40 Valvoline')
    await expect(page.getByLabel('Item 45 On Load')).toHaveValue('1500')
    await expect(page.getByLabel('Recommended Part 1 Name')).toHaveValue('Air Filter')
    await expect(page.getByLabel('Customer Representative Name')).toHaveValue('Sri Venkateshwar Rao')

    // Verify recommended parts did NOT touch inventory stock
    expect(mock.tables.materials[0].stock_quantity).toBe(12)

    // 4. Submit Report & Complete Visit
    await page.getByTestId('submit-pm-report-btn').click()
    await page.getByRole('button', { name: 'Confirm & Complete' }).click()
    await expect(
      page.getByText(/DG Preventive Maintenance Check Sheet submitted and visit marked as completed/i)
    ).toBeVisible()
    expect(mock.tables.materials[0].stock_quantity).toBe(12)

    // 5. Switch to Desktop Admin -> sign out worker, sign in as admin, view submitted report & open A4 PDF
    await page.getByRole('button', { name: 'Logout' }).click()
    await expect(page).toHaveURL(/\/login$/)
    await page.setViewportSize({ width: 1280, height: 1000 })
    await signInAs(page, 'admin')
    await page.goto(`/admin/visits/${VISIT_PM_ID}`)
    await expect(page.getByRole('link', { name: /Preview \/ Download PDF/i })).toBeVisible()
    await page.getByRole('link', { name: /Preview \/ Download PDF/i }).click()
    await expect(page).toHaveURL(new RegExp(`/admin/visits/${VISIT_PM_ID}/pdf$`))

    const pdfSheet = page.getByTestId('yk-dg-pm-pdf-sheet')
    await expect(pdfSheet).toBeVisible()
    await expect(pdfSheet.locator('img[src="/yk-infra-logo.svg"]')).toBeVisible()
    await expect(pdfSheet).toContainText('YK INFRA SYSTEMS')
    await expect(pdfSheet).toContainText('GSTIN : 36DFKPP7441J1ZW')
    await expect(pdfSheet).toContainText('DG PREVENTIVE MAINTENANCE CHECK SHEET')
    await expect(pdfSheet).toContainText('PRE CLEANER CLEANLINESS')
    await expect(pdfSheet).toContainText('15W40 Valvoline')
    await expect(pdfSheet).toContainText('12.4')
    await expect(pdfSheet).toContainText('1500')
    await expect(pdfSheet).toContainText('410')
    await expect(pdfSheet).toContainText('COOLANT TEMPERATURE (DEG C)')
    await expect(pdfSheet).toContainText('Air Filter')
    await expect(pdfSheet).toContainText('Sri Venkateshwar Rao')
    await expect(pdfSheet).toContainText('FORMAT NO. F/18CUST CARE/12C')
    await expect(pdfSheet.locator('img[alt="Technician Signature"]')).toBeVisible()
    await expect(pdfSheet.locator('img[alt="Customer Signature"]')).toBeVisible()

    if (ARTIFACT_DIR) {
      fs.mkdirSync(ARTIFACT_DIR, { recursive: true })
      await pdfSheet.screenshot({
        path: path.join(ARTIFACT_DIR, 'sample-dg-pm-check-sheet.png'),
      })
      const pdfBytes = await page.pdf({
        format: 'A4',
        printBackground: true,
        preferCSSPageSize: true,
      })
      fs.writeFileSync(path.join(ARTIFACT_DIR, 'sample-dg-pm-check-sheet.pdf'), pdfBytes)
      expect(pdfBytes.toString('latin1').startsWith('%PDF-')).toBe(true)
      expect(pdfBytes.toString('latin1').trimEnd().endsWith('%%EOF')).toBe(true)
    }

    expect(consoleErrors).toEqual([])
    expect(pageErrors).toEqual([])
  })
})
