import { expect, test } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { installSupabaseMock, signInAs } from './helpers/supabaseMock'

const ARTIFACT_DIR = process.env.ADDRESS_FIX_ARTIFACT_DIR || ''

const CUST_IDENTICAL_ID = '10000000-0000-4000-8000-000000001101'
const CUST_DISTINCT_ID = '10000000-0000-4000-8000-000000001102'
const CUST_MINIMAL_ID = '10000000-0000-4000-8000-000000001103'
const GEN_ID = '20000000-0000-4000-8000-000000001101'
const QUOTE_IDENTICAL_ID = '50000000-0000-4000-8000-000000001101'
const INV_IDENTICAL_ID = '60000000-0000-4000-8000-000000001101'
const INV_DISTINCT_ID = '60000000-0000-4000-8000-000000001102'
const INV_MINIMAL_ID = '60000000-0000-4000-8000-000000001103'

function countOccurrences(haystack: string, needle: string): number {
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return (haystack.match(new RegExp(escaped, 'gi')) ?? []).length
}

test.describe('Customer Address Deduplication in Quotation & Repair Invoice Prints', () => {
  test('renders identical billing/service addresses (even with punctuation/case/newline differences and embedded state/PIN) ONLY ONCE in both Quotation and Invoice', async ({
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
          id: CUST_IDENTICAL_ID,
          customer_code: 'CUST-DUP-01',
          name: 'M/S. Autumn West Apartment',
          contact_person: 'Mr. Srinivas Reddy',
          phone: '9848012345',
          email: null,
          // Address already contains site_location, state, and pincode with different punctuation/casing
          address: 'Plot 14, Film Nagar,\nHyderabad, Telangana - 500096',
          state: 'Telangana',
          pincode: '500096',
          gst_no: '36AABCA1234B1Z2',
          site_location: 'plot 14  film nagar, hyderabad  telangana 500096.',
        },
        {
          id: CUST_DISTINCT_ID,
          customer_code: 'CUST-DIST-02',
          name: 'M/S. Deccan Precision Works Pvt Ltd',
          contact_person: 'Ms. Kavitha Rao',
          phone: '9000112233',
          email: null,
          address: 'Corporate Office, Road No. 12, Banjara Hills, Hyderabad',
          state: 'Telangana',
          pincode: '500034',
          gst_no: '36AABCD9876K1Z8',
          site_location: 'Factory Unit-2, IDA Nacharam Industrial Estate, Hyderabad',
        },
        {
          id: CUST_MINIMAL_ID,
          customer_code: 'CUST-MIN-03',
          name: 'M/S. Minimal Fields Customer',
          contact_person: null,
          phone: null,
          email: null,
          address: '12-4-88, Uppal Main Road',
          state: null,
          pincode: null,
          gst_no: null,
          site_location: null,
        },
      ],
      generators: [
        {
          id: GEN_ID,
          customer_id: CUST_IDENTICAL_ID,
          manufacturer: 'Eicher',
          model: 'TMTL-35',
          kva: 35,
          serial_number: 'ENG-35-001',
          installation_date: '2024-01-01',
        },
      ],
      quotations: [
        {
          id: QUOTE_IDENTICAL_ID,
          quotation_no: 'YK/AMC-310-26/27',
          version: 1,
          parent_quotation_id: null,
          status: 'draft',
          customer_id: CUST_IDENTICAL_ID,
          generator_id: GEN_ID,
          quote_date: '2026-12-15',
          start_date: '2027-01-01',
          end_date: '2027-12-31',
          duration_months: 12,
          visits_count: 12,
          contact_person: 'Mr. Srinivas Reddy',
          contact_phone: '9848012345',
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
          created_at: '2026-12-15T04:00:00.000Z',
        },
      ],
      quotation_items: [
        {
          id: '51000000-0000-4000-8000-000000001101',
          quotation_id: QUOTE_IDENTICAL_ID,
          sort_order: 1,
          description: 'Annual maintenance contract for 35 KVA Eicher DG Set',
          amount: 12000,
        },
      ],
      repair_invoices: [
        {
          id: INV_IDENTICAL_ID,
          invoice_no: 'YK/INV-2026-101',
          status: 'approved',
          visit_id: null,
          contract_id: null,
          customer_id: CUST_IDENTICAL_ID,
          generator_id: GEN_ID,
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
          approved_at: '2026-12-15T05:00:00.000Z',
          rejection_reason: null,
          created_at: '2026-12-15T05:00:00.000Z',
        },
        {
          id: INV_DISTINCT_ID,
          invoice_no: 'YK/INV-2026-102',
          status: 'approved',
          visit_id: null,
          contract_id: null,
          customer_id: CUST_DISTINCT_ID,
          generator_id: GEN_ID,
          repair_description: 'PREVENTIVE FILTER SERVICE',
          photo_paths: [],
          technician_remarks: null,
          labour_charges: 1500,
          additional_charges: 0,
          tax_rate: 18,
          gst_type: 'intra_state',
          materials_total: 3500,
          subtotal: 5000,
          cgst: 450,
          sgst: 450,
          igst: 0,
          total: 5900,
          created_by: null,
          approved_by: null,
          approved_at: '2026-12-15T05:00:00.000Z',
          rejection_reason: null,
          created_at: '2026-12-15T05:00:00.000Z',
        },
        {
          id: INV_MINIMAL_ID,
          invoice_no: 'YK/INV-2026-103',
          status: 'approved',
          visit_id: null,
          contract_id: null,
          customer_id: CUST_MINIMAL_ID,
          generator_id: GEN_ID,
          repair_description: 'BATTERY CHECK',
          photo_paths: [],
          technician_remarks: null,
          labour_charges: 800,
          additional_charges: 0,
          tax_rate: 0,
          gst_type: 'intra_state',
          materials_total: 0,
          subtotal: 800,
          cgst: 0,
          sgst: 0,
          igst: 0,
          total: 800,
          created_by: null,
          approved_by: null,
          approved_at: '2026-12-15T05:00:00.000Z',
          rejection_reason: null,
          created_at: '2026-12-15T05:00:00.000Z',
        },
      ],
      invoice_items: [
        {
          id: '61000000-0000-4000-8000-000000001101',
          invoice_id: INV_IDENTICAL_ID,
          material_id: null,
          name: 'AMARON HI-LIFE LUBS',
          description: 'Part No: 27101980 | HSN: 27101980',
          quantity: 12,
          unit: 'ltr',
          unit_price: 460,
          line_total: 5520,
        },
        {
          id: '61000000-0000-4000-8000-000000001102',
          invoice_id: INV_IDENTICAL_ID,
          material_id: null,
          name: 'ENGINE OIL & AIR FILTER KIT',
          description: 'Part No: 006002508F1-PB | HSN: 84212300',
          quantity: 1,
          unit: 'kit',
          unit_price: 1810,
          line_total: 1810,
        },
        {
          id: '61000000-0000-4000-8000-000000001103',
          invoice_id: INV_DISTINCT_ID,
          material_id: null,
          name: 'FUEL & OIL FILTER SET',
          description: 'Part No: FLT-350 | HSN: 84212300',
          quantity: 1,
          unit: 'set',
          unit_price: 3500,
          line_total: 3500,
        },
      ],
      payments: [],
    })
    mock.tables.company_settings = []

    await signInAs(page, 'admin')

    // 1. QUOTATION: identical address + site_location + embedded state & PIN must appear ONLY ONCE
    await page.goto(`/admin/quotations/${QUOTE_IDENTICAL_ID}/pdf`)
    const qSheet = page.getByTestId('yk-quotation-pdf-sheet')
    await expect(qSheet).toBeVisible()
    const qText = (await qSheet.innerText()) || ''
    expect(countOccurrences(qText, 'M/S. Autumn West Apartment')).toBe(1)
    expect(countOccurrences(qText, 'Film Nagar')).toBe(1)
    expect(countOccurrences(qText, 'Telangana')).toBe(1)
    expect(countOccurrences(qText, '500096')).toBe(1)
    expect(countOccurrences(qText, 'Mr. Srinivas Reddy')).toBe(1)
    expect(countOccurrences(qText, '9848012345')).toBe(1)

    if (ARTIFACT_DIR) {
      fs.mkdirSync(ARTIFACT_DIR, { recursive: true })
      await qSheet.screenshot({
        path: path.join(ARTIFACT_DIR, 'after-quotation-deduplicated.png'),
      })
    }

    // 2. INVOICE (Identical Billing & Service Address): displayed ONLY ONCE, no duplicate columns
    await page.goto(`/admin/repair-invoices/${INV_IDENTICAL_ID}/pdf`)
    const invSheet = page.getByTestId('yk-invoice-pdf-sheet')
    await expect(invSheet).toBeVisible()
    const invIdenticalText = (await invSheet.innerText()) || ''
    expect(countOccurrences(invIdenticalText, 'M/S. Autumn West Apartment')).toBe(1)
    expect(countOccurrences(invIdenticalText, 'Film Nagar')).toBe(1)
    expect(countOccurrences(invIdenticalText, 'Telangana')).toBe(1)
    expect(countOccurrences(invIdenticalText, '500096')).toBe(1)
    expect(countOccurrences(invIdenticalText, '9848012345')).toBe(1)
    expect(invIdenticalText).not.toMatch(/Billing Address/i)
    expect(invIdenticalText).not.toMatch(/Service Location/i)

    if (ARTIFACT_DIR) {
      await invSheet.screenshot({
        path: path.join(ARTIFACT_DIR, 'after-invoice-identical-address.png'),
      })
    }

    // 3. INVOICE (Distinct Billing & Service Address): both displayed separately with clear labels
    await page.goto(`/admin/repair-invoices/${INV_DISTINCT_ID}/pdf`)
    await expect(invSheet).toBeVisible()
    const invDistinctText = (await invSheet.innerText()) || ''
    expect(invDistinctText).toMatch(/Billing Address/i)
    expect(invDistinctText).toMatch(/Service Location/i)
    expect(countOccurrences(invDistinctText, 'M/S. Deccan Precision Works Pvt Ltd')).toBe(1)
    expect(countOccurrences(invDistinctText, 'Banjara Hills')).toBe(1)
    expect(countOccurrences(invDistinctText, 'IDA Nacharam Industrial Estate')).toBe(1)
    expect(countOccurrences(invDistinctText, '9000112233')).toBe(1)

    if (ARTIFACT_DIR) {
      await invSheet.screenshot({
        path: path.join(ARTIFACT_DIR, 'after-invoice-distinct-addresses.png'),
      })
    }

    // 4. INVOICE (Missing optional fields): no duplicate or stray PIN/empty labels
    await page.goto(`/admin/repair-invoices/${INV_MINIMAL_ID}/pdf`)
    await expect(invSheet).toBeVisible()
    const invMinimalText = (await invSheet.innerText()) || ''
    expect(countOccurrences(invMinimalText, 'M/S. Minimal Fields Customer')).toBe(1)
    expect(countOccurrences(invMinimalText, '12-4-88, Uppal Main Road')).toBe(1)
    expect(invMinimalText).not.toContain('PIN:')
    expect(invMinimalText).not.toMatch(/Billing Address/i)
    expect(invMinimalText).not.toMatch(/Service Location/i)

    expect(consoleErrors).toEqual([])
    expect(pageErrors).toEqual([])
  })
})
