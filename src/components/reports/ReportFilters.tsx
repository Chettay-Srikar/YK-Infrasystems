import { getDateRangePresetIST, type DatePreset } from '../../lib/date'
import type { DateRange } from './types'

interface ReportFiltersProps {
  dateRange: DateRange
  activePreset: DatePreset | 'custom'
  onPresetChange: (preset: DatePreset, range: DateRange) => void
  onDateRangeChange: (range: DateRange) => void
  onPrint: () => void
  onRefresh: () => void
  refreshing?: boolean
}

const PRESETS: { key: DatePreset; label: string }[] = [
  { key: 'this_month', label: 'This Month' },
  { key: 'last_month', label: 'Last Month' },
  { key: 'last_3_months', label: 'Last 3 Months' },
  { key: 'this_year', label: 'This Year' },
  { key: 'all_time', label: 'All Time' },
]

export function ReportFilters({
  dateRange,
  activePreset,
  onPresetChange,
  onDateRangeChange,
  onPrint,
  onRefresh,
  refreshing = false,
}: ReportFiltersProps) {
  return (
    <div className="no-print rounded-lg border border-slate-200 bg-white p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => onPresetChange(p.key, getDateRangePresetIST(p.key))}
              className={`rounded-md px-3 py-1.5 text-xs font-medium border cursor-pointer ${
                activePreset === p.key
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={refreshing}
            onClick={onRefresh}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            {refreshing ? 'Refreshing...' : 'Refresh Data'}
          </button>
          <button
            type="button"
            onClick={onPrint}
            className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer"
          >
            Print / Save PDF
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
        <div className="flex items-center gap-2">
          <label htmlFor="report_date_from">From:</label>
          <input
            id="report_date_from"
            type="date"
            value={dateRange.from}
            onChange={(e) => onDateRangeChange({ ...dateRange, from: e.target.value })}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="report_date_to">To:</label>
          <input
            id="report_date_to"
            type="date"
            value={dateRange.to}
            onChange={(e) => onDateRangeChange({ ...dateRange, to: e.target.value })}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
          />
        </div>
        <span className="text-slate-400">All dates evaluated in IST (Asia/Kolkata)</span>
      </div>
    </div>
  )
}
