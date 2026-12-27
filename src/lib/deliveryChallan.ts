import { supabase } from './supabase'
import type { Customer } from '../types/database'

export const DEFAULT_DC_NOTE = 'Please Check the material before leaving'

export const DC_COMPANY_HEADER = {
  title: 'DELIVERY CHALLAN',
  companyName: 'YK INFRA SYSTEMS',
  tagline1: 'Undertakes All Kinds of Repairs for DG Sets',
  tagline2: 'Spares & Service, GENSETS HIRING & AMC',
  addressLine1: '2-18-33/4, MAK Towers, Zahid Nagar, St. No. 2, Opp Survey of India,',
  addressLine2:
    'Uppal, Hyderabad-500 039, Cell : 9063074434, E-mail : ykinfrasystems@gmail.com',
  gstin: '36DFKPP7441J1ZW',
  signatoryTitle: 'YK INFRA SYSTEMS',
  signatorySubline: 'For M/s. Y K Infra Systems',
} as const

export const DC_MIN_RULED_ROWS = 17

const DC_MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const

/**
 * Computes the next sequential Delivery Challan number from existing values.
 * Handles pure numbers (e.g. "021" -> "022") and strings with trailing digits.
 * Defaults to "001" when no existing numbered challans exist.
 */
export function computeNextChallanNoFromList(
  existingNos: Array<string | null | undefined>
): string {
  let maxSeq = 0
  for (const raw of existingNos) {
    if (!raw) continue
    const trimmed = raw.trim()
    const match = trimmed.match(/(\d+)$/)
    if (!match) continue
    const parsed = Number(match[1])
    if (Number.isFinite(parsed) && parsed > maxSeq) {
      maxSeq = parsed
    }
  }
  return String(maxSeq + 1).padStart(3, '0')
}

export async function previewNextChallanNo(): Promise<string> {
  const { data, error } = await supabase.from('delivery_challans').select('challan_no')
  if (error || !data) return '001'
  return computeNextChallanNoFromList(
    (data as Array<{ challan_no: string | null }>).map((r) => r.challan_no)
  )
}

export async function isChallanNoDuplicate(
  challanNo: string,
  excludeId?: string
): Promise<boolean> {
  const trimmed = challanNo.trim()
  if (!trimmed) return false

  let query = supabase
    .from('delivery_challans')
    .select('id')
    .eq('challan_no', trimmed)
    .limit(1)

  if (excludeId) {
    query = query.neq('id', excludeId)
  }

  const { data, error } = await query
  if (error || !data) return false
  return data.length > 0
}

/**
 * Formats YYYY-MM-DD (or ISO timestamp) into "21/Jun/2025".
 */
export function formatDcDate(value: string | null | undefined): string {
  if (!value) return '—'
  const datePart = value.slice(0, 10)
  const parts = datePart.split('-')
  if (parts.length !== 3) return value
  const year = parts[0]
  const monthIdx = Number(parts[1]) - 1
  const day = parts[2]
  if (monthIdx < 0 || monthIdx > 11 || !year || !day) return value
  return `${day}/${DC_MONTHS_SHORT[monthIdx]}/${year}`
}

/**
 * Computes line total from the exact UNROUNDED unit price * quantity.
 * Rounds only the final display result to 2 decimals.
 */
export function computeDcLineTotal(
  unitPrice: number | string | null | undefined,
  quantity: number | string | null | undefined
): number {
  const price = Number(unitPrice ?? 0)
  const qty = Number(quantity ?? 0)
  if (!Number.isFinite(price) || !Number.isFinite(qty)) return 0
  return Math.round(price * qty * 100) / 100
}

/**
 * Formats a monetary value strictly to 2 decimal places in Indian locale (e.g. 17,596.16).
 */
export function formatDcAmount(value: number | string | null | undefined): string {
  const num = Number(value ?? 0)
  if (!Number.isFinite(num)) return '0.00'
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

/**
 * Displays unit price cleanly: integers without trailing .00 if desired?
 * Uses 2 decimals when fractional (e.g. 439.904 -> 439.904 or 12,943.00).
 * Keeps full precision for unrounded fractional prices up to 4 decimals, or 2 decimals for standard values.
 */
export function formatDcUnitPrice(value: number | string | null | undefined): string {
  const num = Number(value ?? 0)
  if (!Number.isFinite(num)) return '0.00'
  if (Number.isInteger(num)) {
    return num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  }
  const str = String(num)
  const decimals = str.includes('.') ? str.split('.')[1].length : 2
  const minFrac = 2
  const maxFrac = Math.min(4, Math.max(2, decimals))
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: minFrac,
    maximumFractionDigits: maxFrac,
  })
}

/**
 * Formats quantity to match printed DC style:
 *  - Whole numbers 1..9 -> "01".."09"
 *  - Whole numbers >= 10 -> "40"
 *  - Fractional values -> trimmed cleanly (e.g. "1.5", "2.25")
 */
export function formatDcQuantity(value: number | string | null | undefined): string {
  const num = Number(value ?? 0)
  if (!Number.isFinite(num)) return '0'
  if (Number.isInteger(num)) {
    if (num >= 0 && num < 10) return String(num).padStart(2, '0')
    return String(num)
  }
  return num.toFixed(3).replace(/\.?0+$/, '')
}

/**
 * Builds a clean multi-line recipient address string from a customer record.
 */
export function buildDcRecipientAddress(
  customer: Pick<Customer, 'address' | 'state' | 'pincode'>
): string {
  const lines: string[] = []
  const rawAddr = (customer.address ?? '').trim()
  if (rawAddr) lines.push(rawAddr)

  const tailParts: string[] = []
  const st = (customer.state ?? '').trim()
  const pin = (customer.pincode ?? '').trim()
  if (st && !rawAddr.toLowerCase().includes(st.toLowerCase())) {
    tailParts.push(st)
  }
  if (pin && !rawAddr.includes(pin)) {
    tailParts.push(pin)
  }
  if (tailParts.length > 0) {
    lines.push(tailParts.join(' - '))
  }

  return lines.join('\n')
}
