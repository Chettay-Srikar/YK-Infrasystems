import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { sortCustomersBySerial } from '../../lib/customerSort'
import { formatWorkerDisplayName, subscribeNonAmcVisitsUpdated } from '../../lib/nonAmcVisits'
import { addDaysYmd, getTodayIST, toISTDateString } from '../../lib/date'
import type {
  AmcContractView,
  Customer,
  EffectiveVisitStatus,
  Generator,
  Profile,
  VisitReport,
  VisitView,
} from '../../types/database'
import { formatStatusLabel } from '../../components/StatusBadge'
import {
  evaluateVisitReport,
  exportOperationsVisitsCSV,
  formatGeneratorLabel,
  type EnrichedVisit,
} from '../../components/operations/operationsTypes'
import { DailyServiceControlBoard } from '../../components/operations/DailyServiceControlBoard'
import { WorkerWorkloadPanel } from '../../components/operations/WorkerWorkloadPanel'
import { PriorityDelayPanel } from '../../components/operations/PriorityDelayPanel'
import { VisitQualityControlPanel } from '../../components/operations/VisitQualityControlPanel'
import { QuickAssignModal } from '../../components/operations/QuickAssignModal'

type OperationsTab = 'board' | 'workload' | 'delays' | 'quality'

const EFFECTIVE_VISIT_STATUSES: EffectiveVisitStatus[] = [
  'overdue',
  'scheduled',
  'assigned',
  'in_progress',
  'pending',
  'completed',
]

