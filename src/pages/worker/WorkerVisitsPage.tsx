import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { supabase } from '../../lib/supabase'
import { formatIndianDate, getTodayIST } from '../../lib/date'
import {
  formatNonAmcPriorityLabel,
  formatNonAmcVisitType,
  subscribeNonAmcVisitsUpdated,
} from '../../lib/nonAmcVisits'
import { formatGeneratorLabel } from '../../components/operations/operationsTypes'
import type {
  AmcContractView,
  Customer,
  Generator,
  NonAmcVisit,
  NonAmcVisitPriority,
  NonAmcVisitReport,
  VisitView,
} from '../../types/database'
import { StatusBadge } from '../../components/StatusBadge'

type VisitFilter = 'all' | 'today' | 'upcoming' | 'in_progress' | 'pending' | 'completed' | 'overdue'
type WorkerVisitSource = 'AMC' | 'NON_AMC'

interface NormalizedWorkerVisit {
  visitSource: WorkerVisitSource
  visitId: string
  visitCode: string
  status: string
  scheduledDate: string
  scheduledTime: string | null
  completedAt: string | null
  priority: NonAmcVisitPriority | null
  visitType: string | null
  complaintDescription: string | null
  pendingReason: string | null
  siteAddress: string | null
  customer: Pick<Customer, 'id' | 'name' | 'site_location' | 'address'> | null
  generator: Pick<Generator, 'id' | 'manufacturer' | 'model' | 'kva' | 'serial_number'> | null
  contractNo: string | null
  visitNo: number | null
  fsrNo: string | null
  detailLink: string
  pdfLink: string | null
}

const FILTER_OPTIONS: { key: VisitFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'today', label: 'Today' },
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'in_progress', label: 'In Progress' },
  { key: 'pending', label: 'Pending' },
  { key: 'completed', label: 'Completed' },
  { key: 'overdue', label: 'Overdue' },
]

function isValidFilter(val: string | null): val is VisitFilter {
  return FILTER_OPTIONS.some((f) => f.key === val)
}

function matchesWorkerTab(
  item: NormalizedWorkerVisit,
  tab: VisitFilter,
  todayIST: string
): boolean {
  if (item.visitSource === 'AMC') {
    switch (tab) {
      case 'today':
        return item.scheduledDate === todayIST && item.status !== 'completed'
      case 'upcoming':
        return item.scheduledDate > todayIST && item.status !== 'completed'
      case 'in_progress':
        return item.status === 'in_progress'
      case 'pending':
        return item.status === 'pending'
      case 'completed':
        return item.status === 'completed'
      case 'overdue':
        return item.status === 'overdue'
      case 'all':
      default:
        return true
    }
  }

  // NON_AMC visit tab classification
  if (item.status === 'cancelled') {
    return tab === 'all'
  }
  switch (tab) {
    case 'completed':
      return item.status === 'completed'
    case 'in_progress':
      return item.status === 'in_progress'
    case 'pending':
      return item.status === 'report_submitted' || item.status === 'under_admin_review'
    case 'today':
      return item.scheduledDate === todayIST && item.status !== 'completed'
    case 'upcoming':
      return item.scheduledDate > todayIST && item.status !== 'completed'
    case 'overdue':
      return (
        item.scheduledDate < todayIST &&
        item.status !== 'completed' &&
        item.status !== 'report_submitted' &&
        item.status !== 'under_admin_review'
      )
    case 'all':
    default:
      return true
  }
}

