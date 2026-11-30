import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import type {
  AmcContractView,
  Customer,
  EffectiveVisitStatus,
  Generator,
  Profile,
  VisitView,
} from '../../types/database'
import { StatusBadge, formatStatusLabel } from '../../components/StatusBadge'

const EFFECTIVE_VISIT_STATUSES: EffectiveVisitStatus[] = [
  'overdue',
  'scheduled',
  'assigned',
  'in_progress',
  'pending',
  'completed',
]

export function VisitsPage() {
  const [visits, setVisits] = useState<VisitView[]>([])
  const [contracts, setContracts] = useState<AmcContractView[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [generators, setGenerators] = useState<Generator[]>([])
  const [workers, setWorkers] = useState<Profile[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [customerFilter, setCustomerFilter] = useState('')
  const [contractFilter, setContractFilter] = useState('')
  const [workerFilter, setWorkerFilter] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')

  const fetchData = useCallback(async () => {
    setLoading(true)
    setError(null)

    const [visitsRes, contractsRes, customersRes, generatorsRes, workersRes] = await Promise.all([
      supabase
        .from('v_visits')
        .select('*')
        .order('scheduled_date', { ascending: true })
        .order('visit_no', { ascending: true }),
      supabase.from('v_contracts').select('*').order('contract_no', { ascending: true }),
      supabase.from('customers').select('id, name, customer_code').order('name', { ascending: true }),
      supabase
        .from('generators')
        .select('id, customer_id, manufacturer, model, kva, serial_number, installation_date'),
      supabase
        .from('profiles')
        .select('id, full_name, phone, role, is_active')
        .eq('role', 'worker')
        .order('full_name', { ascending: true }),
    ])

    if (
      visitsRes.error ||
      contractsRes.error ||
      customersRes.error ||
      generatorsRes.error ||
      workersRes.error
    ) {
      setError(
        visitsRes.error?.message ||
          contractsRes.error?.message ||
          customersRes.error?.message ||
          generatorsRes.error?.message ||
          workersRes.error?.message ||
          'Failed to load visits.'
      )
      setVisits([])
    } else {
      setVisits((visitsRes.data ?? []) as VisitView[])
      setContracts((contractsRes.data ?? []) as AmcContractView[])
      setCustomers((customersRes.data ?? []) as Customer[])
      setGenerators((generatorsRes.data ?? []) as Generator[])
      setWorkers((workersRes.data ?? []) as Profile[])
    }

    setLoading(false)
  }, [])

  useEffect(() => {
    void fetchData()
  }, [fetchData])

  const contractMap = useMemo(() => {
    const map = new Map<string, AmcContractView>()
    for (const c of contracts) map.set(c.id, c)
    return map
  }, [contracts])

  const customerMap = useMemo(() => {
    const map = new Map<string, Customer>()
    for (const c of customers) map.set(c.id, c)
    return map
  }, [customers])

  const generatorMap = useMemo(() => {
    const map = new Map<string, Generator>()
    for (const g of generators) map.set(g.id, g)
    return map
  }, [generators])

  const workerMap = useMemo(() => {
    const map = new Map<string, Profile>()
    for (const w of workers) map.set(w.id, w)
    return map
  }, [workers])

  const filteredVisits = useMemo(() => {
    const q = search.trim().toLowerCase()

    return visits.filter((v) => {
      const contract = contractMap.get(v.contract_id)
      const cust = contract ? customerMap.get(contract.customer_id) : undefined
      const gen = contract ? generatorMap.get(contract.generator_id) : undefined
      const worker = v.worker_id ? workerMap.get(v.worker_id) : undefined

      if (statusFilter && v.effective_status !== statusFilter) return false
      if (customerFilter && contract?.customer_id !== customerFilter) return false
      if (contractFilter && v.contract_id !== contractFilter) return false
      if (workerFilter === '__unassigned__' && v.worker_id !== null) return false
      if (workerFilter && workerFilter !== '__unassigned__' && v.worker_id !== workerFilter) {
        return false
      }
      if (dateFrom && v.scheduled_date < dateFrom) return false
      if (dateTo && v.scheduled_date > dateTo) return false

      if (q) {
        const fields = [
          `visit #${v.visit_no}`,
          String(v.visit_no),
          v.scheduled_date,
          v.effective_status,
          contract?.contract_no,
          cust?.name,
          cust?.customer_code,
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
    visits,
    search,
    statusFilter,
    customerFilter,
    contractFilter,
    workerFilter,
    dateFrom,
    dateTo,
    contractMap,
    customerMap,
    generatorMap,
    workerMap,
  ])

  const hasActiveFilters = Boolean(
    search || statusFilter || customerFilter || contractFilter || workerFilter || dateFrom || dateTo
  )

  function clearFilters() {
    setSearch('')
    setStatusFilter('')
    setCustomerFilter('')
    setContractFilter('')
    setWorkerFilter('')
    setDateFrom('')
    setDateTo('')
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold text-slate-900">Visits</h2>
        <p className="text-sm text-slate-600">
          Scheduled maintenance visits and live status from the database
        </p>
      </div>

      {/* Search & Filters */}
      <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search contract, customer, generator, worker..."
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
          />

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
          >
            <option value="">All Statuses</option>
            {EFFECTIVE_VISIT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {formatStatusLabel(s)}
              </option>
            ))}
          </select>

          <select
            value={customerFilter}
            onChange={(e) => setCustomerFilter(e.target.value)}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
          >
            <option value="">All Customers</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={contractFilter}
            onChange={(e) => setContractFilter(e.target.value)}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
          >
            <option value="">All Contracts</option>
            {contracts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.contract_no}
              </option>
            ))}
          </select>

          <select
            value={workerFilter}
            onChange={(e) => setWorkerFilter(e.target.value)}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
          >
            <option value="">All Workers</option>
            <option value="__unassigned__">Unassigned</option>
            {workers.map((w) => (
              <option key={w.id} value={w.id}>
                {w.full_name || w.phone || w.id}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <label htmlFor="visit_from">Date from:</label>
            <input
              id="visit_from"
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <label htmlFor="visit_to">to:</label>
            <input
              id="visit_to"
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
            />
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="ml-auto text-xs font-medium text-slate-600 hover:text-slate-900 underline cursor-pointer"
            >
              Clear filters
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">Loading visits...</p>
        </div>
      ) : error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 flex items-center justify-between gap-4">
          <p className="text-sm text-red-700">Failed to load visits: {error}</p>
          <button
            type="button"
            onClick={() => void fetchData()}
            className="rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : visits.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">
            No visits found. Generate visits from an AMC Contract detail page.
          </p>
        </div>
      ) : filteredVisits.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">No visits match the selected filters.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Visit #</th>
                <th className="px-4 py-3">Scheduled Date</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Generator</th>
                <th className="px-4 py-3">Contract</th>
                <th className="px-4 py-3">Assigned Worker</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredVisits.map((visit) => {
                const contract = contractMap.get(visit.contract_id)
                const cust = contract ? customerMap.get(contract.customer_id) : undefined
                const gen = contract ? generatorMap.get(contract.generator_id) : undefined
                const worker = visit.worker_id ? workerMap.get(visit.worker_id) : undefined
                const genLabel = gen
                  ? [gen.manufacturer, gen.model, gen.kva ? `${gen.kva} kVA` : null]
                      .filter(Boolean)
                      .join(' · ')
                  : '—'

                return (
                  <tr key={visit.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">
                      <Link
                        to={`/admin/visits/${visit.id}`}
                        className="underline decoration-slate-300 hover:decoration-slate-900"
                      >
                        Visit #{visit.visit_no}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      {visit.scheduled_date}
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
                    <td className="px-4 py-3 text-slate-700">{genLabel || '—'}</td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      {contract ? (
                        <Link to={`/admin/contracts/${contract.id}`} className="hover:underline">
                          {contract.contract_no}
                        </Link>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {worker ? worker.full_name || worker.phone || '—' : 'Unassigned'}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <StatusBadge status={visit.effective_status} />
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <Link
                        to={`/admin/visits/${visit.id}`}
                        className="text-slate-700 hover:text-slate-900 font-medium"
                      >
                        View
                      </Link>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
