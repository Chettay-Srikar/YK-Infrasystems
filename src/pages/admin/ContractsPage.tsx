import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { sortCustomersBySerial } from '../../lib/customerSort'
import { formatINR } from '../../lib/currency'
import { exportToCSV } from '../../lib/csv'
import { daysSinceDate, formatIndianDate, getTodayIST } from '../../lib/date'
import type {
  AmcContractView,
  Customer,
  EffectiveContractStatus,
  Generator,
  Quotation,
  VisitView,
} from '../../types/database'
import { ContractFormModal } from '../../components/ContractFormModal'
import { RenewContractModal } from '../../components/amc/RenewContractModal'
import { StatusBadge, formatStatusLabel } from '../../components/StatusBadge'
import { ConfirmDeleteModal } from '../../components/ConfirmDeleteModal'
import { DeleteActionButton } from '../../components/DeleteActionButton'
import { deleteContractSafely, getContractDeleteRestriction } from '../../lib/safeDelete'
import { useToast } from '../../context/ToastContext'

const EFFECTIVE_STATUSES: EffectiveContractStatus[] = [
  'active',
  'expiring_soon',
  'expired',
  'renewed',
  'cancelled',
]

type SortKey = 'created_desc' | 'end_asc' | 'end_desc' | 'start_desc' | 'contract_asc' | 'amount_desc'
type ContractsView = 'list' | 'renewal_queue'
type QuickCardFilter =
  | ''
  | 'active'
  | 'exp_30'
  | 'exp_60'
  | 'exp_90'
  | 'expired'
  | 'renewed'
  | 'incomplete_visits'
type QueueBucket = 'exp_30' | 'exp_60' | 'exp_90' | 'expired_unrenewed' | 'renewed'

const PAGE_SIZE = 25

