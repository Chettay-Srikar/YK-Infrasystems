function parseYmd(ymd: string): { year: number; month: number; day: number } | null {
  const match = ymd.trim().match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!match) return null
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  }
}

function formatYmdUtc(date: Date): string {
  const y = date.getUTCFullYear()
  const m = String(date.getUTCMonth() + 1).padStart(2, '0')
  const d = String(date.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/**
 * Adds calendar months matching PostgreSQL `date + make_interval(months => n)`:
 * clamps to the last day of the target month (e.g. Jan 31 + 1 month -> Feb 28/29).
 */
function addCalendarMonths(startYmd: string, monthsToAdd: number): string {
  const parsed = parseYmd(startYmd)
  if (!parsed) return startYmd

  const totalMonths = parsed.year * 12 + (parsed.month - 1) + monthsToAdd
  const targetYear = Math.floor(totalMonths / 12)
  const targetMonthIndex = ((totalMonths % 12) + 12) % 12
  const maxDayInTargetMonth = new Date(Date.UTC(targetYear, targetMonthIndex + 1, 0)).getUTCDate()
  const clampedDay = Math.min(parsed.day, maxDayInTargetMonth)

  return formatYmdUtc(new Date(Date.UTC(targetYear, targetMonthIndex, clampedDay)))
}

function addDaysYmd(ymd: string, days: number): string {
  const ms = Date.parse(`${ymd.slice(0, 10)}T00:00:00Z`) + days * 24 * 60 * 60 * 1000
  return formatYmdUtc(new Date(ms))
}

function diffDaysYmd(startYmd: string, endYmd: string): number {
  const a = Date.parse(`${startYmd.slice(0, 10)}T00:00:00Z`)
  const b = Date.parse(`${endYmd.slice(0, 10)}T00:00:00Z`)
  return Math.round((b - a) / (24 * 60 * 60 * 1000))
}

/**
 * Computes evenly distributed AMC scheduled visit dates mirroring `public.generate_visits(p_contract)`.
 *
 * - Visit #1 is always on `startDate`.
 * - When the contract duration is a whole number of months divisible by `visitsCount`
 *   (e.g. 12m/6v = 2m, 12m/4v = 3m, 12m/3v = 4m, 12m/12v = 1m), steps cleanly by calendar months.
 * - Otherwise, distributes evenly across the contract's inclusive day span.
 * - All scheduled dates are clamped to stay within `[startDate, endDate]`.
 */
export function computeScheduledVisitDates(
  startDate: string,
  endDate: string,
  visitsCount: number
): string[] {
  const count = Math.floor(visitsCount)
  if (!startDate || !endDate || count <= 0) return []

  const start = startDate.slice(0, 10)
  const end = endDate.slice(0, 10)
  if (end <= start) return []

  const inclusiveDays = diffDaysYmd(start, end) + 1
  const approxMonths = Math.round(inclusiveDays / 30.4375)

  let useMonths = false
  let stepMonths = 0

  if (approxMonths > 0 && approxMonths % count === 0) {
    const expectedEnd = addCalendarMonths(start, approxMonths)
    const endPlusOne = addDaysYmd(end, 1)
    if (
      Math.abs(diffDaysYmd(endPlusOne, expectedEnd)) <= 2 ||
      Math.abs(diffDaysYmd(end, expectedEnd)) <= 2
    ) {
      useMonths = true
      stepMonths = approxMonths / count
    }
  }

  const dates: string[] = []
  for (let i = 0; i < count; i += 1) {
    let scheduled: string
    if (i === 0) {
      scheduled = start
    } else if (useMonths) {
      const candidate = addCalendarMonths(start, i * stepMonths)
      scheduled = candidate > end ? end : candidate
    } else {
      const offsetDays = Math.floor((i * inclusiveDays) / count)
      const candidate = addDaysYmd(start, offsetDays)
      scheduled = candidate > end ? end : candidate
    }
    dates.push(scheduled)
  }

  return dates
}
