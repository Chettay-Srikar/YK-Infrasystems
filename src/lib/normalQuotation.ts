import { supabase } from './supabase'
import { computeLineItemTotals } from './documentPricing'
import type { Quotation, QuotationType } from '../types/database'

/**
 * Default Terms & Conditions automatically populated for every NEW Normal Quotation.
 * Kept strictly separate from Repair Invoice defaults and AMC Quotation defaults.
 */
export const DEFAULT_NORMAL_QUOTATION_TERMS: readonly string[] = [
  'Payment Terms: 100% payment shall be made in advance before the delivery of materials.',
  'Return & Refund Policy: Once the material is accepted, it shall not be returned or refunded under any circumstances.',
  'Quotation Validity: This quotation shall remain valid for a period of 30 days from the date of issue.',
  'Jurisdiction: All disputes, if any, shall be subject to the exclusive jurisdiction of the courts in Rangareddy District, Telangana.',
]

export interface NormalQuotationItemMeta {
  sort_order: number
  material_id?: string | null
  name: string
  part_no: string
  hsn: string
  qty: number
  amount_before_gst: number
  total_value: number
  tax_rate: number
  tax_amount: number
  description?: string | null
}

export interface NormalQuotationSnapshot {
  quotation_type: 'normal'
  valid_until: string | null
  payment_terms: string | null
  remarks: string | null
  customer_gst_no: string | null
  items: NormalQuotationItemMeta[]
}

/**
 * Determines whether a quotation is an 'amc' or 'normal' quotation.
 * Checks explicit `quotation_type` column first, then `snapshot.quotation_type`,
 * then the `YK/QTN-` numbering prefix. Existing AMC records always resolve to 'amc'.
 */
export function getQuotationType(
  quotation: Pick<Quotation, 'quotation_type' | 'snapshot' | 'quotation_no'> | null | undefined
): QuotationType {
  if (!quotation) return 'amc'
  if (quotation.quotation_type === 'normal') return 'normal'
  if (
    quotation.snapshot &&
    typeof quotation.snapshot === 'object' &&
    !Array.isArray(quotation.snapshot) &&
    (quotation.snapshot as Record<string, unknown>).quotation_type === 'normal'
  ) {
    return 'normal'
  }
  if (quotation.quotation_no && /^YK\/QTN-/i.test(quotation.quotation_no.trim())) {
    return 'normal'
  }
  return 'amc'
}

export function parseNormalQuotationSnapshot(
  quotation: Pick<Quotation, 'snapshot'> | null | undefined
): NormalQuotationSnapshot | null {
  if (
    !quotation?.snapshot ||
    typeof quotation.snapshot !== 'object' ||
    Array.isArray(quotation.snapshot)
  ) {
    return null
  }
  const raw = quotation.snapshot as Record<string, unknown>
  if (raw.quotation_type !== 'normal') return null

  const rawItems = Array.isArray(raw.items) ? raw.items : []
  const items: NormalQuotationItemMeta[] = rawItems.map((it, idx) => {
    const rec = (it && typeof it === 'object' ? it : {}) as Record<string, unknown>
    const qty = Number(rec.qty ?? 1)
    const amountBeforeGst = Number(rec.amount_before_gst ?? 0)
    const taxRate = Number(rec.tax_rate ?? 0)
    const calc = computeLineItemTotals(qty, amountBeforeGst, taxRate)
    const totalValue =
      rec.total_value !== undefined && rec.total_value !== null
        ? Number(rec.total_value)
        : calc.totalValue
    const taxAmount =
      rec.tax_amount !== undefined && rec.tax_amount !== null
        ? Number(rec.tax_amount)
        : calc.taxAmount

    return {
      sort_order: Number(rec.sort_order ?? idx + 1),
      material_id: typeof rec.material_id === 'string' ? rec.material_id : null,
      name: String(rec.name ?? '').trim(),
      part_no: String(rec.part_no ?? '').trim(),
      hsn: String(rec.hsn ?? '').trim(),
      qty: Number.isFinite(qty) ? qty : 1,
      amount_before_gst: Number.isFinite(amountBeforeGst) ? amountBeforeGst : 0,
      total_value: Number.isFinite(totalValue) ? totalValue : 0,
      tax_rate: Number.isFinite(taxRate) ? taxRate : 0,
      tax_amount: Number.isFinite(taxAmount) ? taxAmount : 0,
      description: typeof rec.description === 'string' ? rec.description : null,
    }
  })

  return {
    quotation_type: 'normal',
    valid_until: typeof raw.valid_until === 'string' && raw.valid_until.trim() ? raw.valid_until.trim() : null,
    payment_terms:
      typeof raw.payment_terms === 'string' && raw.payment_terms.trim()
        ? raw.payment_terms.trim()
        : null,
    remarks: typeof raw.remarks === 'string' && raw.remarks.trim() ? raw.remarks.trim() : null,
    customer_gst_no:
      typeof raw.customer_gst_no === 'string' && raw.customer_gst_no.trim()
        ? raw.customer_gst_no.trim()
        : null,
    items,
  }
}

