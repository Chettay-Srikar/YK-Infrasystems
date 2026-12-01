/**
 * Returns today's date in YYYY-MM-DD format using Asia/Kolkata (IST),
 * matching the PostgreSQL today_ist() function used in v_visits and v_contracts.
 */
export function getTodayIST(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

export function toISTDateString(ts: string): string {
  const date = new Date(ts)
  if (Number.isNaN(date.getTime())) return ts.slice(0, 10)
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

export function getCurrentMonthIST(): string {
  return getTodayIST().slice(0, 7)
}

export function getLastNMonthsIST(count: number): string[] {
  const [yearStr, monthStr] = getTodayIST().split('-')
  const baseYear = Number(yearStr)
  const baseMonth = Number(monthStr) - 1 // 0-indexed
  const months: string[] = []
  for (let offset = count - 1; offset >= 0; offset -= 1) {
    const d = new Date(Date.UTC(baseYear, baseMonth - offset, 1))
    const y = d.getUTCFullYear()
    const m = String(d.getUTCMonth() + 1).padStart(2, '0')
    months.push(`${y}-${m}`)
  }
  return months
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function formatMonthLabel(yyyyMm: string): string {
  const [y, m] = yyyyMm.split('-')
  const idx = Number(m) - 1
  if (idx < 0 || idx > 11 || !y) return yyyyMm
  return `${SHORT_MONTHS[idx]} ${y.slice(-2)}`
}

export function daysSinceDate(fromYyyyMmDd: string, toYyyyMmDd: string): number {
  const a = Date.parse(`${fromYyyyMmDd}T00:00:00Z`)
  const b = Date.parse(`${toYyyyMmDd}T00:00:00Z`)
  if (Number.isNaN(a) || Number.isNaN(b)) return 0
  return Math.floor((b - a) / (1000 * 60 * 60 * 24))
}

export function addDaysYmd(yyyyMmDd: string, days: number): string {
  const ms = Date.parse(`${yyyyMmDd}T00:00:00Z`)
  if (Number.isNaN(ms)) return yyyyMmDd
  const d = new Date(ms + days * 24 * 60 * 60 * 1000)
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(
    d.getUTCDate()
  ).padStart(2, '0')}`
}

export function formatTimestampIST(ts: string | null | undefined): string {
  if (!ts) return '—'
  const date = new Date(ts)
  if (Number.isNaN(date.getTime())) return ts
  return date.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })
}

export function formatIndianDate(yyyyMmDd: string | null | undefined): string {
  if (!yyyyMmDd) return '—'
  const parts = yyyyMmDd.slice(0, 10).split('-')
  if (parts.length !== 3) return yyyyMmDd
  return `${parts[2]}/${parts[1]}/${parts[0]}`
}

export type DatePreset = 'this_month' | 'last_month' | 'last_3_months' | 'this_year' | 'all_time'

export function getDateRangePresetIST(preset: DatePreset): { from: string; to: string } {
  const today = getTodayIST()
  const [yStr, mStr] = today.split('-')
  const year = Number(yStr)
  const month = Number(mStr) // 1..12

  if (preset === 'all_time') {
    return { from: '', to: '' }
  }

  if (preset === 'this_month') {
    return { from: `${yStr}-${mStr}-01`, to: today }
  }

  if (preset === 'last_month') {
    const start = new Date(Date.UTC(year, month - 2, 1))
    const end = new Date(Date.UTC(year, month - 1, 0))
    const fmt = (d: Date) =>
      `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`
    return { from: fmt(start), to: fmt(end) }
  }

  if (preset === 'last_3_months') {
    const start = new Date(Date.UTC(year, month - 3, 1))
    const from = `${start.getUTCFullYear()}-${String(start.getUTCMonth() + 1).padStart(2, '0')}-01`
    return { from, to: today }
  }

  // this_year (calendar year in IST)
  return { from: `${yStr}-01-01`, to: today }
}