export function WorkerVisitsPage() {
  const { user, loading: authLoading } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const initialParam = searchParams.get('filter')
  const [filter, setFilter] = useState<VisitFilter>(
    isValidFilter(initialParam) ? initialParam : 'all'
  )
  const [search, setSearch] = useState('')

  const [amcVisits, setAmcVisits] = useState<VisitView[]>([])
  const [nonAmcVisits, setNonAmcVisits] = useState<NonAmcVisit[]>([])
  const [nonAmcReports, setNonAmcReports] = useState<NonAmcVisitReport[]>([])
  const [contracts, setContracts] = useState<AmcContractView[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [generators, setGenerators] = useState<Generator[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const todayIST = getTodayIST()

  useEffect(() => {
    const param = searchParams.get('filter')
    if (isValidFilter(param)) {
      setFilter(param)
    } else if (!param) {
      setFilter('all')
    }
  }, [searchParams])

  const fetchVisits = useCallback(async () => {
    if (authLoading || !user?.id) return
    setLoading(true)
    setError(null)

    const [visitsRes, nonAmcRes, contractsRes, customersRes, generatorsRes] = await Promise.all([
      supabase
        .from('v_visits')
        .select('*')
        .eq('worker_id', user.id)
        .order('scheduled_date', { ascending: true })
        .order('visit_no', { ascending: true }),
      supabase
        .from('non_amc_visits')
        .select('*')
        .eq('assigned_worker_id', user.id)
        .order('scheduled_date', { ascending: true })
        .order('created_at', { ascending: false }),
      supabase.from('v_contracts').select('id, contract_no, customer_id, generator_id'),
      supabase.from('customers').select('id, name, address, site_location'),
      supabase
        .from('generators')
        .select('id, customer_id, manufacturer, model, kva, serial_number, installation_date'),
    ])

    if (visitsRes.error) {
      setError(visitsRes.error.message)
      setAmcVisits([])
      setNonAmcVisits([])
      setNonAmcReports([])
      setLoading(false)
      return
    }

    const loadedNonAmc =
      !nonAmcRes.error && nonAmcRes.data ? (nonAmcRes.data as NonAmcVisit[]) : []

    let loadedReports: NonAmcVisitReport[] = []
    if (loadedNonAmc.length > 0) {
      const nonAmcIds = loadedNonAmc.map((v) => v.id)
      const reportsRes = await supabase
        .from('non_amc_visit_reports')
        .select('*')
        .in('non_amc_visit_id', nonAmcIds)
      if (!reportsRes.error && reportsRes.data) {
        loadedReports = reportsRes.data as NonAmcVisitReport[]
      }
    }

    setAmcVisits((visitsRes.data ?? []) as VisitView[])
    setNonAmcVisits(loadedNonAmc)
    setNonAmcReports(loadedReports)
    setContracts((contractsRes.data ?? []) as AmcContractView[])
    setCustomers((customersRes.data ?? []) as Customer[])
    setGenerators((generatorsRes.data ?? []) as Generator[])
    setLoading(false)
  }, [authLoading, user?.id])

  useEffect(() => {
    if (authLoading || !user?.id) return
    void fetchVisits()
  }, [authLoading, user?.id, fetchVisits])

  useEffect(() => {
    if (authLoading || !user?.id) return
    return subscribeNonAmcVisitsUpdated(() => {
      void fetchVisits()
    })
  }, [authLoading, user?.id, fetchVisits])

  function handleSelectFilter(next: VisitFilter) {
    setFilter(next)
    if (next === 'all') {
      setSearchParams({}, { replace: true })
    } else {
      setSearchParams({ filter: next }, { replace: true })
    }
  }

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

  const nonAmcReportMap = useMemo(() => {
    const map = new Map<string, NonAmcVisitReport>()
    for (const r of nonAmcReports) map.set(r.non_amc_visit_id, r)
    return map
  }, [nonAmcReports])

  const normalizedVisits = useMemo<NormalizedWorkerVisit[]>(() => {
    const amcItems: NormalizedWorkerVisit[] = amcVisits.map((v) => {
      const contract = contractMap.get(v.contract_id)
      const cust = contract ? customerMap.get(contract.customer_id) ?? null : null
      const gen = contract ? generatorMap.get(contract.generator_id) ?? null : null
      return {
        visitSource: 'AMC',
        visitId: v.id,
        visitCode: `${contract?.contract_no || 'AMC Contract'} · Visit #${v.visit_no}`,
        status: v.effective_status,
        scheduledDate: v.scheduled_date,
        scheduledTime: null,
        completedAt: v.completed_at,
        priority: null,
        visitType: null,
        complaintDescription: null,
        pendingReason: v.pending_reason,
        siteAddress: cust?.site_location || null,
        customer: cust,
        generator: gen,
        contractNo: contract?.contract_no || null,
        visitNo: v.visit_no,
        fsrNo: null,
        detailLink: `/worker/visits/${v.id}`,
        pdfLink: null,
      }
    })

    const nonAmcItems: NormalizedWorkerVisit[] = nonAmcVisits.map((v) => {
      const cust = customerMap.get(v.customer_id) ?? null
      const gen = v.generator_id ? generatorMap.get(v.generator_id) ?? null : null
      const report = nonAmcReportMap.get(v.id) ?? null
      return {
        visitSource: 'NON_AMC',
        visitId: v.id,
        visitCode: v.visit_code,
        status: v.status,
        scheduledDate: v.scheduled_date,
        scheduledTime: v.scheduled_time,
        completedAt: v.completed_at,
        priority: v.priority,
        visitType: v.visit_type,
        complaintDescription: v.complaint_description,
        pendingReason: null,
        siteAddress: v.site_address || cust?.site_location || cust?.address || null,
        customer: cust,
        generator: gen,
        contractNo: null,
        visitNo: null,
        fsrNo: report?.fsr_no || null,
        detailLink: `/worker/non-amc-visits/${v.id}`,
        pdfLink: report ? `/worker/non-amc-visits/${v.id}/pdf` : null,
      }
    })

    return [...nonAmcItems, ...amcItems]
  }, [amcVisits, nonAmcVisits, contractMap, customerMap, generatorMap, nonAmcReportMap])

  const tabCounts = useMemo(() => {
    const counts: Record<VisitFilter, number> = {
      all: 0,
      today: 0,
      upcoming: 0,
      in_progress: 0,
      pending: 0,
      completed: 0,
      overdue: 0,
    }
    for (const item of normalizedVisits) {
      for (const opt of FILTER_OPTIONS) {
        if (matchesWorkerTab(item, opt.key, todayIST)) {
          counts[opt.key] += 1
        }
      }
    }
    return counts
  }, [normalizedVisits, todayIST])

  const filteredVisits = useMemo(() => {
    const q = search.trim().toLowerCase()

    const list = normalizedVisits.filter((item) => {
      if (!matchesWorkerTab(item, filter, todayIST)) return false

      if (q) {
        const fields = [
          item.visitCode,
          item.customer?.name,
          item.customer?.site_location,
          item.siteAddress,
          item.contractNo,
          item.complaintDescription,
          item.fsrNo,
          item.generator?.manufacturer,
          item.generator?.model,
          item.generator?.serial_number,
          item.visitNo !== null ? `visit #${item.visitNo}` : null,
          item.visitSource === 'NON_AMC' ? 'non-amc urgent' : 'amc',
        ]
        if (!fields.some((f) => f && f.toLowerCase().includes(q))) return false
      }

      return true
    })

    return [...list].sort((a, b) => {
      if (filter === 'completed') {
        const aTime = a.completedAt || a.scheduledDate
        const bTime = b.completedAt || b.scheduledDate
        return bTime.localeCompare(aTime)
      }
      // Keep active Non-AMC visits prioritized above AMC visits
      const aActiveNonAmc = a.visitSource === 'NON_AMC' && a.status !== 'completed' && a.status !== 'cancelled'
      const bActiveNonAmc = b.visitSource === 'NON_AMC' && b.status !== 'completed' && b.status !== 'cancelled'
      if (aActiveNonAmc !== bActiveNonAmc) return aActiveNonAmc ? -1 : 1
      return a.scheduledDate.localeCompare(b.scheduledDate)
    })
  }, [normalizedVisits, filter, search, todayIST])

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold text-slate-900">My Visits</h2>
        <p className="text-sm text-slate-600">AMC and Non-AMC visits assigned to you</p>
      </div>

      {/* Simple mobile-friendly search */}
      <input
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search customer, visit ID, contract no, FSR no, generator..."
        className="w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
      />

      {/* Simple mobile-friendly filter pills */}
      <div className="flex flex-wrap gap-2">
        {FILTER_OPTIONS.map((opt) => (
          <button
            key={opt.key}
            type="button"
            onClick={() => handleSelectFilter(opt.key)}
            className={`rounded-md px-3 py-2 text-xs sm:text-sm font-medium border cursor-pointer ${
              filter === opt.key
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            {opt.label}
            {!loading && tabCounts[opt.key] > 0 && (
              <span
                className={`ml-1.5 text-xs ${
                  filter === opt.key ? 'text-slate-300' : 'text-slate-500'
                }`}
              >
                ({tabCounts[opt.key]})
              </span>
            )}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">Loading your visits...</p>
        </div>
      ) : error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 flex items-center justify-between gap-4">
          <p className="text-sm text-red-700">Failed to load visits: {error}</p>
          <button
            type="button"
            onClick={() => void fetchVisits()}
            className="rounded-md border border-red-300 bg-white px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : normalizedVisits.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">No visits are assigned to you yet.</p>
        </div>
      ) : filteredVisits.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">No visits match this filter.</p>
          {filter !== 'all' && (
            <button
              type="button"
              onClick={() => handleSelectFilter('all')}
              className="mt-3 rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Show All Visits
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredVisits.map((item) => {
            const isNonAmc = item.visitSource === 'NON_AMC'
            const isActiveUrgent =
              isNonAmc && item.status !== 'completed' && item.status !== 'cancelled'

            return (
              <div
                key={`${item.visitSource}:${item.visitId}`}
                className={`rounded-lg border bg-white p-4 transition-colors ${
                  isActiveUrgent
                    ? 'border-red-200 hover:border-red-300'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <Link to={item.detailLink} className="block">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {isNonAmc ? (
                          <>
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                                item.visitCode.startsWith('BD-AMC-')
                                  ? 'bg-orange-600 text-white'
                                  : isActiveUrgent
                                    ? 'bg-red-600 text-white'
                                    : 'bg-slate-100 text-slate-700 border border-slate-200'
                              }`}
                            >
                              {item.visitCode.startsWith('BD-AMC-')
                                ? 'Emergency Breakdown'
                                : 'Non-AMC'}
                            </span>
                            <span className="text-xs font-semibold text-slate-700">
                              {item.visitCode}
                            </span>
                            {item.visitType && (
                              <span className="text-xs text-slate-500">
                                · {formatNonAmcVisitType(item.visitType)}
                              </span>
                            )}
                          </>
                        ) : (
                          <p className="text-xs font-medium text-slate-500">{item.visitCode}</p>
                        )}
                      </div>
                      <h3 className="mt-1 text-base font-semibold text-slate-900 truncate">
                        {item.customer?.name || 'Customer'}
                      </h3>
                    </div>
                    <StatusBadge status={item.status} />
                  </div>

                  {isNonAmc && item.complaintDescription && (
                    <p className="mt-1.5 text-sm text-slate-700 line-clamp-2">
                      {item.complaintDescription}
                    </p>
                  )}

                  <dl className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
                    <div>
                      <dt className="inline text-slate-500">Date: </dt>
                      <dd className="inline font-medium text-slate-900">
                        {formatIndianDate(item.scheduledDate)}
                        {item.scheduledTime ? ` · ${item.scheduledTime}` : ''}
                      </dd>
                    </div>
                    <div>
                      <dt className="inline text-slate-500">Site: </dt>
                      <dd className="inline text-slate-800">{item.siteAddress || '—'}</dd>
                    </div>
                    <div className="sm:col-span-2">
                      <dt className="inline text-slate-500">Generator: </dt>
                      <dd className="inline text-slate-800">
                        {formatGeneratorLabel(item.generator as Generator | null)}
                      </dd>
                    </div>
                    {isNonAmc && item.priority && isActiveUrgent && (
                      <div className="sm:col-span-2 text-xs font-medium text-red-700">
                        {item.visitCode.startsWith('BD-AMC-')
                          ? item.priority === 'urgent'
                            ? 'URGENT — AMC-BREAKDOWN'
                            : `${item.priority.toUpperCase()} — AMC-BREAKDOWN`
                          : formatNonAmcPriorityLabel(item.priority)}
                      </div>
                    )}
                  </dl>

                  {item.pendingReason && item.status === 'pending' && (
                    <p className="mt-2 rounded bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-xs text-amber-900">
                      Pending reason: {item.pendingReason}
                    </p>
                  )}
                </Link>

                {isNonAmc && item.fsrNo && (
                  <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-slate-600">
                      FSR: <strong className="text-slate-900">{item.fsrNo}</strong>
                    </span>
                    <div className="flex items-center gap-2">
                      <Link
                        to={item.detailLink}
                        className="rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
                      >
                        View Check Sheet
                      </Link>
                      {item.pdfLink && (
                        <Link
                          to={item.pdfLink}
                          className="rounded border border-emerald-300 bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-800 hover:bg-emerald-100"
                        >
                          FSR PDF
                        </Link>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
