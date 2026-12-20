export interface ParsedInvoiceItemMeta {
  partNo: string
  hsn: string
  notes: string
}

/**
 * Extracts structured Part No., HSN, and optional notes from an invoice item.
 * Works seamlessly both with existing `description`-encoded values and if dedicated
 * `part_no` / `hsn` columns are present on the database record.
 */
export function parseInvoiceItemMeta(item: {
  part_no?: string | null
  hsn?: string | null
  description?: string | null
}): ParsedInvoiceItemMeta {
  let partNo = (item.part_no ?? '').trim()
  let hsn = (item.hsn ?? '').trim()
  let remaining = (item.description ?? '').trim()

  if (remaining) {
    const partMatch = remaining.match(/(?:part\s*(?:no\.?|number|#)?\s*[:=-]\s*)([A-Za-z0-9._/-]+)/i)
    if (partMatch) {
      if (!partNo) partNo = partMatch[1].trim()
      remaining = remaining.replace(partMatch[0], '')
    }

    const hsnMatch = remaining.match(/(?:hsn(?:\s*\/\s*sac|\s*code)?\s*[:=-]\s*)([A-Za-z0-9._/-]+)/i)
    if (hsnMatch) {
      if (!hsn) hsn = hsnMatch[1].trim()
      remaining = remaining.replace(hsnMatch[0], '')
    }

    remaining = remaining
      .replace(/^[\s|•,;/-]+|[\s|•,;/-]+$/g, '')
      .replace(/\s*\|\s*/g, ' · ')
      .trim()
  }

  return {
    partNo,
    hsn,
    notes: remaining,
  }
}

/**
 * Encodes Part No., HSN, and optional additional notes into `invoice_items.description`
 * so existing Supabase schemas without dedicated `part_no`/`hsn` columns persist and
 * reload all three fields cleanly and losslessly.
 */
export function encodeInvoiceItemDescription(
  partNo: string,
  hsn: string,
  notes: string
): string | null {
  const parts: string[] = []
  const cleanPart = partNo.trim()
  const cleanHsn = hsn.trim()
  const cleanNotes = notes.trim()

  if (cleanPart) parts.push(`Part No: ${cleanPart}`)
  if (cleanHsn) parts.push(`HSN: ${cleanHsn}`)
  if (cleanNotes) parts.push(cleanNotes)

  return parts.length > 0 ? parts.join(' | ') : null
}
