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

export function formatTimestampIST(ts: string | null | undefined): string {
  if (!ts) return '—'
  const date = new Date(ts)
  if (Number.isNaN(date.getTime())) return ts
  return date.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })
}