export function ContractsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const { showToast } = useToast()
  const initialView: ContractsView =
    searchParams.get('view') === 'renewal_queue' ? 'renewal_queue' : 'list'

  const [activeView, setActiveView] = useState<ContractsView>(initialView)
  const [contracts, setContracts] = useState<AmcContractView[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [generators, setGenerators] = useState<Generator[]>([])
  const [visits, setVisits] = useState<VisitView[]>([])
  const [quotations, setQuotations] = useState<Quotation[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)

  const [quickFilter, setQuickFilter] = useState<QuickCardFilter>('')
  const [queueBucket, setQueueBucket] = useState<QueueBucket>('exp_30')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [customerFilter, setCustomerFilter] = useState('')
  const [generatorFilter, setGeneratorFilter] = useState('')
  const [endDateFrom, setEndDateFrom] = useState('')
  const [endDateTo, setEndDateTo] = useState('')
  const [sortBy, setSortBy] = useState<SortKey>('created_desc')
  const [page, setPage] = useState(1)

  const [modalOpen, setModalOpen] = useState(false)
  const [editingContract, setEditingContract] = useState<AmcContractView | null>(null)
  const [renewingContract, setRenewingContract] = useState<AmcContractView | null>(null)

  const [deleteTarget, setDeleteTarget] = useState<
    (AmcContractView & { visitStats: { total: number }; isRenewed: boolean }) | null
  >(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)

  const todayIST = getTodayIST()

  const fetchData = useCallback(async () => {
    setLoading(true)
    setError(null)

    const [contractsRes, customersRes, generatorsRes, visitsRes, quotationsRes] = await Promise.all([
      supabase.from('v_contracts').select('*').order('created_at', { ascending: false }),
      supabase.from('customers').select('id, name, customer_code').order('name', { ascending: true }),
      supabase
        .from('generators')
        .select('id, customer_id, manufacturer, model, kva, serial_number, installation_date'),
      supabase.from('v_visits').select('id, contract_id, status, effective_status'),
      supabase
        .from('quotations')
        .select(
          'id, quotation_no, version, status, customer_id, generator_id, start_date, end_date, converted_contract_id'
        )
        .order('created_at', { ascending: false }),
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
      setCustomers(sortCustomersBySerial((customersRes.data ?? []) as Customer[]))
      setGenerators((generatorsRes.data ?? []) as Generator[])
      setVisits((visitsRes.data ?? []) as VisitView[])
      setQuotations((quotationsRes.data ?? []) as Quotation[])
    }

    setLoading(false)
  }, [])

  useEffect(() => {
    void fetchData()
  }, [fetchData])

  function handleSwitchView(view: ContractsView) {
    setActiveView(view)
    if (view === 'list') {
      setSearchParams({}, { replace: true })
    } else {
      setSearchParams({ view: 'renewal_queue' }, { replace: true })
    }
  }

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

  // Authoritative child-renewal map via amc_contracts.renewed_from
  const childRenewalByParent = useMemo(() => {
    const map = new Map<string, AmcContractView>()
    for (const c of contracts) {
      if (c.renewed_from && c.status !== 'cancelled') {
        map.set(c.renewed_from, c)
      }
    }
    return map
  }, [contracts])

  const visitsByContract = useMemo(() => {
    const map = new Map<string, { total: number; completed: number; incomplete: number }>()
    for (const v of visits) {
      const prev = map.get(v.contract_id) ?? { total: 0, completed: 0, incomplete: 0 }
      prev.total += 1
      if (v.effective_status === 'completed') prev.completed += 1
      else prev.incomplete += 1
      map.set(v.contract_id, prev)
    }
    return map
  }, [visits])

  const convertedContractIds = useMemo(() => {
    const set = new Set<string>()
    for (const q of quotations) {
      if (q.converted_contract_id) set.add(q.converted_contract_id)
    }
    return set
  }, [quotations])

  // Enrich each contract with renewal linkage, days to expiry (IST), and visit summary
  const enrichedContracts = useMemo(() => {
    return contracts.map((c) => {
      const daysToExpiry = daysSinceDate(todayIST, c.end_date)
      const childRenewal = childRenewalByParent.get(c.id) ?? null
      const isRenewed = c.status === 'renewed' || Boolean(childRenewal)
      const vStats = visitsByContract.get(c.id) ?? { total: 0, completed: 0, incomplete: 0 }

      // Find any unconverted quotation for the same customer+generator whose start_date is after this contract's end_date
      const matchingRenewalQuote =
        !isRenewed && c.status !== 'cancelled'
          ? quotations.find(
            (q) =>
              q.customer_id === c.customer_id &&
              q.generator_id === c.generator_id &&
              q.converted_contract_id === null &&
              q.status !== 'rejected' &&
              q.status !== 'expired' &&
              q.start_date > c.end_date
          ) ?? null
          : null

      return {
        ...c,
        daysToExpiry,
        childRenewal,
        isRenewed,
        visitStats: vStats,
        matchingRenewalQuote,
      }
    })
  }, [contracts, todayIST, childRenewalByParent, visitsByContract, quotations])

  // Dashboard metrics (IST)
  const metrics = useMemo(() => {
    const active = enrichedContracts.filter(
      (c) => c.effective_status === 'active' || c.effective_status === 'expiring_soon'
    )
    return {
      total: enrichedContracts.length,
      active: active.length,
      exp30: enrichedContracts.filter(
        (c) => c.status === 'active' && c.daysToExpiry >= 0 && c.daysToExpiry <= 30
      ).length,
      exp60: enrichedContracts.filter(
        (c) => c.status === 'active' && c.daysToExpiry >= 0 && c.daysToExpiry <= 60
      ).length,
      exp90: enrichedContracts.filter(
        (c) => c.status === 'active' && c.daysToExpiry >= 0 && c.daysToExpiry <= 90
      ).length,
      expired: enrichedContracts.filter((c) => c.effective_status === 'expired').length,
      renewed: enrichedContracts.filter((c) => c.isRenewed).length,
      incompleteVisits: enrichedContracts.filter((c) => c.visitStats.incomplete > 0).length,
    }
  }, [enrichedContracts])

  const availableGenerators = useMemo(() => {
    if (!customerFilter) return generators
    return generators.filter((g) => g.customer_id === customerFilter)
  }, [generators, customerFilter])

  const filteredContracts = useMemo(() => {
    const q = search.trim().toLowerCase()

    const list = enrichedContracts.filter((c) => {
      if (quickFilter === 'active' && c.effective_status !== 'active' && c.effective_status !== 'expiring_soon') {
        return false
      }
      if (quickFilter === 'exp_30' && !(c.status === 'active' && c.daysToExpiry >= 0 && c.daysToExpiry <= 30)) {
        return false
      }
      if (quickFilter === 'exp_60' && !(c.status === 'active' && c.daysToExpiry >= 0 && c.daysToExpiry <= 60)) {
        return false
      }
      if (quickFilter === 'exp_90' && !(c.status === 'active' && c.daysToExpiry >= 0 && c.daysToExpiry <= 90)) {
        return false
      }
      if (quickFilter === 'expired' && c.effective_status !== 'expired') return false
      if (quickFilter === 'renewed' && !c.isRenewed) return false
      if (quickFilter === 'incomplete_visits' && c.visitStats.incomplete === 0) return false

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
    enrichedContracts,
    quickFilter,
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

  const totalPages = Math.max(1, Math.ceil(filteredContracts.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const pagedContracts = filteredContracts.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

  // Mutually exclusive Renewal Queue buckets
  const renewalQueueBuckets = useMemo(() => {
    const exp30 = enrichedContracts
      .filter((c) => !c.isRenewed && c.status === 'active' && c.daysToExpiry >= 0 && c.daysToExpiry <= 30)
      .sort((a, b) => a.end_date.localeCompare(b.end_date))
    const exp60 = enrichedContracts
      .filter((c) => !c.isRenewed && c.status === 'active' && c.daysToExpiry > 30 && c.daysToExpiry <= 60)
      .sort((a, b) => a.end_date.localeCompare(b.end_date))
    const exp90 = enrichedContracts
      .filter((c) => !c.isRenewed && c.status === 'active' && c.daysToExpiry > 60 && c.daysToExpiry <= 90)
      .sort((a, b) => a.end_date.localeCompare(b.end_date))
    const expiredUnrenewed = enrichedContracts
      .filter((c) => !c.isRenewed && c.effective_status === 'expired')
      .sort((a, b) => b.end_date.localeCompare(a.end_date))
    const renewed = enrichedContracts
      .filter((c) => c.isRenewed)
      .sort((a, b) => b.end_date.localeCompare(a.end_date))

    return {
      exp_30: exp30,
      exp_60: exp60,
      exp_90: exp90,
      expired_unrenewed: expiredUnrenewed,
      renewed,
    }
  }, [enrichedContracts])

  const activeQueueList = renewalQueueBuckets[queueBucket]
  const totalAttentionQueueCount =
    renewalQueueBuckets.exp_30.length +
    renewalQueueBuckets.exp_60.length +
    renewalQueueBuckets.exp_90.length +
    renewalQueueBuckets.expired_unrenewed.length

  const hasActiveFilters = Boolean(
    quickFilter || search || statusFilter || customerFilter || generatorFilter || endDateFrom || endDateTo
  )

  function clearFilters() {
    setQuickFilter('')
    setSearch('')
    setStatusFilter('')
    setCustomerFilter('')
    setGeneratorFilter('')
    setEndDateFrom('')
    setEndDateTo('')
    setPage(1)
  }

  function handleExportFilteredContractsCSV() {
    exportToCSV(
      `amc-contracts-${todayIST}.csv`,
      [
        'Contract No',
        'Customer',
        'Generator',
        'Start Date',
        'End Date',
        'Planned Visits',
        'Visits Completed',
        'Next Visit Date',
        'Amount (INR)',
        'Effective Status',
        'Renewed Into',
      ],
      filteredContracts.map((c) => {
        const cust = customerMap.get(c.customer_id)
        const gen = generatorMap.get(c.generator_id)
        return [
          c.contract_no,
          cust?.name || '',
          gen ? [gen.manufacturer, gen.model, gen.kva ? `${gen.kva} kVA` : null].filter(Boolean).join(' ') : '',
          formatIndianDate(c.start_date),
          formatIndianDate(c.end_date),
          c.visits_count,
          `${c.visitStats.completed}/${c.visitStats.total}`,
          formatIndianDate(c.next_visit_date),
          Number(c.amount).toFixed(2),
          c.effective_status,
          c.childRenewal?.contract_no || '',
        ]
      })
    )
  }

  function handleExportRenewalQueueCSV() {
    exportToCSV(
      `amc-renewal-queue-${queueBucket}-${todayIST}.csv`,
      [
        'Contract No',
        'Customer',
        'Generator',
        'Expiry Date',
        'Days To Expiry',
        'AMC Amount (INR)',
        'Visits Completed',
        'Renewal State',
      ],
      activeQueueList.map((c) => {
        const cust = customerMap.get(c.customer_id)
        const gen = generatorMap.get(c.generator_id)
        const state = c.childRenewal
          ? `Renewed as ${c.childRenewal.contract_no}`
          : c.isRenewed
            ? 'Renewed'
            : c.matchingRenewalQuote
              ? `Quotation ${c.matchingRenewalQuote.quotation_no} (${c.matchingRenewalQuote.status})`
              : 'Not Renewed'
        return [
          c.contract_no,
          cust?.name || '',
          gen ? [gen.manufacturer, gen.model, gen.serial_number].filter(Boolean).join(' ') : '',
          formatIndianDate(c.end_date),
          c.daysToExpiry,
          Number(c.amount).toFixed(2),
          `${c.visitStats.completed}/${c.visitStats.total}`,
          state,
        ]
      })
    )
  }

  function handleSaved() {
    const wasEditing = Boolean(editingContract)
    setModalOpen(false)
    setEditingContract(null)
    const msg = wasEditing ? 'Contract updated successfully.' : 'Contract created successfully.'
    setFeedback(msg)
    showToast(msg, 'success')
    void fetchData()
  }

  function resolveContractRestriction(c: {
    id: string
    status: AmcContractView['status']
    visitStats: { total: number }
    isRenewed: boolean
  }): string | null {
    const base = getContractDeleteRestriction(c, {
      visitCount: c.visitStats.total,
      hasChildRenewal: c.isRenewed,
    })
    if (base) return base
    if (convertedContractIds.has(c.id)) {
      return 'Cannot delete an AMC contract converted from an approved quotation. Edit the contract and set its status to Cancelled instead.'
    }
    return null
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || deleting) return
    setDeleting(true)
    setDeleteError(null)

    const result = await deleteContractSafely(deleteTarget)
    setDeleting(false)

    if (!result.ok) {
      setDeleteError(result.message)
      if (!result.restricted) {
        showToast(result.message, 'error')
      }
      return
    }

    setDeleteTarget(null)
    setFeedback(result.message)
    showToast(result.message, 'success')
    void fetchData()
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">AMC Contracts</h2>
          <p className="text-sm text-slate-600">
            Manage annual maintenance contracts, expiry overview, and renewal workflow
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

      {/* View Switcher: Contracts List vs Renewal Queue */}
      <div className="border-b border-slate-200 flex flex-wrap gap-1">
        <button
          type="button"
          onClick={() => handleSwitchView('list')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 cursor-pointer ${activeView === 'list'
              ? 'border-slate-900 text-slate-900'
              : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
        >
          AMC Overview & Contracts ({contracts.length})
        </button>
        <button
          type="button"
          onClick={() => handleSwitchView('renewal_queue')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 cursor-pointer ${activeView === 'renewal_queue'
              ? 'border-slate-900 text-slate-900'
              : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
        >
          Renewal Queue ({totalAttentionQueueCount})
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
      ) : activeView === 'list' ? (
        /* TAB 1: AMC OVERVIEW DASHBOARD + CONTRACTS LIST */
        <div className="space-y-4">
          {/* Clickable AMC Overview Summary Cards */}
          <section className="space-y-2">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {(
                [
                  { key: '', label: 'Total Contracts', count: metrics.total, tone: 'text-slate-900' },
                  { key: 'active', label: 'Active Contracts', count: metrics.active, tone: 'text-emerald-700' },
                  { key: 'exp_30', label: 'Expiring ≤ 30 Days', count: metrics.exp30, tone: 'text-amber-700' },
                  { key: 'exp_60', label: 'Expiring ≤ 60 Days', count: metrics.exp60, tone: 'text-amber-700' },
                  { key: 'exp_90', label: 'Expiring ≤ 90 Days', count: metrics.exp90, tone: 'text-slate-800' },
                  { key: 'expired', label: 'Expired Contracts', count: metrics.expired, tone: 'text-red-700' },
                  { key: 'renewed', label: 'Renewed Contracts', count: metrics.renewed, tone: 'text-blue-700' },
                  {
                    key: 'incomplete_visits',
                    label: 'With Incomplete Visits',
                    count: metrics.incompleteVisits,
                    tone: 'text-indigo-700',
                  },
                ] as { key: QuickCardFilter; label: string; count: number; tone: string }[]
              ).map((card) => {
                const isSelected = quickFilter === card.key && card.key !== ''
                return (
                  <button
                    key={card.key || 'all'}
                    type="button"
                    onClick={() => {
                      setQuickFilter((prev) => (prev === card.key ? '' : card.key))
                      setPage(1)
                    }}
                    className={`text-left rounded-lg border p-3.5 cursor-pointer ${isSelected
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                  >
                    <p
                      className={`text-xs font-medium uppercase tracking-wide ${isSelected ? 'text-slate-300' : 'text-slate-500'
                        }`}
                    >
                      {card.label}
                    </p>
                    <p
                      className={`mt-1 text-2xl font-semibold ${isSelected ? 'text-white' : card.tone
                        }`}
                    >
                      {card.count}
                    </p>
                  </button>
                )
              })}
            </div>
            <p className="text-[11px] text-slate-500">
              Click any card to filter the list below. Note: &ldquo;Expiring ≤ 30 / 60 / 90
              Days&rdquo; cards are cumulative windows from today ({formatIndianDate(todayIST)},
              IST); use the Renewal Queue tab for mutually exclusive expiry buckets.
            </p>
          </section>

          {/* Search & Filters */}
          <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value)
                  setPage(1)
                }}
                placeholder="Search contract no, customer, generator..."
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
              />

              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value)
                  setPage(1)
                }}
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
                  setPage(1)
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
                onChange={(e) => {
                  setGeneratorFilter(e.target.value)
                  setPage(1)
                }}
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
                  onChange={(e) => {
                    setEndDateFrom(e.target.value)
                    setPage(1)
                  }}
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900"
                />
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <label htmlFor="end_to">to:</label>
                <input
                  id="end_to"
                  type="date"
                  value={endDateTo}
                  onChange={(e) => {
                    setEndDateTo(e.target.value)
                    setPage(1)
                  }}
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900"
                />
              </div>

              <div className="flex items-center gap-2 text-xs text-slate-600 ml-auto">
                <label htmlFor="sort_contracts">Sort:</label>
                <select
                  id="sort_contracts"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortKey)}
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900"
                >
                  <option value="created_desc">Newest First</option>
                  <option value="end_asc">End Date (Soonest)</option>
                  <option value="end_desc">End Date (Latest)</option>
                  <option value="start_desc">Start Date (Newest)</option>
                  <option value="contract_asc">Contract No (A-Z)</option>
                  <option value="amount_desc">Amount (High-Low)</option>
                </select>
              </div>

              <button
                type="button"
                onClick={handleExportFilteredContractsCSV}
                disabled={filteredContracts.length === 0}
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              >
                Export CSV
              </button>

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

          {contracts.length === 0 ? (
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
            <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-sm">
                  <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Contract No</th>
                      <th className="px-4 py-3">Customer</th>
                      <th className="px-4 py-3">Generator</th>
                      <th className="px-4 py-3">Period</th>
                      <th className="px-4 py-3">Visits</th>
                      <th className="px-4 py-3">Next Visit</th>
                      <th className="px-4 py-3 text-right">Amount</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {pagedContracts.map((contract) => {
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
                              <Link to={`/admin/customers/${cust.id}`} className="hover:underline">
                                {cust.name}
                              </Link>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="px-4 py-3 text-slate-700">{genLabel || '—'}</td>
                          <td className="px-4 py-3 text-slate-700 whitespace-nowrap text-xs">
                            {formatIndianDate(contract.start_date)} –{' '}
                            {formatIndianDate(contract.end_date)}
                          </td>
                          <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                            {contract.visitStats.total > 0
                              ? `${contract.visitStats.completed}/${contract.visitStats.total}`
                              : `0/${contract.visits_count}`}
                          </td>
                          <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                            {formatIndianDate(contract.next_visit_date)}
                          </td>
                          <td className="px-4 py-3 text-right text-slate-900 whitespace-nowrap">
                            ₹ {formatINR(contract.amount)}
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
                            <DeleteActionButton
                              recordLabel={contract.contract_no}
                              restrictedReason={resolveContractRestriction(contract)}
                              onClick={() => {
                                setDeleteError(null)
                                setDeleteTarget(contract)
                              }}
                            />
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              {totalPages > 1 && (
                <div className="border-t border-slate-200 px-4 py-3 flex items-center justify-between text-xs text-slate-600">
                  <span>
                    Page {safePage} of {totalPages} ({filteredContracts.length} contracts)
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
      ) : (
        /* TAB 2: AMC RENEWAL QUEUE (MUTUALLY EXCLUSIVE CATEGORIES) */
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { key: 'exp_30', label: `Expiring in 30d (${renewalQueueBuckets.exp_30.length})` },
                  { key: 'exp_60', label: `31–60d (${renewalQueueBuckets.exp_60.length})` },
                  { key: 'exp_90', label: `61–90d (${renewalQueueBuckets.exp_90.length})` },
                  {
                    key: 'expired_unrenewed',
                    label: `Expired & Not Renewed (${renewalQueueBuckets.expired_unrenewed.length})`,
                  },
                  { key: 'renewed', label: `Renewed (${renewalQueueBuckets.renewed.length})` },
                ] as { key: QueueBucket; label: string }[]
              ).map((b) => (
                <button
                  key={b.key}
                  type="button"
                  onClick={() => setQueueBucket(b.key)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium border cursor-pointer ${queueBucket === b.key
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                >
                  {b.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleExportRenewalQueueCSV}
              disabled={activeQueueList.length === 0}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              Export Queue CSV
            </button>
          </div>

          {activeQueueList.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
              No contracts in this renewal queue category.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Contract No</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Generator</th>
                    <th className="px-4 py-3">Expiry Date</th>
                    <th className="px-4 py-3 text-right">AMC Amount</th>
                    <th className="px-4 py-3">Visits</th>
                    <th className="px-4 py-3">Renewal State</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {activeQueueList.map((c) => {
                    const cust = customerMap.get(c.customer_id)
                    const gen = generatorMap.get(c.generator_id)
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
                          {cust ? (
                            <Link to={`/admin/customers/${cust.id}`} className="hover:underline">
                              {cust.name}
                            </Link>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {gen
                            ? [gen.manufacturer, gen.model, gen.kva ? `${gen.kva} kVA` : null]
                              .filter(Boolean)
                              .join(' · ') || '—'
                            : '—'}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-slate-700">
                          {formatIndianDate(c.end_date)}
                          <span className="ml-1.5 text-xs text-slate-500">
                            ({c.daysToExpiry >= 0 ? `${c.daysToExpiry}d left` : `${Math.abs(c.daysToExpiry)}d ago`})
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-medium text-slate-900 whitespace-nowrap">
                          ₹ {formatINR(c.amount)}
                        </td>
                        <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                          {c.visitStats.completed}/{c.visitStats.total} completed
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-xs">
                          {c.childRenewal ? (
                            <Link
                              to={`/admin/contracts/${c.childRenewal.id}`}
                              className="inline-flex items-center rounded border border-blue-200 bg-blue-50 px-2 py-0.5 font-medium text-blue-700 hover:underline"
                            >
                              Renewed → {c.childRenewal.contract_no}
                            </Link>
                          ) : c.isRenewed ? (
                            <StatusBadge status="renewed" />
                          ) : c.matchingRenewalQuote ? (
                            <Link
                              to={`/admin/quotations/${c.matchingRenewalQuote.id}`}
                              className="inline-flex items-center rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-medium text-emerald-800 hover:underline"
                            >
                              Quote {c.matchingRenewalQuote.quotation_no} ({c.matchingRenewalQuote.status})
                            </Link>
                          ) : (
                            <span className="text-slate-500">Not renewed</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap space-x-3">
                          <Link
                            to={`/admin/contracts/${c.id}`}
                            className="text-slate-700 hover:text-slate-900 font-medium"
                          >
                            View
                          </Link>
                          {!c.isRenewed && !c.matchingRenewalQuote && (
                            <Link
                              to={`/admin/quotations/new?renewFromContractId=${c.id}`}
                              className="text-blue-700 hover:text-blue-900 font-medium"
                            >
                              Renewal Quote
                            </Link>
                          )}
                          {!c.isRenewed && (
                            <button
                              type="button"
                              onClick={() => setRenewingContract(c)}
                              className="text-emerald-700 hover:text-emerald-900 font-semibold cursor-pointer"
                            >
                              Renew
                            </button>
                          )}
                          <DeleteActionButton
                            recordLabel={c.contract_no}
                            restrictedReason={resolveContractRestriction(c)}
                            onClick={() => {
                              setDeleteError(null)
                              setDeleteTarget(c)
                            }}
                          />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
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

      {renewingContract && (
        <RenewContractModal
          oldContract={renewingContract}
          customer={customerMap.get(renewingContract.customer_id) ?? null}
          generator={generatorMap.get(renewingContract.generator_id) ?? null}
          onClose={() => setRenewingContract(null)}
          onRenewed={(newId) => {
            setRenewingContract(null)
            navigate(`/admin/contracts/${newId}`)
          }}
        />
      )}

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        recordName={deleteTarget ? deleteTarget.contract_no : 'AMC Contract'}
        recordDetails={
          deleteTarget
            ? `Customer: ${customerMap.get(deleteTarget.customer_id)?.name ?? '—'} · Period: ${formatIndianDate(deleteTarget.start_date)} – ${formatIndianDate(deleteTarget.end_date)}`
            : null
        }
        restrictedReason={deleteTarget ? resolveContractRestriction(deleteTarget) : null}
        error={deleteError}
        deleting={deleting}
        onCancel={() => {
          setDeleteTarget(null)
          setDeleteError(null)
        }}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  )
}
