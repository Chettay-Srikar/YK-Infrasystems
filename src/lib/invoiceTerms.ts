import type { CompanySettings } from '../types/database'

const TERMS_MARKER = '\n---YK_INVOICE_TERMS---\n'

/**
 * Default Terms & Conditions automatically populated for every NEW Repair Invoice.
 * Kept strictly separate from Normal Quotation defaults and AMC Quotation defaults.
 */
export const DEFAULT_REPAIR_INVOICE_TERMS: readonly string[] = [
  'Payment Terms: 100% payment shall be made in advance before the delivery of materials.',
  'Return & Refund Policy: Once the material is accepted, it shall not be returned or refunded under any circumstances.',
  'Invoiced Material: Once the material has been invoiced, it shall not be accepted for return or taken back under any circumstances.',
  'Jurisdiction: All disputes, if any, shall be subject to the exclusive jurisdiction of the courts in Rangareddy District, Telangana.',
]

export function resolveDefaultInvoiceTerms(_company?: CompanySettings | null): string[] {
  return [...DEFAULT_REPAIR_INVOICE_TERMS]
}

export interface ParsedInvoiceTermsAndRemarks {
  remarks: string
  terms: string[]
  hasCustomTerms: boolean
}

/**
 * Extracts clean technician remarks and per-invoice Terms & Conditions.
 * Supports both an explicit `terms` JSON array (if present) and marker-encoded
 * per-invoice terms stored inside `technician_remarks` for zero-migration compatibility.
 */
export function parseInvoiceTermsAndRemarks(
  invoice: { terms?: unknown; technician_remarks?: string | null },
  company: CompanySettings | null
): ParsedInvoiceTermsAndRemarks {
  const defaults = resolveDefaultInvoiceTerms(company)
  const rawRemarks = invoice.technician_remarks ?? ''

  let cleanRemarks = rawRemarks.trim()
  let parsedMarkerTerms: string[] | null = null

  const markerIdx = rawRemarks.indexOf(TERMS_MARKER)
  if (markerIdx !== -1) {
    cleanRemarks = rawRemarks.slice(0, markerIdx).trim()
    const payloadStr = rawRemarks.slice(markerIdx + TERMS_MARKER.length).trim()
    try {
      const parsed = JSON.parse(payloadStr)
      if (Array.isArray(parsed)) {
        parsedMarkerTerms = parsed.map((t) => String(t).trim()).filter((t) => t.length > 0)
      }
    } catch {
      parsedMarkerTerms = null
    }
  }

  if (Array.isArray(invoice.terms)) {
    const explicit = invoice.terms.map((t) => String(t).trim()).filter((t) => t.length > 0)
    return {
      remarks: cleanRemarks,
      terms: explicit,
      hasCustomTerms: true,
    }
  }

  if (parsedMarkerTerms !== null) {
    return {
      remarks: cleanRemarks,
      terms: parsedMarkerTerms,
      hasCustomTerms: true,
    }
  }

  return {
    remarks: cleanRemarks,
    terms: defaults,
    hasCustomTerms: false,
  }
}

/**
 * Encodes clean technician remarks together with per-invoice Terms & Conditions
 * so every saved invoice retains its own exact terms independently of future default changes.
 */
export function encodeInvoiceRemarksWithTerms(
  remarks: string,
  terms: string[],
  _defaultTerms?: string[]
): string | null {
  const cleanRemarks = remarks.trim()
  const cleanTerms = terms.map((t) => t.trim()).filter((t) => t.length > 0)

  const encoded = JSON.stringify(cleanTerms)
  return cleanRemarks ? `${cleanRemarks}${TERMS_MARKER}${encoded}` : `${TERMS_MARKER}${encoded}`
}
