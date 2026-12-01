import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { formatINR } from '../../lib/currency'
import { exportToCSV } from '../../lib/csv'
import { daysSinceDate, formatIndianDate } from '../../lib/date'
import type { EffectiveContractStatus } from '../../types/database'
import { StatusBadge, formatStatusLabel } from '../StatusBadge'
import type { DateRange, ReportsDataset } from './types'

interface AMCReportsProps {
  data: ReportsDataset
  dateRange: DateRange
}

type ExpiryClass = 'active' | 'expiring_30' | 'expiring_60' | 'expiring_90' | 'expired'
type SortKey = 'end_asc' | 'end_desc' | 'start_desc' | 'amount_desc' | 'customer_asc'

const STATUSES: EffectiveContractStatus[] = [
  'active',
  'expiring_soon',
  'expired',
  'renewed',
  'cancelled',
]
const PAGE_SIZE = 20

function inRange(dateStr: string, range: DateRange): boolean {
  if (range.from && dateStr < range.from) return false
  if (range.to && dateStr > range.to) return false
  return true
}

export function AMCReports({ data, dateRange }: AMCReportsProps) {
  const [search, setSearch] = useState('')
  const [customerFilter, setCustomerFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [expiryFilter, setExpiryFilter] = useState<'' | ExpiryClass>('')
  const [sortBy, setSortBy] = useState<SortKey>('end_asc')
  const [page, setPage] = useState(1)

  const classifiedContracts = useMemo(() => {
    return data.contracts.map((c) => {
      // daysRemaining = end_date - todayIST
      const daysRemaining = daysSinceDate(data.todayIST, c.end_date)
      let expiryClass: ExpiryClass = 'active'
      if (c.effective_status === 'expired' || daysRemaining < 0) {
        expiryClass = 'expired'
      } else if (c.status === 'active' && daysRemaining <= 30) {
        expiryClass = 'expiring_30'
      } else if (c.status === 'active' && daysRemaining <= 60) {
        expiryClass = 'expiring_60'
      } else if (c.status === 'active' && daysRemaining <= 90) {
        expiryClass = 'expiring_90'
      } else {
        expiryClass = 'active'
      }

      return {
        ...c,
        daysRemaining,
        expiryClass,
        customerName: data.customerMap.get(c.customer_id)?.name || '—',
      }
    })
  }, [data.contracts, data.todayIST, data.customerMap])

  const summary = useMemo(() => {
    const active = classifiedContracts.filter(
      (c) => c.effective_status === 'active' || c.effective_status === 'expiring_soon'
    )
    const expiringSoon = classifiedContracts.filter((c) => c.effective_status === 'expiring_soon')
    const expired = classifiedContracts.filter((c) => c.effective_status === 'expired')
    const startingInPeriod = classifiedContracts.filter((c) => inRange(c.start_date, dateRange))
    const endingInPeriod = classifiedContracts.filter((c) => inRange(c.end_date, dateRange))
    const nonCancelledValue =
      Math.round(
        classifiedContracts
          .filter((c) => c.status !== 'cancelled')
          .reduce((s, c) => s + Number(c.amount ?? 0), 0) * 100
      ) / 100

    const buckets: Record<ExpiryClass, number> = {
      active: classifiedContracts.filter((c) => c.status === 'active' && c.expiryClass === 'active')
        .length,
      expiring_30: classifiedContracts.filter((c) => c.expiryClass === 'expiring_30').length,
      expiring_60: classifiedContracts.filter((c) => c.expiryClass === 'expiring_60').length,
      expiring_90: classifiedContracts.filter((c) => c.expiryClass === 'expiring_90').length,
      expired: classifiedContracts.filter((c) => c.expiryClass === 'expired').length,
    }

    return {
      total: classifiedContracts.length,
      activeCount: active.length,
      expiringSoonCount: expiringSoon.length,
      expiredCount: expired.length,
      startingInPeriodCount: startingInPeriod.length,
      endingInPeriodCount: endingInPeriod.length,
      totalValue: nonCancelledValue,
      buckets,
    }
  }, [classifiedContracts, dateRange])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const hasRange = Boolean(dateRange.from || dateRange.to)

    const list = classifiedContracts.filter((c) => {
      // When a date range is selected, include contracts starting or ending in that period
      if (hasRange && !inRange(c.start_date, dateRange) && !inRange(c.end_date, dateRange)) {
        return false
      }
      if (customerFilter && c.customer_id !== customerFilter) return false
      if (statusFilter && c.effective_status !== statusFilter) return false
      if (expiryFilter && c.expiryClass !== expiryFilter) return false
      if (q) {
        const gen = data.generatorMap.get(c.generator_id)
        const fields = [c.contract_no, c.customerName, gen?.manufacturer, gen?.model, gen?.serial_number]
        if (!fields.some((f) => f && f.toLowerCase().includes(q))) return false
      }
      return true
    })

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case 'end_desc':
          return b.end_date.localeCompare(a.end_date)
        case 'start_desc':
          return b.start_date.localeCompare(a.start_date)
        case 'amount_desc':
          return Number(b.amount) - Number(a.amount)
        case 'customer_asc':
          return a.customerName.localeCompare(b.customerName)
        case 'end_asc':
        default:
          return a.end_date.localeCompare(b.end_date)
      }
    })
  }, [
    classifiedContracts,
    dateRange,
    customerFilter,
    statusFilter,
    expiryFilter,
    search,
    sortBy,
    data.generatorMap,
  ])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const paged = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

  function handleExportCSV() {
    exportToCSV(
      `amc-contracts-report-${data.todayIST}.csv`,
      [
        'Contract No',
        'Customer',
        'Generator',
        'Start Date',
        'End Date',
        'Planned Visits',
        'Amount (INR)',
        'Effective Status',
        'Days Until Expiry',
      ],
      filtered.map((c) => {
        const gen = data.generatorMap.get(c.generator_id)
        return [
          c.contract_no,
          c.customerName,
          gen ? [gen.manufacturer, gen.model, gen.kva ? `${gen.kva} kVA` : null].filter(Boolean).join(' ') : '',
          formatIndianDate(c.start_date),
          formatIndianDate(c.end_date),
          c.visits_count,
          Number(c.amount).toFixed(2),
          c.effective_status,
          c.daysRemaining,
        ]
      })
    )
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Total AMC Contracts
          </p>
          <p className="mt-1 text-2xl font-semibold text-slate-900">{summary.total}</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Active (Incl. Expiring Soon)
          </p>
          <p className="mt-1 text-2xl font-semibold text-emerald-700">{summary.activeCount}</p>
          <p className="text-xs text-amber-700">{summary.expiringSoonCount} expiring soon</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Expired Contracts
          </p>
          <p className="mt-1 text-2xl font-semibold text-red-700">{summary.expiredCount}</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Total AMC Value (Non-Cancelled)
          </p>
          <p className="mt-1 text-2xl font-semibold text-slate-900">
            ₹ {formatINR(summary.totalValue)}
          </p>
          <p className="text-xs text-slate-500">
            Period: {summary.startingInPeriodCount} starting · {summary.endingInPeriodCount} ending
          </p>
        </div>
      </div>

      {/* Expiry Classification */}
      <section className="space-y-2">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
          Expiry Classification
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {(
            [
              { key: 'active', label: 'Active (>90d)', count: summary.buckets.active },
              { key: 'expiring_30', label: 'Expiring ≤ 30d', count: summary.buckets.expiring_30 },
              { key: 'expiring_60', label: 'Expiring 31–60d', count: summary.buckets.expiring_60 },
              { key: 'expiring_90', label: 'Expiring 61–90d', count: summary.buckets.expiring_90 },
              { key: 'expired', label: 'Expired', count: summary.buckets.expired },
            ] as { key: ExpiryClass; label: string; count: number }[]
          ).map((b) => (
            <button
              key={b.key}
              type="button"
              onClick={() => {
                setExpiryFilter((prev) => (prev === b.key ? '' : b.key))
                setPage(1)
              }}
              className={`text-left rounded-lg border p-3.5 cursor-pointer ${
                expiryFilter === b.key
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <p
                className={`text-xs font-medium ${
                  expiryFilter === b.key ? 'text-slate-300' : 'text-slate-500'
                }`}
              >
                {b.label}
              </p>
              <p className="mt-1 text-xl font-semibold">{b.count}</p>
            </button>
          ))}
        </div>
      </section>

      {/* Filters & Export */}
      <div className="no-print rounded-lg border border-slate-200 bg-white p-4 flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value)
            setPage(1)
          }}
          placeholder="Search contract no, customer, generator..."
          className="flex-1 min-w-52 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
        />

        <select
          value={customerFilter}
          onChange={(e) => {
            setCustomerFilter(e.target.value)
            setPage(1)
          }}
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
        >
          <option value="">All Customers</option>
          {data.customers.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value)
            setPage(1)
          }}
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
        >
          <option value="">All Statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {formatStatusLabel(s)}
            </option>
          ))}
        </select>

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortKey)}
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
        >
          <option value="end_asc">End Date (Soonest)</option>
          <option value="end_desc">End Date (Latest)</option>
          <option value="start_desc">Start Date (Newest)</option>
          <option value="amount_desc">Amount (High-Low)</option>
          <option value="customer_asc">Customer (A-Z)</option>
        </select>

        <button
          type="button"
          onClick={handleExportCSV}
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          Export CSV
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
          No AMC contracts match the selected criteria.
        </div>
      ) : (
        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Contract No</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Generator</th>
                  <th className="px-4 py-3">Start Date</th>
                  <th className="px-4 py-3">End Date</th>
                  <th className="px-4 py-3 text-right">Visits</th>
                  <th className="px-4 py-3 text-right">Amount (INR)</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {paged.map((c) => {
                  const gen = data.generatorMap.get(c.generator_id)
                  return (
                    <tr key={c.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">
                        <Link
                          to={`/admin/contracts/${c.id}`}
                          className="underline decoration-slate-300 hover:decoration-slate-900"
                        >
                          {c.contract_no}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        <Link to={`/admin/customers/${c.customer_id}`} className="hover:underline">
                          {c.customerName}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {gen
                          ? [gen.manufacturer, gen.model, gen.kva ? `${gen.kva} kVA` : null]
                              .filter(Boolean)
                              .join(' · ') || '—'
                          : '—'}
                      </td>
                      <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                        {formatIndianDate(c.start_date)}
                      </td>
                      <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                        {formatIndianDate(c.end_date)}
                      </td>
                      <td className="px-4 py-3 text-right text-slate-700">{c.visits_count}</td>
                      <td className="px-4 py-3 text-right font-medium text-slate-900 whitespace-nowrap">
                        ₹ {formatINR(c.amount)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <StatusBadge status={c.effective_status} />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {totalPages > 1 && (
            <div className="no-print border-t border-slate-200 px-4 py-3 flex items-center justify-between text-xs text-slate-600">
              <span>
                Page {safePage} of {totalPages} ({filtered.length} contracts)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1 disabled:opacity-50 cursor-pointer"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1 disabled:opacity-50 cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
