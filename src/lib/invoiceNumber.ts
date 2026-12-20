import { supabase } from './supabase'

/**
 * Computes the Indian Financial Year suffix (April to March) in Asia/Kolkata timezone.
 * Examples:
 *  - 2026-04-01 -> "26-27"
 *  - 2026-12-19 -> "26-27"
 *  - 2027-03-31 -> "26-27"
 *  - 2027-04-01 -> "27-28"
 */
export function getIndianFinancialYearSuffix(date: Date = new Date()): string {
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
  return `${yyStart}-${yyEnd}`
}

/**
 * Formats a sequential number and FY suffix into the official invoice number format:
 * e.g. (1, "26-27") -> "001/26-27"
 */
export function formatSequentialInvoiceNo(seq: number, fySuffix: string): string {
  return `${String(seq).padStart(3, '0')}/${fySuffix}`
}

/**
 * Computes the next sequential invoice number for a given financial year
 * from a list of existing invoice numbers (ignoring legacy INV- or non-matching formats).
 */
export function computeNextInvoiceNoFromList(
  existingInvoiceNos: Array<string | null | undefined>,
  date: Date = new Date()
): string {
  const fy = getIndianFinancialYearSuffix(date)
  const escapedFy = fy.replace('-', '\\-')
  const pattern = new RegExp(`^(\\d+)\\/${escapedFy}$`)

  let maxSeq = 0
  for (const raw of existingInvoiceNos) {
    if (!raw) continue
    const match = raw.trim().match(pattern)
    if (match) {
      const parsed = Number(match[1])
      if (Number.isFinite(parsed) && parsed > maxSeq) {
        maxSeq = parsed
      }
    }
  }

  return formatSequentialInvoiceNo(maxSeq + 1, fy)
}

/**
 * Queries existing invoice numbers to preview the next sequential number
 * (read-only; does not increment any server counter).
 */
export async function previewNextInvoiceNo(): Promise<string> {
  const { data, error } = await supabase
    .from('repair_invoices')
    .select('invoice_no')
    .not('invoice_no', 'is', null)

  if (error || !data) {
    return formatSequentialInvoiceNo(1, getIndianFinancialYearSuffix())
  }

  return computeNextInvoiceNoFromList(
    (data as Array<{ invoice_no: string | null }>).map((row) => row.invoice_no)
  )
}

/**
 * Allocates the next sequential invoice number.
 * Prefers the atomic PostgreSQL RPC `next_invoice_no()` when deployed;
 * safely falls back to scanning existing invoice numbers for the current FY
 * (paired with UNIQUE constraint retry in the caller).
 */
export async function allocateNextInvoiceNo(): Promise<string> {
  const rpcRes = await supabase.rpc('next_invoice_no')
  if (!rpcRes.error && typeof rpcRes.data === 'string' && rpcRes.data.trim()) {
    return rpcRes.data.trim()
  }

  return previewNextInvoiceNo()
}

/**
 * Checks whether another repair invoice already uses the given invoice_no.
 * Pass `excludeId` when editing an existing invoice so its own row is ignored.
 */
export async function isInvoiceNoDuplicate(
  invoiceNo: string,
  excludeId?: string
): Promise<boolean> {
  const trimmed = invoiceNo.trim()
  if (!trimmed) return false

  let query = supabase
    .from('repair_invoices')
    .select('id')
    .eq('invoice_no', trimmed)
    .limit(1)

  if (excludeId) {
    query = query.neq('id', excludeId)
  }

  const { data, error } = await query
  if (error || !data) return false
  return data.length > 0
}