/**
 * Indian Financial Year slash suffix matching `next_quotation_no()` format: e.g. "26/27".
 */
export function getQuotationFySlash(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(date)

  const year = Number(parts.find((p) => p.type === 'year')?.value ?? date.getFullYear())
  const month = Number(parts.find((p) => p.type === 'month')?.value ?? date.getMonth() + 1)

  const fyStartYear = month >= 4 ? year : year - 1
  const fyEndYear = fyStartYear + 1
  const yyStart = String(fyStartYear % 100).padStart(2, '0')
  const yyEnd = String(fyEndYear % 100).padStart(2, '0')
  return `${yyStart}/${yyEnd}`
}

/**
 * Formats a separate sequential series for Normal Quotations:
 * e.g. YK/QTN-001-26/27, YK/QTN-002-26/27
 * Completely distinct from AMC quotations (YK/AMC-...) and Repair Invoices (001/26-27).
 */
export function formatNormalQuotationNo(seq: number, fySlash: string): string {
  return `YK/QTN-${String(seq).padStart(3, '0')}-${fySlash}`
}

export function computeNextNormalQuotationNoFromList(
  existingNos: Array<string | null | undefined>,
  date: Date = new Date()
): string {
  const fy = getQuotationFySlash(date)
  const escapedFy = fy.replace('/', '\\/')
  const pattern = new RegExp(`^YK\\/QTN-(\\d+)-${escapedFy}$`, 'i')

  let maxSeq = 0
  for (const raw of existingNos) {
    if (!raw) continue
    const match = raw.trim().match(pattern)
    if (match) {
      const parsed = Number(match[1])
      if (Number.isFinite(parsed) && parsed > maxSeq) {
        maxSeq = parsed
      }
    }
  }

  return formatNormalQuotationNo(maxSeq + 1, fy)
}

export async function previewNextNormalQuotationNo(): Promise<string> {
  const { data, error } = await supabase
    .from('quotations')
    .select('quotation_no')
    .ilike('quotation_no', 'YK/QTN-%')

  if (error || !data) {
    return formatNormalQuotationNo(1, getQuotationFySlash())
  }

  return computeNextNormalQuotationNoFromList(
    (data as Array<{ quotation_no: string | null }>).map((row) => row.quotation_no)
  )
}

/**
 * Allocates the next sequential Normal Quotation number.
 * Prefers the atomic PostgreSQL RPC `next_normal_quotation_no()` when deployed;
 * safely falls back to scanning existing YK/QTN- numbers for the current FY
 * paired with UNIQUE(quotation_no, version) retry in the caller.
 */
export async function allocateNextNormalQuotationNo(): Promise<string> {
  const rpcRes = await supabase.rpc('next_normal_quotation_no')
  if (!rpcRes.error && typeof rpcRes.data === 'string' && rpcRes.data.trim()) {
    return rpcRes.data.trim()
  }

  return previewNextNormalQuotationNo()
}

export function formatAmcQuotationNo(seq: number, fySlash: string): string {
  return `YK/AMC-${String(seq).padStart(3, '0')}-${fySlash}`
}

export function computeNextAmcQuotationNoFromList(
  existingNos: Array<string | null | undefined>,
  date: Date = new Date()
): string {
  const fy = getQuotationFySlash(date)
  const escapedFy = fy.replace('/', '\\/')
  const pattern = new RegExp(`^YK\\/AMC-(\\d+)-${escapedFy}$`, 'i')

  let maxSeq = 0
  for (const raw of existingNos) {
    if (!raw) continue
    const match = raw.trim().match(pattern)
    if (match) {
      const parsed = Number(match[1])
      if (Number.isFinite(parsed) && parsed > maxSeq) {
        maxSeq = parsed
      }
    }
  }

  return formatAmcQuotationNo(maxSeq + 1, fy)
}

/**
 * Read-only preview of the next sequential AMC Quotation number (e.g. YK/AMC-002-26/27).
 * Does NOT increment any database counter.
 */
export async function previewNextAmcQuotationNo(): Promise<string> {
  const { data, error } = await supabase
    .from('quotations')
    .select('quotation_no')
    .ilike('quotation_no', 'YK/AMC-%')

  if (error || !data) {
    return formatAmcQuotationNo(1, getQuotationFySlash())
  }

  return computeNextAmcQuotationNoFromList(
    (data as Array<{ quotation_no: string | null }>).map((row) => row.quotation_no)
  )
}

/**
 * Checks whether another quotation already uses the given quotation_no.
 * Pass `excludeId` when editing an existing quotation so its own row is ignored.
 */
export async function isQuotationNoDuplicate(
  quotationNo: string,
  excludeId?: string
): Promise<boolean> {
  const trimmed = quotationNo.trim()
  if (!trimmed) return false

  let query = supabase
    .from('quotations')
    .select('id')
    .eq('quotation_no', trimmed)
    .limit(1)

  if (excludeId) {
    query = query.neq('id', excludeId)
  }

  const { data, error } = await query
  if (error || !data) return false
  return data.length > 0
}
