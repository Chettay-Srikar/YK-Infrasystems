import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import type {
  AmcContractView,
  Customer,
  EffectiveContractStatus,
  Generator,
} from '../../types/database'
import { ContractFormModal } from '../../components/ContractFormModal'
import { StatusBadge, formatStatusLabel } from '../../components/StatusBadge'

const EFFECTIVE_STATUSES: EffectiveContractStatus[] = [
  'active',
  'expiring_soon',
  'expired',
  'renewed',
  'cancelled',
]

type SortKey = 'created_desc' | 'end_asc' | 'end_desc' | 'start_desc' | 'contract_asc' | 'amount_desc'

export function ContractsPage() {
  const [contracts, setContracts] = useState<AmcContractView[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [generators, setGenerators] = useState<Generator[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [customerFilter, setCustomerFilter] = useState('')
  const [generatorFilter, setGeneratorFilter] = useState('')
  const [endDateFrom, setEndDateFrom] = useState('')
  const [endDateTo, setEndDateTo] = useState('')
  const [sortBy, setSortBy] = useState<SortKey>('created_desc')

  const [modalOpen, setModalOpen] = useState(false)
  const [editingContract, setEditingContract] = useState<AmcContractView | null>(null)

  const fetchData = useCallback(async () => {
    setLoading(true)
    setError(null)

    const [contractsRes, customersRes, generatorsRes] = await Promise.all([
      supabase.from('v_contracts').select('*').order('created_at', { ascending: false }),
      supabase.from('customers').select('id, name, customer_code').order('name', { ascending: true }),
      supabase
        .from('generators')
        .select('id, customer_id, manufacturer, model, kva, serial_number, installation_date'),
    ])

    if (contractsRes.error || customersRes.error || generatorsRes.error) {
      setError(
        contractsRes.error?.message ||
          customersRes.error?.message ||
          generatorsRes.error?.message ||
          'Failed to load AMC contracts.'
      )
      setContracts([])
    } else {
      setContracts((contractsRes.data ?? []) as AmcContractView[])
      setCustomers((customersRes.data ?? []) as Customer[])
      setGenerators((generatorsRes.data ?? []) as Generator[])
    }

    setLoading(false)
  }, [])

  useEffect(() => {
    void fetchData()
  }, [fetchData])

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

  const availableGenerators = useMemo(() => {
    if (!customerFilter) return generators
    return generators.filter((g) => g.customer_id === customerFilter)
  }, [generators, customerFilter])

  const filteredContracts = useMemo(() => {
    const q = search.trim().toLowerCase()

    const list = contracts.filter((c) => {
      if (statusFilter && c.effective_status !== statusFilter) return false
      if (customerFilter && c.customer_id !== customerFilter) return false
      if (generatorFilter && c.generator_id !== generatorFilter) return false
      if (endDateFrom && c.end_date < endDateFrom) return false
      if (endDateTo && c.end_date > endDateTo) return false

      if (q) {
        const cust = customerMap.get(c.customer_id)
        const gen = generatorMap.get(c.generator_id)
        const fields = [
          c.contract_no,
          c.effective_status,
          cust?.name,
          cust?.customer_code,
          gen?.manufacturer,
          gen?.model,
          gen?.serial_number,
        ]
        if (!fields.some((f) => f && f.toLowerCase().includes(q))) return false
      }

      return true
    })

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case 'end_asc':
          return a.end_date.localeCompare(b.end_date)
        case 'end_desc':
          return b.end_date.localeCompare(a.end_date)
        case 'start_desc':
          return b.start_date.localeCompare(a.start_date)
        case 'contract_asc':
          return a.contract_no.localeCompare(b.contract_no)
        case 'amount_desc':
          return Number(b.amount) - Number(a.amount)
        case 'created_desc':
        default:
          return b.created_at.localeCompare(a.created_at)
      }
    })
  }, [
    contracts,
    search,
    statusFilter,
    customerFilter,
    generatorFilter,
    endDateFrom,
    endDateTo,
    sortBy,
    customerMap,
    generatorMap,
  ])

  const hasActiveFilters = Boolean(
    search || statusFilter || customerFilter || generatorFilter || endDateFrom || endDateTo
  )

  function clearFilters() {
    setSearch('')
    setStatusFilter('')
    setCustomerFilter('')
    setGeneratorFilter('')
    setEndDateFrom('')
    setEndDateTo('')
  }

  function handleSaved() {
    const wasEditing = Boolean(editingContract)
    setModalOpen(false)
    setEditingContract(null)
    setFeedback(wasEditing ? 'Contract updated successfully.' : 'Contract created successfully.')
    void fetchData()
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">AMC Contracts</h2>
          <p className="text-sm text-slate-600">
            Manage annual maintenance contracts and track expiry status
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setFeedback(null)
            setEditingContract(null)
            setModalOpen(true)
          }}
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 cursor-pointer self-start sm:self-auto"
        >
          Create Contract
        </button>
      </div>

      {feedback && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800 flex items-center justify-between">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-medium text-emerald-700 hover:text-emerald-900 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Search & Filters */}
      <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search contract no, customer, generator..."
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
          />

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
          >
            <option value="">All Statuses</option>
            {EFFECTIVE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {formatStatusLabel(s)}
              </option>
            ))}
          </select>

          <select
            value={customerFilter}
            onChange={(e) => {
              setCustomerFilter(e.target.value)
              setGeneratorFilter('')
            }}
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
            value={generatorFilter}
            onChange={(e) => setGeneratorFilter(e.target.value)}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
          >
            <option value="">All Generators</option>
            {availableGenerators.map((g) => (
              <option key={g.id} value={g.id}>
                {[g.manufacturer, g.model, g.serial_number].filter(Boolean).join(' · ') || g.id}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <label htmlFor="end_from">Expiry from:</label>
            <input
              id="end_from"
              type="date"
              value={endDateFrom}
              onChange={(e) => setEndDateFrom(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <label htmlFor="end_to">to:</label>
            <input
              id="end_to"
              type="date"
              value={endDateTo}
              onChange={(e) => setEndDateTo(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-600 ml-auto">
            <label htmlFor="sort_contracts">Sort:</label>
            <select
              id="sort_contracts"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
            >
              <option value="created_desc">Newest First</option>
              <option value="end_asc">End Date (Soonest)</option>
              <option value="end_desc">End Date (Latest)</option>
              <option value="start_desc">Start Date (Newest)</option>
              <option value="contract_asc">Contract No (A-Z)</option>
              <option value="amount_desc">Amount (High-Low)</option>
            </select>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="text-xs font-medium text-slate-600 hover:text-slate-900 underline cursor-pointer"
            >
              Clear filters
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">Loading AMC contracts...</p>
        </div>
      ) : error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 flex items-center justify-between gap-4">
          <p className="text-sm text-red-700">Failed to load contracts: {error}</p>
          <button
            type="button"
            onClick={() => void fetchData()}
            className="rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : contracts.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">No AMC contracts found.</p>
          <button
            type="button"
            onClick={() => {
              setEditingContract(null)
              setModalOpen(true)
            }}
            className="mt-3 rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 cursor-pointer"
          >
            Create your first contract
          </button>
        </div>
      ) : filteredContracts.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">No contracts match the selected filters.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Contract No</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Generator</th>
                <th className="px-4 py-3">Start Date</th>
                <th className="px-4 py-3">End Date</th>
                <th className="px-4 py-3">Visits</th>
                <th className="px-4 py-3">Next Visit</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredContracts.map((contract) => {
                const cust = customerMap.get(contract.customer_id)
                const gen = generatorMap.get(contract.generator_id)
                const genLabel = gen
                  ? [gen.manufacturer, gen.model, gen.kva ? `${gen.kva} kVA` : null]
                      .filter(Boolean)
                      .join(' · ')
                  : '—'

                return (
                  <tr key={contract.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">
                      <Link
                        to={`/admin/contracts/${contract.id}`}
                        className="underline decoration-slate-300 hover:decoration-slate-900"
                      >
                        {contract.contract_no}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {cust ? (
                        <Link
                          to={`/admin/customers/${cust.id}`}
                          className="hover:underline"
                        >
                          {cust.name}
                        </Link>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{genLabel || '—'}</td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      {contract.start_date}
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      {contract.end_date}
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      {contract.visits_count}
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      {contract.next_visit_date || '—'}
                    </td>
                    <td className="px-4 py-3 text-slate-900 whitespace-nowrap">
                      {Number(contract.amount).toLocaleString('en-IN', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <StatusBadge status={contract.effective_status} />
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-3">
                      <Link
                        to={`/admin/contracts/${contract.id}`}
                        className="text-slate-700 hover:text-slate-900 font-medium"
                      >
                        View
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          setFeedback(null)
                          setEditingContract(contract)
                          setModalOpen(true)
                        }}
                        className="text-slate-700 hover:text-slate-900 font-medium cursor-pointer"
                      >
                        Edit
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {modalOpen && (
        <ContractFormModal
          contract={editingContract}
          onClose={() => {
            setModalOpen(false)
            setEditingContract(null)
          }}
          onSaved={handleSaved}
        />
      )}
    </div>
  )
}