export function ServiceOperationsPage() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()

  const todayIST = useMemo(() => getTodayIST(), [])

  const activeTabParam = searchParams.get('tab') as OperationsTab | null
  const activeTab: OperationsTab =
    activeTabParam && ['board', 'workload', 'delays', 'quality'].includes(activeTabParam)
      ? activeTabParam
      : 'board'

  const [visits, setVisits] = useState<VisitView[]>([])
  const [contracts, setContracts] = useState<AmcContractView[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [generators, setGenerators] = useState<Generator[]>([])
  const [workers, setWorkers] = useState<Profile[]>([])
  const [reports, setReports] = useState<VisitReport[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Daily board date
  const [boardDate, setBoardDate] = useState<string>(todayIST)

  // Operational search & filters
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [workerFilter, setWorkerFilter] = useState('')
  const [customerFilter, setCustomerFilter] = useState('')
  const [generatorFilter, setGeneratorFilter] = useState('')
  const [dateFilter, setDateFilter] = useState('')

  // Quick assign modal
  const [quickAssignTarget, setQuickAssignTarget] = useState<EnrichedVisit | null>(null)

  const fetchData = useCallback(async () => {
    setLoading(true)
    setError(null)

    const [visitsRes, contractsRes, customersRes, generatorsRes, workersRes, reportsRes] =
      await Promise.all([
        supabase
          .from('v_visits')
          .select('*')
          .order('scheduled_date', { ascending: true })
          .order('visit_no', { ascending: true }),
        supabase
          .from('v_contracts')
          .select('id, contract_no, customer_id, generator_id, start_date, end_date, effective_status'),
        supabase
          .from('customers')
          .select('id, customer_code, name, contact_person, phone, site_location')
          .order('name', { ascending: true }),
        supabase
          .from('generators')
          .select('id, customer_id, manufacturer, model, kva, serial_number, installation_date')
          .order('manufacturer', { ascending: true }),
        supabase
          .from('profiles')
          .select('id, full_name, phone, role, is_active')
          .eq('role', 'worker')
          .order('full_name', { ascending: true }),
        supabase.from('visit_reports').select('*'),
      ])

    if (
      visitsRes.error ||
      contractsRes.error ||
      customersRes.error ||
      generatorsRes.error ||
      workersRes.error ||
      reportsRes.error
    ) {
      setError(
        visitsRes.error?.message ||
          contractsRes.error?.message ||
          customersRes.error?.message ||
          generatorsRes.error?.message ||
          workersRes.error?.message ||
          reportsRes.error?.message ||
          'Failed to load field service operations data.'
      )
      setVisits([])
    } else {
      setVisits((visitsRes.data ?? []) as VisitView[])
      setContracts((contractsRes.data ?? []) as AmcContractView[])
      setCustomers(sortCustomersBySerial((customersRes.data ?? []) as Customer[]))
      setGenerators((generatorsRes.data ?? []) as Generator[])
      setWorkers((workersRes.data ?? []) as Profile[])
      setReports((reportsRes.data ?? []) as VisitReport[])
    }

    setLoading(false)
  }, [])

  useEffect(() => {
    void fetchData()
  }, [fetchData])

  useEffect(() => {
    return subscribeNonAmcVisitsUpdated(() => {
      void fetchData()
    })
  }, [fetchData])

  const activeWorkers = useMemo(() => workers.filter((w) => w.is_active), [workers])

  const enrichedVisits = useMemo<EnrichedVisit[]>(() => {
    const contractMap = new Map<string, AmcContractView>()
    for (const c of contracts) contractMap.set(c.id, c)

    const customerMap = new Map<string, Customer>()
    for (const c of customers) customerMap.set(c.id, c)

    const generatorMap = new Map<string, Generator>()
    for (const g of generators) generatorMap.set(g.id, g)

    const workerMap = new Map<string, Profile>()
    for (const w of workers) workerMap.set(w.id, w)

    const reportByVisit = new Map<string, VisitReport>()
    for (const r of reports) reportByVisit.set(r.visit_id, r)

    return visits.map((visit) => {
      const contract = contractMap.get(visit.contract_id) ?? null
      const customer = contract ? customerMap.get(contract.customer_id) ?? null : null
      const generator = contract ? generatorMap.get(contract.generator_id) ?? null : null
      const worker = visit.worker_id ? workerMap.get(visit.worker_id) ?? null : null
      const report = reportByVisit.get(visit.id) ?? null
      const { status: reportStatus, missingFields: missingReportFields } =
        evaluateVisitReport(report)

      return {
        visit,
        contract,
        customer,
        generator,
        worker,
        report,
        reportStatus,
        missingReportFields,
      }
    })
  }, [visits, contracts, customers, generators, workers, reports])

  // Operational KPI metrics (IST boundaries, always computed from full real dataset)
  const kpis = useMemo(() => {
    let todayScheduled = 0
    let completedToday = 0
    let inProgress = 0
    let overdue = 0
    let pending = 0
    let unassigned = 0
    let awaitingCompletion = 0
    let reportIssues = 0
    let attentionCount = 0

    const upcomingCutoff = addDaysYmd(todayIST, 7)

    for (const item of enrichedVisits) {
      const v = item.visit
      const eff = v.effective_status

      if (v.scheduled_date === todayIST) todayScheduled += 1
      if (eff === 'completed' && v.completed_at && toISTDateString(v.completed_at) === todayIST) {
        completedToday += 1
      }
      if (eff === 'in_progress') inProgress += 1
      if (eff === 'overdue' && v.status !== 'completed') overdue += 1
      if (eff === 'pending') pending += 1
      if (v.worker_id === null && eff !== 'completed') unassigned += 1
      if (eff !== 'completed') awaitingCompletion += 1

      if (eff === 'completed' && item.reportStatus !== 'complete') {
        reportIssues += 1
      }

      const isOverdue = eff === 'overdue' && v.status !== 'completed'
      const isAssignedNotStarted =
        v.worker_id !== null &&
        v.started_at === null &&
        v.status !== 'completed' &&
        v.status !== 'in_progress' &&
        v.scheduled_date <= todayIST
      const isPending = v.status === 'pending'
      const isUnassignedApproaching =
        v.worker_id === null &&
        v.status !== 'completed' &&
        v.scheduled_date >= todayIST &&
        v.scheduled_date <= upcomingCutoff
      const hasReportIssue = eff === 'completed' && item.reportStatus !== 'complete'

      if (isOverdue || isAssignedNotStarted || isPending || isUnassignedApproaching || hasReportIssue) {
        attentionCount += 1
      }
    }

    const busyWorkersToday = new Set(
      visits
        .filter((v) => v.worker_id && v.scheduled_date === todayIST && v.effective_status !== 'completed')
        .map((v) => v.worker_id as string)
    ).size

    return {
      todayScheduled,
      completedToday,
      inProgress,
      overdue,
      pending,
      unassigned,
      awaitingCompletion,
      reportIssues,
      attentionCount,
      activeWorkerCount: activeWorkers.length,
      busyWorkersToday,
    }
  }, [enrichedVisits, visits, activeWorkers.length, todayIST])

  const generatorOptions = useMemo(() => {
    if (!customerFilter) return generators
    return generators.filter((g) => g.customer_id === customerFilter)
  }, [generators, customerFilter])

  const filteredVisits = useMemo(() => {
    const q = search.trim().toLowerCase()

    return enrichedVisits.filter((item) => {
      const { visit, contract, customer, generator, worker } = item

      if (statusFilter && visit.effective_status !== statusFilter) return false
      if (workerFilter === '__unassigned__' && visit.worker_id !== null) return false
      if (workerFilter && workerFilter !== '__unassigned__' && visit.worker_id !== workerFilter) {
        return false
      }
      if (customerFilter && contract?.customer_id !== customerFilter) return false
      if (generatorFilter && contract?.generator_id !== generatorFilter) return false
      if (dateFilter && visit.scheduled_date !== dateFilter) return false

      if (q) {
        const fields = [
          `visit #${visit.visit_no}`,
          String(visit.visit_no),
          visit.scheduled_date,
          visit.effective_status,
          visit.pending_reason,
          contract?.contract_no,
          customer?.name,
          customer?.customer_code,
          customer?.site_location,
          generator?.manufacturer,
          generator?.model,
          generator?.serial_number,
          worker?.full_name,
        ]
        if (!fields.some((f) => f && f.toLowerCase().includes(q))) return false
      }

      return true
    })
  }, [
    enrichedVisits,
    search,
    statusFilter,
    workerFilter,
    customerFilter,
    generatorFilter,
    dateFilter,
  ])

  const hasActiveFilters = Boolean(
    search || statusFilter || workerFilter || customerFilter || generatorFilter || dateFilter
  )

  function setTab(nextTab: OperationsTab) {
    const next = new URLSearchParams(searchParams)
    if (nextTab === 'board') {
      next.delete('tab')
    } else {
      next.set('tab', nextTab)
    }
    setSearchParams(next, { replace: true })
  }

  function resetFilters() {
    setSearch('')
    setStatusFilter('')
    setWorkerFilter('')
    setCustomerFilter('')
    setGeneratorFilter('')
    setDateFilter('')
  }

  function handleExportFiltered() {
    exportOperationsVisitsCSV(`service-operations-${todayIST}.csv`, filteredVisits)
  }

  const dispatchPrintUrl = useMemo(() => {
    const params = new URLSearchParams()
    params.set('date', boardDate)
    if (statusFilter) params.set('status', statusFilter)
    if (workerFilter) params.set('worker', workerFilter)
    if (customerFilter) params.set('customer', customerFilter)
    if (generatorFilter) params.set('generator', generatorFilter)
    if (search.trim()) params.set('q', search.trim())
    return `/admin/service-operations/dispatch-print?${params.toString()}`
  }, [boardDate, statusFilter, workerFilter, customerFilter, generatorFilter, search])

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Service Operations</h2>
          <p className="text-sm text-slate-600">
            Daily field service control, technician workload, delay tracking, and report quality
            review (IST)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loading || filteredVisits.length === 0}
            onClick={handleExportFiltered}
            className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            Export Filtered CSV ({filteredVisits.length})
          </button>
          <Link
            to="/admin/visits"
            className="rounded-md bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            All Visits &amp; Bulk Assign →
          </Link>
        </div>
      </div>

      {loading ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">Loading field service operations...</p>
        </div>
      ) : error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 flex items-center justify-between gap-4">
          <p className="text-sm text-red-700">Failed to load service operations: {error}</p>
          <button
            type="button"
            onClick={() => void fetchData()}
            className="rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : (
        <>
          {/* 1. Service Operations KPI Cards (All clickable -> /admin/visits with filters) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={() => navigate(`/admin/visits?dateFrom=${todayIST}&dateTo=${todayIST}`)}
              className="text-left rounded-lg border border-slate-200 bg-white p-4 hover:border-slate-400 cursor-pointer"
            >
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Today&apos;s Scheduled
              </p>
              <p className="mt-1 text-2xl font-semibold text-slate-900">{kpis.todayScheduled}</p>
              <p className="mt-0.5 text-[11px] text-slate-500">View today&apos;s visits →</p>
            </button>

            <button
              type="button"
              onClick={() => navigate(`/admin/visits?completedDate=${todayIST}`)}
              className="text-left rounded-lg border border-slate-200 bg-white p-4 hover:border-emerald-400 cursor-pointer"
            >
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Completed Today
              </p>
              <p className="mt-1 text-2xl font-semibold text-emerald-700">{kpis.completedToday}</p>
              <p className="mt-0.5 text-[11px] text-slate-500">IST completed today →</p>
            </button>

            <button
              type="button"
              onClick={() => navigate('/admin/visits?status=in_progress')}
              className="text-left rounded-lg border border-slate-200 bg-white p-4 hover:border-indigo-400 cursor-pointer"
            >
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                In Progress
              </p>
              <p className="mt-1 text-2xl font-semibold text-indigo-700">{kpis.inProgress}</p>
              <p className="mt-0.5 text-[11px] text-slate-500">Active in the field →</p>
            </button>

            <button
              type="button"
              onClick={() => navigate('/admin/visits?status=overdue')}
              className="text-left rounded-lg border border-slate-200 bg-white p-4 hover:border-red-400 cursor-pointer"
            >
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Overdue Visits
              </p>
              <p className="mt-1 text-2xl font-semibold text-red-700">{kpis.overdue}</p>
              <p className="mt-0.5 text-[11px] text-slate-500">Past scheduled date →</p>
            </button>

            <button
              type="button"
              onClick={() => navigate('/admin/visits?status=pending')}
              className="text-left rounded-lg border border-slate-200 bg-white p-4 hover:border-orange-400 cursor-pointer"
            >
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Pending Visits
              </p>
              <p className="mt-1 text-2xl font-semibold text-orange-700">{kpis.pending}</p>
              <p className="mt-0.5 text-[11px] text-slate-500">Needs follow-up →</p>
            </button>

            <button
              type="button"
              onClick={() => navigate('/admin/visits?worker=__unassigned__&awaiting=1')}
              className="text-left rounded-lg border border-slate-200 bg-white p-4 hover:border-amber-400 cursor-pointer"
            >
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Unassigned Visits
              </p>
              <p className="mt-1 text-2xl font-semibold text-amber-700">{kpis.unassigned}</p>
              <p className="mt-0.5 text-[11px] text-slate-500">Needs technician →</p>
            </button>

            <button
              type="button"
              onClick={() => navigate('/admin/visits?awaiting=1')}
              className="text-left rounded-lg border border-slate-200 bg-white p-4 hover:border-slate-400 cursor-pointer"
            >
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Awaiting Completion
              </p>
              <p className="mt-1 text-2xl font-semibold text-slate-900">
                {kpis.awaitingCompletion}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">All open visits →</p>
            </button>

            <button
              type="button"
              onClick={() => setTab('workload')}
              className="text-left rounded-lg border border-slate-200 bg-white p-4 hover:border-slate-400 cursor-pointer"
            >
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Active Technicians
              </p>
              <p className="mt-1 text-2xl font-semibold text-slate-900">
                {kpis.activeWorkerCount}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {kpis.busyWorkersToday} scheduled today · View workload →
              </p>
            </button>
          </div>

          {/* 7. Operational Search & Filters */}
          <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search customer, contract, generator, worker..."
                className="lg:col-span-2 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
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
                value={workerFilter}
                onChange={(e) => setWorkerFilter(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
              >
                <option value="">All Workers</option>
                <option value="__unassigned__">Unassigned</option>
                {workers.map((w) => (
                  <option key={w.id} value={w.id}>
                    {formatWorkerDisplayName(w)}
                    {!w.is_active ? ' (Inactive)' : ''}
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
                {generatorOptions.map((g) => (
                  <option key={g.id} value={g.id}>
                    {formatGeneratorLabel(g)}
                    {g.serial_number ? ` (${g.serial_number})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-2 text-xs text-slate-600 mr-2">
                <label htmlFor="ops_date_filter">Scheduled Date:</label>
                <input
                  id="ops_date_filter"
                  type="date"
                  value={dateFilter}
                  onChange={(e) => {
                    setDateFilter(e.target.value)
                    if (e.target.value) setBoardDate(e.target.value)
                  }}
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 focus:border-slate-500 focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={() =>
                  setWorkerFilter((prev) => (prev === '__unassigned__' ? '' : '__unassigned__'))
                }
                className={`rounded-full px-2.5 py-1 text-xs font-medium border cursor-pointer ${
                  workerFilter === '__unassigned__'
                    ? 'border-amber-700 bg-amber-700 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                Unassigned
              </button>

              <button
                type="button"
                onClick={() =>
                  setStatusFilter((prev) => (prev === 'overdue' ? '' : 'overdue'))
                }
                className={`rounded-full px-2.5 py-1 text-xs font-medium border cursor-pointer ${
                  statusFilter === 'overdue'
                    ? 'border-red-700 bg-red-700 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                Overdue
              </button>

              <button
                type="button"
                onClick={() =>
                  setStatusFilter((prev) => (prev === 'pending' ? '' : 'pending'))
                }
                className={`rounded-full px-2.5 py-1 text-xs font-medium border cursor-pointer ${
                  statusFilter === 'pending'
                    ? 'border-orange-700 bg-orange-700 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                Pending
              </button>

              <button
                type="button"
                onClick={() =>
                  setStatusFilter((prev) => (prev === 'completed' ? '' : 'completed'))
                }
                className={`rounded-full px-2.5 py-1 text-xs font-medium border cursor-pointer ${
                  statusFilter === 'completed'
                    ? 'border-emerald-700 bg-emerald-700 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                Completed
              </button>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="ml-auto text-xs font-medium text-slate-700 hover:text-slate-900 underline cursor-pointer"
                >
                  Reset Filters
                </button>
              )}
            </div>
          </div>

          {/* Section Navigation Tabs */}
          <div className="border-b border-slate-200 flex flex-wrap gap-1">
            {(
              [
                { key: 'board', label: 'Daily Service Control Board' },
                {
                  key: 'workload',
                  label: `Technician Workload (${activeWorkers.length})`,
                },
                {
                  key: 'delays',
                  label: `Delays & Attention (${kpis.attentionCount})`,
                },
                {
                  key: 'quality',
                  label: `Quality Control (${kpis.reportIssues} issue${kpis.reportIssues === 1 ? '' : 's'})`,
                },
              ] as const
            ).map((tab) => {
              const active = activeTab === tab.key
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setTab(tab.key)}
                  className={`px-4 py-2.5 text-sm font-medium border-b-2 -mb-px cursor-pointer ${
                    active
                      ? 'border-slate-900 text-slate-900'
                      : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
                  }`}
                >
                  {tab.label}
                </button>
              )
            })}
          </div>

          {/* Active Tab Content */}
          {activeTab === 'board' && (
            <div className="space-y-6">
              <DailyServiceControlBoard
                selectedDate={boardDate}
                todayIST={todayIST}
                onChangeDate={(nextDate) => {
                  setBoardDate(nextDate)
                  if (dateFilter) setDateFilter(nextDate)
                }}
                filteredVisits={filteredVisits}
                onQuickAssign={(item) => setQuickAssignTarget(item)}
                printDispatchUrl={dispatchPrintUrl}
              />

              <WorkerWorkloadPanel
                activeWorkers={activeWorkers}
                visits={visits}
                todayIST={todayIST}
                compact
              />
            </div>
          )}

          {activeTab === 'workload' && (
            <WorkerWorkloadPanel
              activeWorkers={activeWorkers}
              visits={visits}
              todayIST={todayIST}
            />
          )}

          {activeTab === 'delays' && (
            <PriorityDelayPanel
              visits={filteredVisits}
              todayIST={todayIST}
              onQuickAssign={(item) => setQuickAssignTarget(item)}
            />
          )}

          {activeTab === 'quality' && <VisitQualityControlPanel visits={filteredVisits} />}
        </>
      )}

      {/* Quick Assign Modal with confirmation + advisory same-date conflict check */}
      {quickAssignTarget && (
        <QuickAssignModal
          target={quickAssignTarget}
          activeWorkers={activeWorkers}
          allVisits={visits}
          onClose={() => setQuickAssignTarget(null)}
          onAssigned={() => {
            setQuickAssignTarget(null)
            void fetchData()
          }}
        />
      )}
    </div>
  )
}
