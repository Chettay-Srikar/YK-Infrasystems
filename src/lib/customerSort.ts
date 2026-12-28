/**
 * Sorts customers numerically by serial number (`customer_code`),
 * falling back to alphabetical name order only when codes are missing or equal.
 */
export function compareCustomerSerial(
  a: { customer_code?: string | null; name?: string | null },
  b: { customer_code?: string | null; name?: string | null }
): number {
  const rawA = (a.customer_code ?? '').trim()
  const rawB = (b.customer_code ?? '').trim()

  const digitsA = rawA.replace(/\D+/g, '')
  const digitsB = rawB.replace(/\D+/g, '')
  const numA = digitsA ? Number.parseInt(digitsA, 10) : Number.NaN
  const numB = digitsB ? Number.parseInt(digitsB, 10) : Number.NaN

  const validA = Number.isFinite(numA)
  const validB = Number.isFinite(numB)

  if (validA && validB && numA !== numB) {
    return numA - numB
  }
  if (validA !== validB) {
    return validA ? -1 : 1
  }
  if (rawA !== rawB) {
    return rawA.localeCompare(rawB, undefined, { numeric: true, sensitivity: 'base' })
  }
  return (a.name ?? '').localeCompare(b.name ?? '', undefined, { sensitivity: 'base' })
}

export function sortCustomersBySerial<
  T extends { customer_code?: string | null; name?: string | null },
>(customers: readonly T[]): T[] {
  return [...customers].sort(compareCustomerSerial)
}
