import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { derivePaymentSummary, formatINR } from '../../lib/currency'
import { exportToCSV } from '../../lib/csv'
import type { ReportsDataset } from './types'

interface CustomerReportsProps {
  data: ReportsDataset
}

type SortKey = 'name_asc' | 'revenue_desc' | 'paid_desc' | 'outstanding_desc' | 'generators_desc'
type CustomerFilter = 'all' | 'active_amc' | 'no_active_amc' | 'has_outstanding'
const PAGE_SIZE = 20

export function CustomerReports({ data }: CustomerReportsProps) {
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<CustomerFilter>('all')
  const [sortBy, setSortBy] = useState<SortKey>('revenue_desc')
  const [page, setPage] = useState(1)

  const rows = useMemo(() => {
    const genCountByCust = new Map<string, number>()
    for (const g of data.generators) {
      genCountByCust.set(g.customer_id, (genCountByCust.get(g.customer_id) ?? 0) + 1)
    }

    const contractByCust = new Map<
      string,
      { total: number; active: number; value: number }
    >()
    for (const c of data.contracts) {
      const prev = contractByCust.get(c.customer_id) ?? { total: 0, active: 0, value: 0 }
      prev.total += 1
      if (c.effective_status === 'active' || c.effective_status === 'expiring_soon') {
        prev.active += 1
      }
      if (c.status !== 'cancelled') {
        prev.value = Math.round((prev.value + Number(c.amount ?? 0)) * 100) / 100
      }
      contractByCust.set(c.customer_id, prev)
    }

    const visitCountByCust = new Map<string, number>()
    for (const v of data.visits) {
      const contract = data.contractMap.get(v.contract_id)
      if (!contract) continue
      visitCountByCust.set(contract.customer_id, (visitCountByCust.get(contract.customer_id) ?? 0) + 1)
    }

    const repairByCust = new Map<
      string,
      { count: number; approvedRevenue: number; outstanding: number }
    >()
    for (const inv of data.invoices) {
      if (inv.status !== 'approved') continue
      const prev = repairByCust.get(inv.customer_id) ?? {
        count: 0,
        approvedRevenue: 0,
        outstanding: 0,
      }
      const { balanceDue } = derivePaymentSummary(
        inv.total,
        data.paymentsByInvoice.get(inv.id) ?? []
      )
      prev.count += 1
      prev.approvedRevenue =
        Math.round((prev.approvedRevenue + Number(inv.total ?? 0)) * 100) / 100
      prev.outstanding = Math.round((prev.outstanding + balanceDue) * 100) / 100
      repairByCust.set(inv.customer_id, prev)
    }

    const paidByCust = new Map<string, number>()
    for (const p of data.payments) {
      paidByCust.set(
        p.customer_id,
        Math.round(((paidByCust.get(p.customer_id) ?? 0) + Number(p.amount ?? 0)) * 100) / 100
      )
    }

    return data.customers.map((c) => {
      const contractStats = contractByCust.get(c.id) ?? { total: 0, active: 0, value: 0 }
      const repairStats = repairByCust.get(c.id) ?? {
        count: 0,
        approvedRevenue: 0,
        outstanding: 0,
      }
      const paid = paidByCust.get(c.id) ?? 0
      const totalRevenue =
        Math.round((contractStats.value + repairStats.approvedRevenue) * 100) / 100

      return {
        id: c.id,
        name: c.name,
        customerCode: c.customer_code || '—',
        generatorsCount: genCountByCust.get(c.id) ?? 0,
        contractsCount: contractStats.total,
        activeContractsCount: contractStats.active,
        amcValue: contractStats.value,
        visitsCount: visitCountByCust.get(c.id) ?? 0,
        repairInvoicesCount: repairStats.count,
        repairRevenue: repairStats.approvedRevenue,
        totalRevenue,
        paid,
        outstanding: repairStats.outstanding,
      }
    })
  }, [data])

  const summary = useMemo(() => {
    return {
      totalCustomers: rows.length,
      withActiveAmc: rows.filter((r) => r.activeContractsCount > 0).length,
      withoutActiveAmc: rows.filter((r) => r.activeContractsCount === 0).length,
      withRepairInvoices: rows.filter((r) => r.repairInvoicesCount > 0).length,
    }
  }, [rows])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = rows.filter((r) => {
      if (filter === 'active_amc' && r.activeContractsCount === 0) return false
      if (filter === 'no_active_amc' && r.activeContractsCount > 0) return false
      if (filter === 'has_outstanding' && r.outstanding <= 0) return false
      if (q && !r.name.toLowerCase().includes(q) && !r.customerCode.toLowerCase().includes(q)) {
        return false
      }
      return true
    })

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case 'name_asc':
          return a.name.localeCompare(b.name)
        case 'paid_desc':
          return b.paid - a.paid
        case 'outstanding_desc':
          return b.outstanding - a.outstanding
        case 'generators_desc':
          return b.generatorsCount - a.generatorsCount
        case 'revenue_desc':
        default:
          return b.totalRevenue - a.totalRevenue
      }
    })
  }, [rows, search, filter, sortBy])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const paged = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

  function handleExportCSV() {
    exportToCSV(
      `customer-analytics-${data.todayIST}.csv`,
      [
        'Customer',
        'Customer Code',
        'Generators',
        'AMC Contracts',
        'Service Visits',
        'Approved Repair Invoices',
        'AMC Value (INR)',
        'Repair Revenue (INR)',
        'Total Revenue (INR)',
        'Paid (INR)',
        'Outstanding (INR)',
      ],
      filtered.map((r) => [
        r.name,
        r.customerCode === '—' ? '' : r.customerCode,
        r.generatorsCount,
        r.contractsCount,
        r.visitsCount,
        r.repairInvoicesCount,
        r.amcValue.toFixed(2),
        r.repairRevenue.toFixed(2),
        r.totalRevenue.toFixed(2),
        r.paid.toFixed(2),
        r.outstanding.toFixed(2),
      ])
    )
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Total Customers
          </p>
          <p className="mt-1 text-2xl font-semibold text-slate-900">{summary.totalCustomers}</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            With Active AMC
          </p>
          <p className="mt-1 text-2xl font-semibold text-emerald-700">{summary.withActiveAmc}</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Without Active AMC
          </p>
          <p className="mt-1 text-2xl font-semibold text-slate-700">{summary.withoutActiveAmc}</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            With Approved Repairs
          </p>
          <p className="mt-1 text-2xl font-semibold text-slate-900">{summary.withRepairInvoices}</p>
        </div>
      </div>

      <div className="no-print rounded-lg border border-slate-200 bg-white p-4 flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value)
            setPage(1)
          }}
          placeholder="Search customer name or code..."
          className="flex-1 min-w-52 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
        />

        <select
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value as CustomerFilter)
            setPage(1)
          }}
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
        >
          <option value="all">All Customers</option>
          <option value="active_amc">With Active AMC</option>
          <option value="no_active_amc">Without Active AMC</option>
          <option value="has_outstanding">With Outstanding Balance</option>
        </select>

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortKey)}
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
        >
          <option value="revenue_desc">Total Revenue (High-Low)</option>
          <option value="paid_desc">Total Paid (High-Low)</option>
          <option value="outstanding_desc">Outstanding (High-Low)</option>
          <option value="generators_desc">Generators (High-Low)</option>
          <option value="name_asc">Customer Name (A-Z)</option>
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
          No customers match the selected filters.
        </div>
      ) : (
        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Customer Code</th>
                  <th className="px-4 py-3 text-right">Generators</th>
                  <th className="px-4 py-3 text-right">AMC Contracts</th>
                  <th className="px-4 py-3 text-right">Visits</th>
                  <th className="px-4 py-3 text-right">Repair Invoices</th>
                  <th className="px-4 py-3 text-right">Total Revenue</th>
                  <th className="px-4 py-3 text-right">Paid</th>
                  <th className="px-4 py-3 text-right">Outstanding</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {paged.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-900">
                      <Link
                        to={`/admin/customers/${r.id}`}
                        className="underline decoration-slate-300 hover:decoration-slate-900"
                      >
                        {r.name}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{r.customerCode}</td>
                    <td className="px-4 py-3 text-right text-slate-700">{r.generatorsCount}</td>
                    <td className="px-4 py-3 text-right text-slate-700">{r.contractsCount}</td>
                    <td className="px-4 py-3 text-right text-slate-700">{r.visitsCount}</td>
                    <td className="px-4 py-3 text-right text-slate-700">{r.repairInvoicesCount}</td>
                    <td className="px-4 py-3 text-right font-medium text-slate-900 whitespace-nowrap">
                      ₹ {formatINR(r.totalRevenue)}
                    </td>
                    <td className="px-4 py-3 text-right text-emerald-700 whitespace-nowrap">
                      ₹ {formatINR(r.paid)}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-amber-900 whitespace-nowrap">
                      ₹ {formatINR(r.outstanding)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {totalPages > 1 && (
            <div className="no-print border-t border-slate-200 px-4 py-3 flex items-center justify-between text-xs text-slate-600">
              <span>
                Page {safePage} of {totalPages} ({filtered.length} customers)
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
