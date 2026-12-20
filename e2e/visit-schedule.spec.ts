import { expect, test } from '@playwright/test'
import { computeScheduledVisitDates } from '../src/lib/visitSchedule'
import { installSupabaseMock, MOCK_IDS, MOCK_WORKER_ID, signInAs } from './helpers/supabaseMock'

test.describe('AMC Scheduled Visits Even Distribution', () => {
  test('computes exact evenly distributed visit dates across standard and custom contract durations', () => {
    // Case 1: 6 visits in 12 months (every 2 months)
    expect(computeScheduledVisitDates('2026-08-01', '2027-07-31', 6)).toEqual([
      '2026-08-01',
      '2026-10-01',
      '2026-12-01',
      '2027-02-01',
      '2027-04-01',
      '2027-06-01',
    ])

    // Case 2: 4 visits in 12 months (every 3 months, all within contract duration)
    expect(computeScheduledVisitDates('2026-08-01', '2027-07-31', 4)).toEqual([
      '2026-08-01',
      '2026-11-01',
      '2027-02-01',
      '2027-05-01',
    ])

    // Case 3: 3 visits in 12 months (every 4 months)
    expect(computeScheduledVisitDates('2026-08-01', '2027-07-31', 3)).toEqual([
      '2026-08-01',
      '2026-12-01',
      '2027-04-01',
    ])

    // Case 4: 12 visits in 12 months (monthly)
    expect(computeScheduledVisitDates('2026-08-01', '2027-07-31', 12)).toEqual([
      '2026-08-01',
      '2026-09-01',
      '2026-10-01',
      '2026-11-01',
      '2026-12-01',
      '2027-01-01',
      '2027-02-01',
      '2027-03-01',
      '2027-04-01',
      '2027-05-01',
      '2027-06-01',
      '2027-07-01',
    ])

    // Custom case: 6-month contract with 3 visits (every 2 months)
    expect(computeScheduledVisitDates('2026-08-01', '2027-01-31', 3)).toEqual([
      '2026-08-01',
      '2026-10-01',
      '2026-12-01',
    ])

    // Non-divisible case: 5 visits in 12 months -> evenly spaced, all within [start, end]
    const fiveVisits = computeScheduledVisitDates('2026-08-01', '2027-07-31', 5)
    expect(fiveVisits).toHaveLength(5)
    expect(fiveVisits[0]).toBe('2026-08-01')
    expect(new Set(fiveVisits).size).toBe(5)
    for (const d of fiveVisits) {
      expect(d >= '2026-08-01' && d <= '2027-07-31').toBe(true)
    }
  })

  test('generates 6 evenly spaced visits from ContractDetailPage, preserves default worker, and prevents duplicate generation', async ({
    page,
  }) => {
    const CONTRACT_6V_ID = '30000000-0000-4000-8000-000000000606'

    const mock = await installSupabaseMock(page, {
      amc_contracts: [
        {
          id: CONTRACT_6V_ID,
          contract_no: 'AMC-6V-2026',
          customer_id: MOCK_IDS.customerId,
          generator_id: MOCK_IDS.generatorId,
          quotation_id: null,
          renewed_from: null,
          start_date: '2026-08-01',
          end_date: '2027-07-31',
          amount: 12000,
          visits_count: 6,
          default_worker_id: MOCK_WORKER_ID,
          terms: [],
          status: 'active',
          created_at: '2026-08-01T04:00:00.000Z',
        },
      ],
      v_contracts: [
        {
          id: CONTRACT_6V_ID,
          contract_no: 'AMC-6V-2026',
          customer_id: MOCK_IDS.customerId,
          generator_id: MOCK_IDS.generatorId,
          quotation_id: null,
          renewed_from: null,
          start_date: '2026-08-01',
          end_date: '2027-07-31',
          amount: 12000,
          visits_count: 6,
          default_worker_id: MOCK_WORKER_ID,
          terms: [],
          status: 'active',
          created_at: '2026-08-01T04:00:00.000Z',
          effective_status: 'active',
          next_visit_date: null,
        },
      ],
    })
    mock.tables.visits = []
    mock.tables.v_visits = []

    await signInAs(page, 'admin')
    await page.goto(`/admin/contracts/${CONTRACT_6V_ID}`)

    // Open Generate Visits dialog and verify schedule preview
    await page.getByRole('button', { name: 'Generate Visits' }).first().click()
    await expect(page.getByText('Scheduled Visit Dates Preview')).toBeVisible()
    await expect(page.getByText('Visit #1: 01/08/2026')).toBeVisible()
    await expect(page.getByText('Visit #2: 01/10/2026')).toBeVisible()
    await expect(page.getByText('Visit #3: 01/12/2026')).toBeVisible()
    await expect(page.getByText('Visit #4: 01/02/2027')).toBeVisible()
    await expect(page.getByText('Visit #5: 01/04/2027')).toBeVisible()
    await expect(page.getByText('Visit #6: 01/06/2027')).toBeVisible()

    // Confirm generation via RPC
    await page.getByRole('button', { name: 'Confirm & Generate' }).click()
    await expect(page.getByText(/Successfully generated 6 scheduled maintenance visits/i)).toBeVisible()

    // Verify all 6 visits rendered with sequential visit numbers, exact dates, and default worker preserved
    const table = page.locator('table')
    await expect(table).toContainText('Visit #1')
    await expect(table).toContainText('01/08/2026')
    await expect(table).toContainText('01/10/2026')
    await expect(table).toContainText('01/12/2026')
    await expect(table).toContainText('01/02/2027')
    await expect(table).toContainText('01/04/2027')
    await expect(table).toContainText('01/06/2027')
    await expect(table).toContainText('E2E Field Technician')

    // Generate button is now disabled ("Visits Generated") to prevent duplicates
    await expect(page.getByRole('button', { name: 'Visits Generated' })).toBeDisabled()
  })
})
