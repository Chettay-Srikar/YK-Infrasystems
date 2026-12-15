import type { Customer } from '../types/database'

/**
 * Normalizes an address string for safe duplicate comparison:
 * - Trims leading/trailing whitespace
 * - Treats line breaks and common punctuation (commas, periods, hyphens, slashes, colons, etc.) as separators
 * - Collapses repeated whitespace into single spaces
 * - Compares case-insensitively
 */
export function normalizeAddressForComparison(value: string | null | undefined): string {
  if (!value) return ''
  return value
    .replace(/[\r\n]+/g, ' ')
    .replace(/[,.;:/#()–—-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

/**
 * Returns true if two non-empty address strings represent the same address
 * after normalizing whitespace, line breaks, punctuation, and case.
 */
export function areAddressesEquivalent(
  a: string | null | undefined,
  b: string | null | undefined
): boolean {
  const normA = normalizeAddressForComparison(a)
  const normB = normalizeAddressForComparison(b)
  if (!normA || !normB) return false
  return normA === normB
}

/**
 * Returns true if `fullAddress` already contains `segment` at word boundaries
 * after normalizing whitespace, line breaks, punctuation, and case.
 */
export function addressContainsSegment(
  fullAddress: string | null | undefined,
  segment: string | null | undefined
): boolean {
  const normFull = normalizeAddressForComparison(fullAddress)
  const normSegment = normalizeAddressForComparison(segment)
  if (!normFull || !normSegment) return false
  return ` ${normFull} `.includes(` ${normSegment} `)
}

/**
 * Splits a multi-line address into trimmed non-empty lines, removing consecutive
 * or repeated lines that are identical after normalization.
 */
function deduplicateLines(raw: string | null | undefined): string[] {
  if (!raw) return []
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)

  const seen = new Set<string>()
  const unique: string[] = []
  for (const line of lines) {
    const norm = normalizeAddressForComparison(line)
    if (!norm || seen.has(norm)) continue
    seen.add(norm)
    unique.push(line)
  }
  return unique
}

export interface DeduplicatedCustomerAddress {
  /** Deduplicated billing address lines (address + non-duplicate state/pincode) */
  billingLines: string[]
  /** Trimmed service/site location string (empty if not set) */
  serviceLocation: string
  /** True only when serviceLocation is non-empty AND genuinely different from the billing address */
  hasDistinctServiceLocation: boolean
  /**
   * Combined single-column address lines (for Quotation):
   * includes billing lines plus serviceLocation only if genuinely distinct.
   */
  singleColumnLines: string[]
}

/**
 * Builds deduplicated address display lines for a customer without modifying stored data.
 * Handles identical billing/service addresses, state/pincode already embedded in `address`,
 * punctuation/spacing/line-break differences, and missing optional fields.
 */
export function buildCustomerAddressView(
  customer: Pick<Customer, 'name' | 'address' | 'site_location' | 'state' | 'pincode'> | null | undefined
): DeduplicatedCustomerAddress {
  if (!customer) {
    return {
      billingLines: [],
      serviceLocation: '',
      hasDistinctServiceLocation: false,
      singleColumnLines: [],
    }
  }

  const rawAddressLines = deduplicateLines(customer.address)
  const rawSiteLines = deduplicateLines(customer.site_location)
  const siteLocationText = rawSiteLines.join('\n')
  const state = customer.state?.trim() || ''
  const pincode = customer.pincode?.trim() || ''

  // Filter out any address line that merely duplicates the customer name verbatim
  const customerNameNorm = normalizeAddressForComparison(customer.name)
  const filteredAddressLines = rawAddressLines.filter(
    (line) => !customerNameNorm || normalizeAddressForComparison(line) !== customerNameNorm
  )

  const billingLines: string[] = [...filteredAddressLines]

  // If billing address is completely empty but site_location exists, promote site_location as the primary address
  const promotedSiteToBilling = billingLines.length === 0 && rawSiteLines.length > 0
  if (promotedSiteToBilling) {
    billingLines.push(...rawSiteLines)
  }

  // Append state and pincode only when not already contained in the existing billing lines
  const billingJoinedBeforeMeta = billingLines.join(' ')
  const includeState = Boolean(state) && !addressContainsSegment(billingJoinedBeforeMeta, state)
  const includePincode = Boolean(pincode) && !addressContainsSegment(billingJoinedBeforeMeta, pincode)

  if (includeState) {
    billingLines.push(state)
  }
  if (includePincode) {
    billingLines.push(`PIN: ${pincode}`)
  }

  const fullBillingText = billingLines.join(' ')

  // Determine whether service/site location is genuinely distinct from the billing address
  const hasDistinctServiceLocation =
    !promotedSiteToBilling &&
    rawSiteLines.length > 0 &&
    !areAddressesEquivalent(fullBillingText, siteLocationText) &&
    !addressContainsSegment(fullBillingText, siteLocationText) &&
    !addressContainsSegment(siteLocationText, fullBillingText)

  // Single-column view (Quotation): insert distinct serviceLocation before state/PIN, or after address
  const singleColumnLines: string[] = [...filteredAddressLines]
  if (promotedSiteToBilling) {
    singleColumnLines.push(...rawSiteLines)
  } else if (hasDistinctServiceLocation) {
    for (const siteLine of rawSiteLines) {
      if (!addressContainsSegment(singleColumnLines.join(' '), siteLine)) {
        singleColumnLines.push(siteLine)
      }
    }
  }
  const singleBeforeMeta = singleColumnLines.join(' ')
  if (state && !addressContainsSegment(singleBeforeMeta, state)) {
    singleColumnLines.push(state)
  }
  if (pincode && !addressContainsSegment(singleBeforeMeta, pincode)) {
    singleColumnLines.push(`PIN: ${pincode}`)
  }

  return {
    billingLines,
    serviceLocation: siteLocationText,
    hasDistinctServiceLocation,
    singleColumnLines,
  }
}
