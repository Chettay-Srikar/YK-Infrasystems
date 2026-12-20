import type { GstType } from '../types/database'

export function round2(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.round(value * 100) / 100
}

/**
 * Converts a GST-inclusive unit price into its pre-GST unit amount.
 * Example (18% GST): 100 -> 84.75, 200 -> 169.49.
 */
export function toPreGstUnitPrice(inclusivePrice: number, taxRate: number): number {
  const divisor = taxRate > 0 ? 1 + taxRate / 100 : 1
  return round2(inclusivePrice / divisor)
}

/**
 * Converts a stored pre-GST unit price back to the GST-inclusive display price for edit forms.
 * Example (18% GST): 84.75 -> 100, 169.49 -> 200.
 */
export function toInclusiveUnitPrice(preGstPrice: number, taxRate: number): number {
  const multiplier = taxRate > 0 ? 1 + taxRate / 100 : 1
  return round2(preGstPrice * multiplier)
}

export interface ComputedLineItemTotals {
  amountBeforeGst: number
  totalValue: number
  taxAmount: number
}

/**
 * Shared line-item calculation used identically by Repair Invoices and Normal Quotations:
 *   Amount      = Unit Price Before GST (rounded to 2 decimals)
 *   Total Value = Qty × Amount
 *   Tax Amount  = Total Value × (GST Rate / 100)
 */
export function computeLineItemTotals(
  qty: number,
  amountBeforeGst: number,
  taxRate: number
): ComputedLineItemTotals {
  const safeQty = Number.isFinite(qty) && qty > 0 ? qty : 0
  const safeAmount = round2(Number.isFinite(amountBeforeGst) && amountBeforeGst >= 0 ? amountBeforeGst : 0)
  const safeTaxRate = Number.isFinite(taxRate) && taxRate >= 0 ? taxRate : 0

  const totalValue = round2(safeQty * safeAmount)
  const taxAmount = round2(totalValue * (safeTaxRate / 100))

  return {
    amountBeforeGst: safeAmount,
    totalValue,
    taxAmount,
  }
}

export interface ComputedDocumentTaxSummary {
  subtotal: number
  cgst: number
  sgst: number
  igst: number
  totalTax: number
  grandTotal: number
}

/**
 * Shared document-level GST summary used identically by Repair Invoices and Normal Quotations:
 *   Total Amount Before Tax = Sum of all item Total Values
 *   Total Tax               = Total Amount Before Tax × (GST Rate / 100)
 *   Grand Total             = Total Amount Before Tax + Total Tax
 */
export function computeDocumentTaxSummary(
  itemTotalValues: number[],
  taxRate: number,
  gstType: GstType
): ComputedDocumentTaxSummary {
  const safeTaxRate = Number.isFinite(taxRate) && taxRate >= 0 ? taxRate : 0
  const subtotal = round2(itemTotalValues.reduce((sum, v) => sum + (Number.isFinite(v) ? v : 0), 0))
  const totalTax = round2(subtotal * (safeTaxRate / 100))
  const cgst = gstType === 'intra_state' ? round2(totalTax / 2) : 0
  const sgst = gstType === 'intra_state' ? round2(totalTax - cgst) : 0
  const igst = gstType === 'inter_state' ? totalTax : 0
  const grandTotal = round2(subtotal + totalTax)

  return {
    subtotal,
    cgst,
    sgst,
    igst,
    totalTax,
    grandTotal,
  }
}
