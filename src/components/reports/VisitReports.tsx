import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { exportToCSV } from '../../lib/csv'
import { formatIndianDate } from '../../lib/date'
import { formatWorkerDisplayName } from '../../lib/nonAmcVisits'
import type { EffectiveVisitStatus } from '../../types/database'
import { StatusBadge, formatStatusLabel } from '../StatusBadge'
import type { DateRange, ReportsDataset } from './types'

interface VisitReportsProps {
  data: ReportsDataset
  dateRange: DateRange
}

const VISIT_STATUSES: EffectiveVisitStatus[] = [
  'overdue',
  'scheduled',
  'assigned',
  'in_progress',
  'pending',
  'completed',
]
const PAGE_SIZE = 20

function inRange(dateStr: string, range: DateRange): boolean {
  if (range.from && dateStr < range.from) return false
  if (range.to && dateStr > range.to) return false
  return true
}

export function VisitReports({ data, dateRange }: VisitReportsProps) {
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [customerFilter, setCustomerFilter] = useState('')
  const [workerFilter, setWorkerFilter] = useState('')
  const [contractFilter, setContractFilter] = useState('')
  const [page, setPage] = useState(1)

  const workers = useMemo(
    () => data.profiles.filter((p) => p.role === 'worker'),
    [data.profiles]
  )

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return data.visits.filter((v) => {
      if (!inRange(v.scheduled_date, dateRange)) return false
      if (statusFilter && v.effective_status !== statusFilter) return false
      const contract = data.contractMap.get(v.contract_id)
      if (customerFilter && contract?.customer_id !== customerFilter) return false
      if (contractFilter && v.contract_id !== contractFilter) return false
      if (workerFilter === '__unassigned__' && v.worker_id !== null) return false
      if (workerFilter && workerFilter !== '__unassigned__' && v.worker_id !== workerFilter) {
        return false
      }
      if (q) {
        const cust = contract ? data.customerMap.get(contract.customer_id) : undefined
        const gen = contract ? data.generatorMap.get(contract.generator_id) : undefined
        const worker = v.worker_id ? data.profileMap.get(v.worker_id) : undefined
        const fields = [
          `visit #${v.visit_no}`,
          contract?.contract_no,
          cust?.name,
          gen?.manufacturer,
          gen?.model,
          gen?.serial_number,
          worker?.full_name,
        ]
        if (!fields.some((f) => f && f.toLowerCase().includes(q))) return false
      }
      return true
    })
  }, [
    data,
    dateRange,
    statusFilter,
    customerFilter,
    contractFilter,
    workerFilter,
    search,
  ])

  const summary = useMemo(() => {
    const byCustomer = new Map<string, { id: string; name: string; count: number }>()
    const byGenerator = new Map<string, { label: string; count: number }>()

    for (const v of filtered) {
      const c = data.contractMap.get(v.contract_id)
      if (!c) continue
      const cust = data.customerMap.get(c.customer_id)
      if (cust) {
        const prev = byCustomer.get(cust.id) ?? { id: cust.id, name: cust.name, count: 0 }
        prev.count += 1
        byCustomer.set(cust.id, prev)
      }
      const gen = data.generatorMap.get(c.generator_id)
      if (gen) {
        const label =
          [gen.manufacturer, gen.model, gen.serial_number].filter(Boolean).join(' · ') || gen.id
        const prev = byGenerator.get(gen.id) ?? { label, count: 0 }
        prev.count += 1
        byGenerator.set(gen.id, prev)
      }
    }

    return {
      total: filtered.length,
      completed: filtered.filter((v) => v.effective_status === 'completed').length,
      pending: filtered.filter((v) => v.effective_status === 'pending').length,
      inProgress: filtered.filter((v) => v.effective_status === 'in_progress').length,
      overdue: filtered.filter((v) => v.effective_status === 'overdue').length,
      scheduledOrAssigned: filtered.filter(
        (v) => v.effective_status === 'scheduled' || v.effective_status === 'assigned'
      ).length,
      topCustomers: Array.from(byCustomer.values())
        .sort((a, b) => b.count - a.count)
        .slice(0, 5),
      topGenerators: Array.from(byGenerator.values())
        .sort((a, b) => b.count - a.count)
        .slice(0, 5),
    }
  }, [filtered, data.contractMap, data.customerMap, data.generatorMap])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const paged = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

  function handleExportCSV() {
    exportToCSV(
      `service-visits-report-${data.todayIST}.csv`,
      [
        'Visit No',
        'Scheduled Date',
        'Contract No',
        'Customer',
        'Generator',
        'Assigned Worker',
        'Effective Status',
      ],
      filtered.map((v) => {
        const c = data.contractMap.get(v.contract_id)
        const cust = c ? data.customerMap.get(c.customer_id) : undefined
        const gen = c ? data.generatorMap.get(c.generator_id) : undefined
        const worker = v.worker_id ? data.profileMap.get(v.worker_id) : undefined
        return [
          v.visit_no,
          formatIndianDate(v.scheduled_date),
          c?.contract_no || '',
          cust?.name || '',
          gen ? [gen.manufacturer, gen.model, gen.serial_number].filter(Boolean).join(' ') : '',
          formatWorkerDisplayName(worker),
          v.effective_status,
        ]
      })
    )
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Total Visits</p>
          <p className="mt-1 text-2xl font-semibold text-slate-900">{summary.total}</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Completed</p>
          <p className="mt-1 text-2xl font-semibold text-emerald-700">{summary.completed}</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">In Progress</p>
          <p className="mt-1 text-2xl font-semibold text-indigo-700">{summary.inProgress}</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Pending</p>
          <p className="mt-1 text-2xl font-semibold text-amber-700">{summary.pending}</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Overdue</p>
          <p className="mt-1 text-2xl font-semibold text-red-700">{summary.overdue}</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Scheduled/Asgn
          </p>
          <p className="mt-1 text-2xl font-semibold text-slate-700">
            {summary.scheduledOrAssigned}
          </p>
        </div>
      </div>

      {/* Customer-wise & Generator-wise Breakdown */}
      {(summary.topCustomers.length > 0 || summary.topGenerators.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <h3 className="text-sm font-semibold text-slate-900 mb-2">
              Top Customers by Visits (Filtered)
            </h3>
            <ul className="divide-y divide-slate-100 text-sm">
              {summary.topCustomers.map((c) => (
                <li key={c.id} className="py-1.5 flex items-center justify-between">
                  <Link to={`/admin/customers/${c.id}`} className="text-slate-800 hover:underline">
                    {c.name}
                  </Link>
                  <span className="font-semibold text-slate-900">{c.count}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <h3 className="text-sm font-semibold text-slate-900 mb-2">
              Top Generators by Visits (Filtered)
            </h3>
            <ul className="divide-y divide-slate-100 text-sm">
              {summary.topGenerators.map((g, idx) => (
                <li key={idx} className="py-1.5 flex items-center justify-between gap-2">
                  <span className="text-slate-800 truncate">{g.label}</span>
                  <span className="font-semibold text-slate-900 shrink-0">{g.count}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="no-print rounded-lg border border-slate-200 bg-white p-4 flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value)
            setPage(1)
          }}
          placeholder="Search customer, contract, generator, worker..."
          className="flex-1 min-w-48 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
        />

        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value)
            setPage(1)
          }}
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
        >
          <option value="">All Statuses</option>
          {VISIT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {formatStatusLabel(s)}
            </option>
          ))}
        </select>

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
          value={contractFilter}
          onChange={(e) => {
            setContractFilter(e.target.value)
            setPage(1)
          }}
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
        >
          <option value="">All Contracts</option>
          {data.contracts.map((c) => (
            <option key={c.id} value={c.id}>
              {c.contract_no}
            </option>
          ))}
        </select>

        <select
          value={workerFilter}
          onChange={(e) => {
            setWorkerFilter(e.target.value)
            setPage(1)
          }}
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
        >
          <option value="">All Workers</option>
          <option value="__unassigned__">Unassigned</option>
          {workers.map((w) => (
            <option key={w.id} value={w.id}>
              {formatWorkerDisplayName(w)}
            </option>
          ))}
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
          No service visits match the selected date range and filters.
        </div>
      ) : (
        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Visit #</th>
                  <th className="px-4 py-3">Scheduled Date</th>
                  <th className="px-4 py-3">Contract</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Generator</th>
                  <th className="px-4 py-3">Assigned Worker</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {paged.map((v) => {
                  const c = data.contractMap.get(v.contract_id)
                  const cust = c ? data.customerMap.get(c.customer_id) : undefined
                  const gen = c ? data.generatorMap.get(c.generator_id) : undefined
                  const worker = v.worker_id ? data.profileMap.get(v.worker_id) : undefined
                  return (
                    <tr key={v.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">
                        <Link
                          to={`/admin/visits/${v.id}`}
                          className="underline decoration-slate-300 hover:decoration-slate-900"
                        >
                          Visit #{v.visit_no}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                        {formatIndianDate(v.scheduled_date)}
                      </td>
                      <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                        {c ? (
                          <Link to={`/admin/contracts/${c.id}`} className="hover:underline">
                            {c.contract_no}
                          </Link>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {cust ? (
                          <Link to={`/admin/customers/${cust.id}`} className="hover:underline">
                            {cust.name}
                          </Link>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {gen ? [gen.manufacturer, gen.model].filter(Boolean).join(' ') : '—'}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {formatWorkerDisplayName(worker)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <StatusBadge status={v.effective_status} />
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
                Page {safePage} of {totalPages} ({filtered.length} visits)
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
