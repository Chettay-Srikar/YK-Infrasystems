import { Link } from 'react-router-dom'
import { formatINR } from '../../lib/currency'
import { daysSinceDate, formatIndianDate } from '../../lib/date'

export interface ContractComparisonSide {
  id?: string
  contractNo: string
  startDate: string
  endDate: string
  amount: number
  visitsCount: number
  terms: string[]
}

interface RenewalComparisonCardProps {
  title?: string
  previous: ContractComparisonSide
  next: ContractComparisonSide
}

function durationDays(start: string, end: string): number {
  if (!start || !end) return 0
  return Math.max(0, daysSinceDate(start, end) + 1)
}

function formatDuration(days: number): string {
  if (days <= 0) return '—'
  const approxMonths = Math.round((days / 30.4375) * 10) / 10
  return `${days} days (~${approxMonths} mo)`
}

export function RenewalComparisonCard({
  title = 'Renewal Comparison (Previous vs New)',
  previous,
  next,
}: RenewalComparisonCardProps) {
  const prevAmt = Number(previous.amount ?? 0)
  const nextAmt = Number(next.amount ?? 0)
  const diffAmt = Math.round((nextAmt - prevAmt) * 100) / 100
  const pctChange =
    prevAmt > 0 ? Math.round(((nextAmt - prevAmt) / prevAmt) * 1000) / 10 : null

  const prevDays = durationDays(previous.startDate, previous.endDate)
  const nextDays = durationDays(next.startDate, next.endDate)
  const visitsDelta = next.visitsCount - previous.visitsCount

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-semibold text-slate-900">{title}</h3>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span
            className={`inline-flex items-center rounded-md border px-2 py-0.5 font-semibold ${
              diffAmt > 0
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : diffAmt < 0
                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                  : 'bg-slate-100 text-slate-700 border-slate-200'
            }`}
          >
            {diffAmt > 0 ? '+' : diffAmt < 0 ? '-' : ''}₹ {formatINR(Math.abs(diffAmt))}
            {pctChange !== null
              ? ` (${pctChange > 0 ? '+' : ''}${pctChange}%)`
              : ' (N/A % — prev ₹0)'}
          </span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-3 py-2">Metric</th>
              <th className="px-3 py-2">
                Previous ({previous.id ? (
                  <Link to={`/admin/contracts/${previous.id}`} className="underline">
                    {previous.contractNo}
                  </Link>
                ) : (
                  previous.contractNo
                )})
              </th>
              <th className="px-3 py-2">
                New ({next.id ? (
                  <Link to={`/admin/contracts/${next.id}`} className="underline">
                    {next.contractNo}
                  </Link>
                ) : (
                  next.contractNo
                )})
              </th>
              <th className="px-3 py-2">Change</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            <tr>
              <td className="px-3 py-2 font-medium text-slate-700">AMC Amount</td>
              <td className="px-3 py-2 text-slate-800 whitespace-nowrap">₹ {formatINR(prevAmt)}</td>
              <td className="px-3 py-2 font-semibold text-slate-900 whitespace-nowrap">
                ₹ {formatINR(nextAmt)}
              </td>
              <td className="px-3 py-2 text-xs text-slate-700 whitespace-nowrap">
                {diffAmt === 0
                  ? 'No change'
                  : `${diffAmt > 0 ? '+' : '-'}₹ ${formatINR(Math.abs(diffAmt))}${
                      pctChange !== null ? ` (${pctChange > 0 ? '+' : ''}${pctChange}%)` : ''
                    }`}
              </td>
            </tr>
            <tr>
              <td className="px-3 py-2 font-medium text-slate-700">Contract Period</td>
              <td className="px-3 py-2 text-slate-800 whitespace-nowrap">
                {formatIndianDate(previous.startDate)} – {formatIndianDate(previous.endDate)}
              </td>
              <td className="px-3 py-2 text-slate-900 whitespace-nowrap">
                {formatIndianDate(next.startDate)} – {formatIndianDate(next.endDate)}
              </td>
              <td className="px-3 py-2 text-xs text-slate-600">
                {formatDuration(prevDays)} → {formatDuration(nextDays)}
              </td>
            </tr>
            <tr>
              <td className="px-3 py-2 font-medium text-slate-700">Planned Visits</td>
              <td className="px-3 py-2 text-slate-800">{previous.visitsCount}</td>
              <td className="px-3 py-2 font-semibold text-slate-900">{next.visitsCount}</td>
              <td className="px-3 py-2 text-xs text-slate-700">
                {visitsDelta === 0
                  ? 'Same'
                  : `${visitsDelta > 0 ? '+' : ''}${visitsDelta} visits`}
              </td>
            </tr>
            <tr>
              <td className="px-3 py-2 font-medium text-slate-700">Terms Count</td>
              <td className="px-3 py-2 text-slate-800">{previous.terms.length} terms</td>
              <td className="px-3 py-2 text-slate-900">{next.terms.length} terms</td>
              <td className="px-3 py-2 text-xs text-slate-600">
                {previous.terms.join('|') === next.terms.join('|') ? 'Unchanged' : 'Updated'}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  )
}
