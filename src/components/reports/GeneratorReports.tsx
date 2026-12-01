import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { formatINR } from '../../lib/currency'
import { exportToCSV } from '../../lib/csv'
import { formatIndianDate } from '../../lib/date'
import { StatusBadge } from '../StatusBadge'
import type { ReportsDataset } from './types'

interface GeneratorReportsProps {
  data: ReportsDataset
}

const PAGE_SIZE = 20

export function GeneratorReports({ data }: GeneratorReportsProps) {
  const [customerFilter, setCustomerFilter] = useState('')
  const [manufacturerFilter, setManufacturerFilter] = useState('')
  const [modelSearch, setModelSearch] = useState('')
  const [kvaFilter, setKvaFilter] = useState('')
  const [amcStatusFilter, setAmcStatusFilter] = useState('')
  const [page, setPage] = useState(1)

  const rows = useMemo(() => {
    // Latest non-cancelled contract per generator
    const latestContractByGen = new Map<string, (typeof data.contracts)[number]>()
    for (const c of data.contracts) {
      const existing = latestContractByGen.get(c.generator_id)
      if (!existing || c.end_date > existing.end_date) {
        latestContractByGen.set(c.generator_id, c)
      }
    }

    // Visit stats per generator via contract_id
    const visitStatsByGen = new Map<
      string,
      { total: number; completed: number; pending: number; lastServiceDate: string | null }
    >()
    for (const v of data.visits) {
      const contract = data.contractMap.get(v.contract_id)
      if (!contract) continue
      const prev = visitStatsByGen.get(contract.generator_id) ?? {
        total: 0,
        completed: 0,
        pending: 0,
        lastServiceDate: null,
      }
      prev.total += 1
      if (v.effective_status === 'completed') {
        prev.completed += 1
        const completedDate = v.completed_at ? v.completed_at.slice(0, 10) : v.scheduled_date
        if (!prev.lastServiceDate || completedDate > prev.lastServiceDate) {
          prev.lastServiceDate = completedDate
        }
      } else {
        prev.pending += 1
      }
      visitStatsByGen.set(contract.generator_id, prev)
    }

    // Approved repair invoice totals per generator
    const repairByGen = new Map<string, { approvedTotal: number; count: number }>()
    for (const inv of data.invoices) {
      if (!inv.generator_id || inv.status !== 'approved') continue
      const prev = repairByGen.get(inv.generator_id) ?? { approvedTotal: 0, count: 0 }
      prev.count += 1
      prev.approvedTotal = Math.round((prev.approvedTotal + Number(inv.total ?? 0)) * 100) / 100
      repairByGen.set(inv.generator_id, prev)
    }

    return data.generators.map((g) => {
      const cust = data.customerMap.get(g.customer_id)
      const latestContract = latestContractByGen.get(g.id)
      const vStats = visitStatsByGen.get(g.id) ?? {
        total: 0,
        completed: 0,
        pending: 0,
        lastServiceDate: null,
      }
      const rStats = repairByGen.get(g.id) ?? { approvedTotal: 0, count: 0 }

      return {
        ...g,
        customerName: cust?.name || '—',
        amcStatus: latestContract ? latestContract.effective_status : 'none',
        contractId: latestContract?.id ?? null,
        totalVisits: vStats.total,
        completedVisits: vStats.completed,
        pendingVisits: vStats.pending,
        lastServiceDate: vStats.lastServiceDate,
        approvedRepairTotal: rStats.approvedTotal,
        repairCount: rStats.count,
      }
    })
  }, [data])

  const manufacturers = useMemo(() => {
    const set = new Set<string>()
    for (const g of data.generators) if (g.manufacturer?.trim()) set.add(g.manufacturer.trim())
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }, [data.generators])

  const kvaOptions = useMemo(() => {
    const set = new Set<number>()
    for (const g of data.generators) if (g.kva !== null && g.kva !== undefined) set.add(Number(g.kva))
    return Array.from(set).sort((a, b) => a - b)
  }, [data.generators])

  const filtered = useMemo(() => {
    const q = modelSearch.trim().toLowerCase()
    return rows.filter((g) => {
      if (customerFilter && g.customer_id !== customerFilter) return false
      if (manufacturerFilter && (g.manufacturer?.trim() ?? '') !== manufacturerFilter) return false
      if (kvaFilter && String(g.kva ?? '') !== kvaFilter) return false
      if (amcStatusFilter && g.amcStatus !== amcStatusFilter) return false
      if (q) {
        const fields = [g.model, g.serial_number, g.manufacturer, g.customerName]
        if (!fields.some((f) => f && f.toLowerCase().includes(q))) return false
      }
      return true
    })
  }, [rows, customerFilter, manufacturerFilter, modelSearch, kvaFilter, amcStatusFilter])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const paged = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

  const summary = useMemo(() => {
    return {
      total: rows.length,
      underActiveAmc: rows.filter(
        (r) => r.amcStatus === 'active' || r.amcStatus === 'expiring_soon'
      ).length,
      totalVisits: rows.reduce((s, r) => s + r.totalVisits, 0),
      totalRepairRevenue:
        Math.round(rows.reduce((s, r) => s + r.approvedRepairTotal, 0) * 100) / 100,
    }
  }, [rows])

  function handleExportCSV() {
    exportToCSV(
      `generator-performance-${data.todayIST}.csv`,
      [
        'Customer',
        'Manufacturer',
        'Model',
        'Capacity (kVA)',
        'Serial Number',
        'Installation Date',
        'AMC Status',
        'Total Visits',
        'Completed Visits',
        'Pending Visits',
        'Approved Repair Value (INR)',
        'Last Service Date',
      ],
      filtered.map((g) => [
        g.customerName,
        g.manufacturer || '',
        g.model || '',
        g.kva ?? '',
        g.serial_number || '',
        formatIndianDate(g.installation_date),
        g.amcStatus,
        g.totalVisits,
        g.completedVisits,
        g.pendingVisits,
        g.approvedRepairTotal.toFixed(2),
        formatIndianDate(g.lastServiceDate),
      ])
    )
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Total Generators
          </p>
          <p className="mt-1 text-2xl font-semibold text-slate-900">{summary.total}</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Under Active AMC
          </p>
          <p className="mt-1 text-2xl font-semibold text-emerald-700">{summary.underActiveAmc}</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Total Service Visits
          </p>
          <p className="mt-1 text-2xl font-semibold text-slate-900">{summary.totalVisits}</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Approved Repair Value
          </p>
          <p className="mt-1 text-2xl font-semibold text-slate-900">
            ₹ {formatINR(summary.totalRepairRevenue)}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="no-print rounded-lg border border-slate-200 bg-white p-4 flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={modelSearch}
          onChange={(e) => {
            setModelSearch(e.target.value)
            setPage(1)
          }}
          placeholder="Search model, serial no, customer..."
          className="flex-1 min-w-44 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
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
          value={manufacturerFilter}
          onChange={(e) => {
            setManufacturerFilter(e.target.value)
            setPage(1)
          }}
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
        >
          <option value="">All Manufacturers</option>
          {manufacturers.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>

        <select
          value={kvaFilter}
          onChange={(e) => {
            setKvaFilter(e.target.value)
            setPage(1)
          }}
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
        >
          <option value="">All Capacities</option>
          {kvaOptions.map((k) => (
            <option key={k} value={String(k)}>
              {k} kVA
            </option>
          ))}
        </select>

        <select
          value={amcStatusFilter}
          onChange={(e) => {
            setAmcStatusFilter(e.target.value)
            setPage(1)
          }}
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
        >
          <option value="">All AMC Statuses</option>
          <option value="active">Active</option>
          <option value="expiring_soon">Expiring Soon</option>
          <option value="expired">Expired</option>
          <option value="none">No AMC</option>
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
          No generators match the selected filters.
        </div>
      ) : (
        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Manufacturer / Model</th>
                  <th className="px-4 py-3">kVA</th>
                  <th className="px-4 py-3">Serial No</th>
                  <th className="px-4 py-3">Installed</th>
                  <th className="px-4 py-3">AMC Status</th>
                  <th className="px-4 py-3 text-right">Visits (Comp / Pend)</th>
                  <th className="px-4 py-3 text-right">Repair Value</th>
                  <th className="px-4 py-3">Last Service</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {paged.map((g) => (
                  <tr key={g.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-900">
                      <Link
                        to={`/admin/customers/${g.customer_id}`}
                        className="underline decoration-slate-300 hover:decoration-slate-900"
                      >
                        {g.customerName}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-slate-800">
                      {[g.manufacturer, g.model].filter(Boolean).join(' ') || '—'}
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      {g.kva !== null && g.kva !== undefined ? `${g.kva} kVA` : '—'}
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      {g.serial_number || '—'}
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      {formatIndianDate(g.installation_date)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {g.amcStatus === 'none' ? (
                        <span className="text-xs text-slate-500">No AMC</span>
                      ) : g.contractId ? (
                        <Link to={`/admin/contracts/${g.contractId}`}>
                          <StatusBadge status={g.amcStatus} />
                        </Link>
                      ) : (
                        <StatusBadge status={g.amcStatus} />
                      )}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-700 whitespace-nowrap">
                      {g.totalVisits}{' '}
                      <span className="text-xs text-slate-500">
                        ({g.completedVisits} / {g.pendingVisits})
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-slate-900 whitespace-nowrap">
                      ₹ {formatINR(g.approvedRepairTotal)}
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      {formatIndianDate(g.lastServiceDate)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {totalPages > 1 && (
            <div className="no-print border-t border-slate-200 px-4 py-3 flex items-center justify-between text-xs text-slate-600">
              <span>
                Page {safePage} of {totalPages} ({filtered.length} generators)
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
