import { expect, test } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { installSupabaseMock, MOCK_IDS, MOCK_WORKER_ID, signInAs } from './helpers/supabaseMock'

const ARTIFACT_DIR = process.env.BREAKDOWN_FSR_ARTIFACT_DIR || ''

test.describe('AMC Emergency Breakdown Visits & Breakdown FSR Module', () => {
  test('full end-to-end flow: schedule without complaint, DB BD-AMC-001 numbering, dashboard counts, worker start/draft/submit Breakdown FSR, YK-branded PDF, admin approval, and isolation from regular AMC & Non-AMC visits', async ({
    page,
  }) => {
    test.setTimeout(90_000)
    const consoleErrors: string[] = []
    const pageErrors: string[] = []
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text())
    })
    page.on('pageerror', (err) => pageErrors.push(err.message))

    await page.setViewportSize({ width: 1280, height: 950 })
    const mock = await installSupabaseMock(page)
    // Clear company_settings to test official YK Infra Systems default branding
    mock.tables.company_settings = []

    // 1. Admin opens AMC Visits page -> Service Operations Board button is replaced with + Schedule AMC Breakdown
    await signInAs(page, 'admin')
    await page.goto('/admin/visits')
    await expect(page.getByRole('link', { name: /Service Operations Board/i })).toHaveCount(0)
    const scheduleBtn = page.getByTestId('schedule-amc-breakdown-btn')
    await expect(scheduleBtn).toBeVisible()
    await expect(scheduleBtn).toHaveText('+ Schedule AMC Breakdown')

    // Regular AMC Visit #1 exists initially
    await expect(page.locator('table')).toContainText('Visit #1')

    // 2. Open modal & schedule AMC Breakdown WITHOUT Complaint Description (optional!)
    await scheduleBtn.click()
    const modal = page.getByTestId('amc-breakdown-modal')
    await expect(modal).toBeVisible()

    await modal.locator('#bd_modal_customer').selectOption(MOCK_IDS.customerId)
    // Active contract & generator auto-link to customer's active contract
    await expect(modal.locator('#bd_modal_contract')).toHaveValue(MOCK_IDS.contractId)
    await expect(modal.locator('#bd_modal_generator')).toHaveValue(MOCK_IDS.generatorId)
    await modal.locator('#bd_modal_worker').selectOption(MOCK_WORKER_ID)
    await expect(modal.locator('#bd_modal_priority')).toHaveValue('urgent')
    // Leave BOTH Scheduled Time and Complaint Description blank to verify optionality!
    await modal.getByRole('button', { name: 'Schedule Breakdown Visit' }).click()

    await expect(modal).toHaveCount(0)
    await expect(page.getByTestId('toast-success')).toContainText('BD-AMC-001')

    // 3. Appears in AMC Visits table with Emergency Breakdown badge & Not Completed/Completed toggle; regular Visit #1 untouched
    const bdRow = page.getByTestId('amc-breakdown-row-BD-AMC-001')
    await expect(bdRow).toBeVisible()
    await expect(bdRow).toContainText('Emergency Breakdown')
    await expect(bdRow).toContainText('URGENT')
    await expect(bdRow).toContainText('AMC-E2E-0001')
    await expect(bdRow.locator('td').nth(7)).toContainText('Assigned')
    await expect(bdRow.locator('td').nth(7).getByRole('switch')).toHaveCount(0)
    await expect(bdRow.locator('td').nth(8).getByRole('switch')).toBeVisible()
    await expect(bdRow.locator('td').nth(8).getByRole('switch')).toHaveAttribute('aria-checked', 'false')
    await expect(bdRow.locator('td').nth(8)).toContainText('Not Completed')
    await expect(page.locator('table')).toContainText('Visit #1')

    // Visit Type filter works cleanly
    await page.getByLabel('Filter by visit type').selectOption('breakdown')
    await expect(bdRow).toBeVisible()
    await expect(page.locator('table')).not.toContainText('Visit #1')
    await page.getByLabel('Filter by visit type').selectOption('regular')
    await expect(bdRow).toHaveCount(0)
    await expect(page.locator('table')).toContainText('Visit #1')
    await page.getByLabel('Filter by visit type').selectOption('')

    // 4. Non-AMC Visits page is NOT polluted by AMC Breakdown Visits
    await page.goto('/admin/non-amc-visits')
    await expect(page.locator('body')).not.toContainText('BD-AMC-001')

    // 5. Admin Dashboard shows accurate AMC Emergency Breakdown stats & urgent breakdown queue
    await page.goto('/admin')
    await expect(page.getByTestId('kpi-amc-bd-pending')).toHaveText('1')
    await expect(page.getByTestId('kpi-amc-bd-in-progress')).toHaveText('0')
    await expect(page.getByTestId('kpi-amc-bd-submitted')).toHaveText('0')
    await expect(page.getByTestId('kpi-amc-bd-completed')).toHaveText('0')
    const queue = page.getByTestId('admin-urgent-amc-breakdown-queue')
    await expect(queue).toBeVisible()
    await expect(queue).toContainText('BD-AMC-001')
    await expect(queue).toContainText('Apex Test Industries')

    // Verify worker notification was created
    expect(
      mock.tables.notifications.some(
        (n) => n.user_id === MOCK_WORKER_ID && String(n.title).includes('AMC Breakdown')
      )
    ).toBe(true)

    // 6. Schedule a second breakdown to verify sequential BD-AMC-002 numbering
    await page.goto('/admin/visits')
    await page.getByTestId('schedule-amc-breakdown-btn').click()
    const modal2 = page.getByTestId('amc-breakdown-modal')
    await modal2.locator('#bd_modal_customer').selectOption(MOCK_IDS.customerId)
    await modal2.locator('#bd_modal_worker').selectOption(MOCK_WORKER_ID)
    await modal2.locator('#bd_modal_time').fill('16:00')
    await modal2.locator('#bd_modal_complaint').fill('Alternator voltage fluctuation')
    await modal2.getByRole('button', { name: 'Schedule Breakdown Visit' }).click()
    await expect(page.getByTestId('amc-breakdown-row-BD-AMC-002')).toBeVisible()

    // Sign out Admin -> Sign in as assigned Worker
    await page.getByRole('button', { name: 'Sign Out' }).click()
    await expect(page).toHaveURL(/\/login$/)

    await signInAs(page, 'worker')
    const urgentBdSection = page.getByTestId('worker-urgent-amc-breakdown-section')
    await expect(urgentBdSection).toBeVisible()
    await expect(urgentBdSection).toContainText('MY URGENT AMC-BREAKDOWN VISITS (2)')
    await expect(urgentBdSection).toContainText('URGENT — AMC-BREAKDOWN')
    await expect(urgentBdSection).not.toContainText('NON-AMC PRIORITY')
    await expect(page.getByText('BD-AMC-001')).toBeVisible()
    await expect(page.getByText('Emergency Breakdown').first()).toBeVisible()

    // Check Worker Visits list page does NOT show NON-AMC PRIORITY on AMC breakdowns
    await page.goto('/worker/visits')
    await expect(page.getByText('BD-AMC-001')).toBeVisible()
    await expect(page.locator('main')).not.toContainText('NON-AMC PRIORITY')
    await expect(page.locator('main')).toContainText('URGENT — AMC-BREAKDOWN')

    // Open BD-AMC-001 in Worker Portal
    await page.getByRole('link', { name: /BD-AMC-001/i }).first().click()
    await expect(page).toHaveURL(/\/worker\/non-amc-visits\/[0-9a-f-]+$/)
    await expect(page.getByText('URGENT — AMC BREAKDOWN')).toBeVisible()

    // 7. Worker starts the visit
    await page.getByRole('button', { name: 'Start Visit' }).click()
    await page.getByRole('button', { name: 'Confirm Start' }).click()

    const fsrForm = page.getByTestId('amc-breakdown-fsr-form')
    await expect(fsrForm).toBeVisible()
    await expect(fsrForm).toContainText('FIELD SERVICE JOB CARD')
    await expect(fsrForm).toContainText('BD-AMC-001')

    // 8. Worker fills Field Service Job Card fields, timing, equipment, performance parameters, signatures & saves draft
    await page.locator('#bd_failure_time').fill('09:15')
    await page.locator('#bd_site_reporting_time').fill('10:30')
    await page.locator('#bd_job_completed_date').fill('2026-12-28')
    await page.locator('#bd_job_completed_time').fill('13:45')
    await page.locator('#bd_alt_sr_no').fill('ALT-99812')
    await page.locator('#bd_running_hrs').fill('1482')

    await page
      .locator('#bd_complaint_reported')
      .fill('Emergency DG shutdown during mains failure; voltage not building up.')
    await page
      .locator('#bd_observations')
      .fill('Engine cranking normally; AVR excitation fuse blown and loose sense wire detected.')
    await page
      .locator('#bd_analysis_work_done')
      .fill('Replaced blown AVR fuse, tightened excitation terminals, and tested changeover on full load.')
    await page.locator('#bd_parts_replaced').fill('AVR 5A Glass Fuse (1 No.), Terminal Lug 2.5 sqmm (2 Nos.)')
    await page
      .locator('#bd_recommendations')
      .fill('Inspect alternator terminal box during next preventive maintenance visit.')
    await page.locator('#bd_customer_remarks').fill('DG set restored promptly and tested on load.')

    // Fill all 11 Performance Parameters
    await page.locator('#bd_perf_waterTemp').fill('78')
    await page.locator('#bd_perf_lubeOilPressure').fill('4.2')
    await page.locator('#bd_perf_noLoadRpm').fill('1510')
    await page.locator('#bd_perf_onLoadRpm').fill('1500')
    await page.locator('#bd_perf_kw').fill('82')
    await page.locator('#bd_perf_loadCurrentR').fill('118')
    await page.locator('#bd_perf_loadCurrentY').fill('121')
    await page.locator('#bd_perf_loadCurrentB').fill('116')
    await page.locator('#bd_perf_volts').fill('415')
    await page.locator('#bd_perf_frequency').fill('50.0')
    await page.locator('#bd_perf_batteryCharging').selectOption('Yes')

    // Draw technician & customer signatures directly on canvas
    const techCanvas = page.getByTestId('bd-technician-signature-pad').locator('canvas')
    await techCanvas.scrollIntoViewIfNeeded()
    const techBox = await techCanvas.boundingBox()
    expect(techBox).not.toBeNull()
    await page.mouse.move(techBox!.x + 25, techBox!.y + 30)
    await page.mouse.down()
    await page.mouse.move(techBox!.x + 120, techBox!.y + 65, { steps: 5 })
    await page.mouse.move(techBox!.x + 180, techBox!.y + 35, { steps: 5 })
    await page.mouse.up()

    const custCanvas = page.getByTestId('bd-customer-signature-pad').locator('canvas')
    await custCanvas.scrollIntoViewIfNeeded()
    const custBox = await custCanvas.boundingBox()
    expect(custBox).not.toBeNull()
    await page.mouse.move(custBox!.x + 25, custBox!.y + 35)
    await page.mouse.down()
    await page.mouse.move(custBox!.x + 130, custBox!.y + 60, { steps: 5 })
    await page.mouse.move(custBox!.x + 190, custBox!.y + 30, { steps: 5 })
    await page.mouse.up()

    // Save draft first
    await page.getByRole('button', { name: 'Save Draft' }).click()
    await expect(page.getByText(/Breakdown FSR draft saved/i)).toBeVisible()

    // Submit Breakdown FSR
    await page.getByRole('button', { name: 'Submit Breakdown FSR' }).click()
    await page.getByRole('button', { name: 'Confirm & Submit FSR' }).click()
    await expect(page.getByText(/Breakdown FSR \(.*\) submitted!/i)).toBeVisible()

    // 9. Worker signs out -> Admin reviews, verifies Breakdown FSR PDF (YK branding, NO Sri Infra Systems/Powerol), and completes visit
    await page.getByRole('button', { name: 'Logout' }).click()
    await signInAs(page, 'admin')

    await page.goto('/admin')
    await expect(page.getByTestId('kpi-amc-bd-submitted')).toHaveText('1')

    const bdVisitRecord = mock.tables.non_amc_visits.find((v) => v.visit_code === 'BD-AMC-001')
    expect(bdVisitRecord).toBeDefined()
    const bdId = String(bdVisitRecord!.id)

    await page.goto(`/admin/non-amc-visits/${bdId}`)
    await expect(page.getByText('URGENT — AMC BREAKDOWN')).toBeVisible()
    await expect(page.locator('#bd_analysis_work_done')).toHaveValue(
      'Replaced blown AVR fuse, tightened excitation terminals, and tested changeover on full load.',
    )

    // Open Breakdown FSR PDF
    await page.getByRole('link', { name: /Preview \/ Download Breakdown FSR PDF/i }).click()
    const pdfSheet = page.getByTestId('yk-breakdown-fsr-pdf-sheet')
    await expect(pdfSheet).toBeVisible()

    // Official YK Infra Systems branding present; ZERO Sri Infra Systems / Powerol / old I&C checklist!
    await expect(pdfSheet).toContainText('YK INFRA SYSTEMS')
    await expect(pdfSheet).toContainText('FIELD SERVICE JOB CARD')
    await expect(pdfSheet).toContainText('BD-AMC-001')
    await expect(pdfSheet).toContainText('Performance Parameters')
    await expect(pdfSheet).toContainText('Water Temp')
    await expect(pdfSheet).toContainText('Lube Oil Pre.')
    await expect(pdfSheet).toContainText('Load Current R')
    await expect(pdfSheet).toContainText('Batt. Charging')
    await expect(pdfSheet).toContainText('Replaced blown AVR fuse, tightened excitation terminals, and tested changeover on full load.')
    await expect(pdfSheet).toContainText('AVR 5A Glass Fuse')
    await expect(pdfSheet).not.toContainText(/Sri Infra Systems/i)
    await expect(pdfSheet).not.toContainText(/Powerol/i)
    await expect(pdfSheet).not.toContainText(/Installation & Commissioning/i)
    await expect(pdfSheet.locator('img[src="/yk-infra-logo.jpg"]')).toBeVisible()
    await expect(pdfSheet.locator('img[alt="Technician signature"]')).toBeVisible()
    await expect(pdfSheet.locator('img[alt="Customer representative signature"]')).toBeVisible()

    // No horizontal overflow on A4 sheet
    const overflow = await pdfSheet.evaluate((el) => el.scrollWidth - el.clientWidth)
    expect(overflow).toBeLessThanOrEqual(2)

    if (ARTIFACT_DIR) {
      fs.mkdirSync(ARTIFACT_DIR, { recursive: true })
      const pdfBytes = await page.pdf({
        format: 'A4',
        printBackground: true,
        preferCSSPageSize: true,
      })
      fs.writeFileSync(path.join(ARTIFACT_DIR, 'sample-amc-breakdown-fsr.pdf'), pdfBytes)
      const pdfText = pdfBytes.toString('latin1')
      expect(pdfText.startsWith('%PDF-')).toBe(true)
      expect(pdfText.trimEnd().endsWith('%%EOF')).toBe(true)
    }

    // Admin approves & completes BD-AMC-001
    await page.goto(`/admin/non-amc-visits/${bdId}`)
    await page.getByRole('button', { name: /Approve & Complete Visit/i }).click()
    await page.getByRole('button', { name: /Confirm Complete/i }).click()
    await expect(page.getByTestId('toast-success')).toContainText(/Completed/i)

    // Verify Dashboard Completed count = 1
    await page.goto('/admin')
    await expect(page.getByTestId('kpi-amc-bd-completed')).toHaveText('1')

    expect(consoleErrors).toEqual([])
    expect(pageErrors).toEqual([])
  })
})
