import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { formatIndianDate, getTodayIST, toISTDateString } from '../../lib/date'
import { createWorkerVisitNotification } from '../../lib/notifications'
import type {
  AmcContractView,
  Customer,
  EffectiveVisitStatus,
  Generator,
  NonAmcVisit,
  NonAmcVisitReport,
  Profile,
  VisitReport,
  VisitStatus,
  VisitView,
} from '../../types/database'
import { StatusBadge, formatStatusLabel } from '../../components/StatusBadge'
import { PaginationBar } from '../../components/PaginationBar'
import { ConfirmDeleteModal } from '../../components/ConfirmDeleteModal'
import { DeleteActionButton } from '../../components/DeleteActionButton'
import { AmcBreakdownVisitModal } from '../../components/AmcBreakdownVisitModal'
import {
  AdminVisitStatusModal,
  type AdminVisitStatusMode,
} from '../../components/AdminVisitStatusModal'
import { VisitStatusToggle } from '../../components/VisitStatusToggle'
import { NonAmcVisitStatusToggle } from '../../components/NonAmcVisitStatusToggle'
import { sortCustomersBySerial } from '../../lib/customerSort'
import { extractNotCompletedReason, isNotCompletedVisit } from '../../lib/adminVisitStatus'
import { deleteVisitSafely, getVisitDeleteRestriction } from '../../lib/safeDelete'
import { useToast } from '../../context/ToastContext'
import {
  emitNonAmcVisitsUpdated,
  formatWorkerDisplayName,
  subscribeNonAmcVisitsUpdated,
} from '../../lib/nonAmcVisits'
import {
  evaluateVisitReport,
  exportOperationsVisitsCSV,
  formatGeneratorLabel,
  type EnrichedVisit,
} from '../../components/operations/operationsTypes'

const PAGE_SIZE = 25

const EFFECTIVE_VISIT_STATUSES: Array<EffectiveVisitStatus | 'not_completed'> = [
  'overdue',
  'scheduled',
  'assigned',
  'in_progress',
  'pending',
  'not_completed',
  'completed',
]

export function VisitsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { showToast } = useToast()

  const [visits, setVisits] = useState<VisitView[]>([])
  const [breakdownVisits, setBreakdownVisits] = useState<NonAmcVisit[]>([])
  const [breakdownReports, setBreakdownReports] = useState<NonAmcVisitReport[]>([])
  const [breakdownModalOpen, setBreakdownModalOpen] = useState(false)
  const [deleteBreakdownTarget, setDeleteBreakdownTarget] = useState<NonAmcVisit | null>(null)
  const [deletingBreakdown, setDeletingBreakdown] = useState(false)
  const [breakdownToggleTarget, setBreakdownToggleTarget] = useState<{
    visit: NonAmcVisit
    mode: 'complete' | 'not_completed'
  } | null>(null)
  const [breakdownToggleRemarks, setBreakdownToggleRemarks] = useState('')
  const [breakdownToggling, setBreakdownToggling] = useState(false)
  const [breakdownToggleError, setBreakdownToggleError] = useState<string | null>(null)
  const [contracts, setContracts] = useState<AmcContractView[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [generators, setGenerators] = useState<Generator[]>([])
  const [workers, setWorkers] = useState<Profile[]>([])
  const [reports, setReports] = useState<VisitReport[]>([])
  const [invoiceCountsByVisit, setInvoiceCountsByVisit] = useState<Map<string, number>>(new Map())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [deleteTarget, setDeleteTarget] = useState<EnrichedVisit | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [statusModal, setStatusModal] = useState<{
    item: EnrichedVisit
    mode: AdminVisitStatusMode
  } | null>(null)

  // Filters synchronized with URL query params (for KPI card deep-linking & compatibility)
  const [search, setSearch] = useState(() => searchParams.get('q') ?? '')
  const [statusFilter, setStatusFilter] = useState(() => searchParams.get('status') ?? '')
  const [customerFilter, setCustomerFilter] = useState(() => searchParams.get('customer') ?? '')
  const [generatorFilter, setGeneratorFilter] = useState(() => searchParams.get('generator') ?? '')
  const [contractFilter, setContractFilter] = useState(() => searchParams.get('contract') ?? '')
  const [workerFilter, setWorkerFilter] = useState(() => searchParams.get('worker') ?? '')
  const [dateFrom, setDateFrom] = useState(() => searchParams.get('dateFrom') ?? '')
  const [dateTo, setDateTo] = useState(() => searchParams.get('dateTo') ?? '')
  const [visitTypeFilter, setVisitTypeFilter] = useState(() => searchParams.get('type') ?? '')
  const [completedDate, setCompletedDate] = useState(() => searchParams.get('completedDate') ?? '')
  const [awaitingOnly, setAwaitingOnly] = useState(() => searchParams.get('awaiting') === '1')
  const [currentPage, setCurrentPage] = useState(1)

  // Bulk assignment state (eligible non-completed visits only)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [bulkWorkerId, setBulkWorkerId] = useState<string>('')
  const [bulkConfirmMode, setBulkConfirmMode] = useState<'assign' | 'unassign' | null>(null)
  const [bulkSaving, setBulkSaving] = useState(false)
  const [bulkSuccess, setBulkSuccess] = useState<string | null>(null)
  const [bulkError, setBulkError] = useState<string | null>(null)

  const [editingDateVisitId, setEditingDateVisitId] = useState<string | null>(null)
  const [editingDateValue, setEditingDateValue] = useState<string>('')
  const [savingDate, setSavingDate] = useState(false)

  // Sync URL params if navigated here with new query string
  useEffect(() => {
    setSearch(searchParams.get('q') ?? '')
    setStatusFilter(searchParams.get('status') ?? '')
    setCustomerFilter(searchParams.get('customer') ?? '')
    setGeneratorFilter(searchParams.get('generator') ?? '')
    setContractFilter(searchParams.get('contract') ?? '')
    setWorkerFilter(searchParams.get('worker') ?? '')
    setDateFrom(searchParams.get('dateFrom') ?? '')
    setDateTo(searchParams.get('dateTo') ?? '')
    setVisitTypeFilter(searchParams.get('type') ?? '')
    setCompletedDate(searchParams.get('completedDate') ?? '')
    setAwaitingOnly(searchParams.get('awaiting') === '1')
  }, [searchParams])

  const updateUrlParams = useCallback(
    (updates: Record<string, string | null>) => {
      const next = new URLSearchParams(searchParams)
      for (const [k, v] of Object.entries(updates)) {
        if (v && v.length > 0) {
          next.set(k, v)
        } else {
          next.delete(k)
        }
      }
      setSearchParams(next, { replace: true })
    },
    [searchParams, setSearchParams]
  )

  const fetchData = useCallback(async () => {
    setLoading(true)
    setError(null)

    const [
      visitsRes,
      contractsRes,
      customersRes,
      generatorsRes,
      workersRes,
      reportsRes,
      invRes,
      breakdownRes,
      breakdownReportsRes,
    ] = await Promise.all([
        supabase
          .from('v_visits')
          .select('*')
          .order('scheduled_date', { ascending: true })
          .order('visit_no', { ascending: true }),
        supabase
          .from('v_contracts')
          .select('id, contract_no, customer_id, generator_id, start_date, end_date, effective_status')
          .order('contract_no', { ascending: true }),
        supabase
          .from('customers')
          .select('id, name, customer_code, site_location')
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
        supabase.from('repair_invoices').select('visit_id').not('visit_id', 'is', null),
        supabase
          .from('non_amc_visits')
          .select('*')
          .order('scheduled_date', { ascending: false })
          .order('created_at', { ascending: false }),
        supabase.from('non_amc_visit_reports').select('*'),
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
          'Failed to load visits.'
      )
      setVisits([])
    } else {
      setVisits((visitsRes.data ?? []) as VisitView[])
      setBreakdownVisits(
        !breakdownRes.error && breakdownRes.data
          ? ((breakdownRes.data as NonAmcVisit[]).filter((v) => Boolean(v.contract_id)))
          : []
      )
      setBreakdownReports(
        !breakdownReportsRes.error && breakdownReportsRes.data
          ? (breakdownReportsRes.data as NonAmcVisitReport[])
          : []
      )
      setContracts((contractsRes.data ?? []) as AmcContractView[])
      setCustomers(sortCustomersBySerial((customersRes.data ?? []) as Customer[]))
      setGenerators((generatorsRes.data ?? []) as Generator[])
      setWorkers((workersRes.data ?? []) as Profile[])
      setReports((reportsRes.data ?? []) as VisitReport[])

      const invCounts = new Map<string, number>()
      if (!invRes.error && invRes.data) {
        for (const r of invRes.data as { visit_id: string | null }[]) {
          if (r.visit_id) invCounts.set(r.visit_id, (invCounts.get(r.visit_id) ?? 0) + 1)
        }
      }
      setInvoiceCountsByVisit(invCounts)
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

    const reportMap = new Map<string, VisitReport>()
    for (const r of reports) reportMap.set(r.visit_id, r)

    return visits.map((visit) => {
      const contract = contractMap.get(visit.contract_id) ?? null
      const customer = contract ? customerMap.get(contract.customer_id) ?? null : null
      const generator = contract ? generatorMap.get(contract.generator_id) ?? null : null
      const worker = visit.worker_id ? workerMap.get(visit.worker_id) ?? null : null
      const report = reportMap.get(visit.id) ?? null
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

  const generatorOptions = useMemo(() => {
    if (!customerFilter) return generators
    return generators.filter((g) => g.customer_id === customerFilter)
  }, [generators, customerFilter])

  const filteredVisits = useMemo(() => {
    if (visitTypeFilter === 'breakdown') return []
    const q = search.trim().toLowerCase()

    return enrichedVisits.filter((item) => {
      const { visit: v, contract, customer: cust, generator: gen, worker } = item

      if (statusFilter === 'not_completed') {
        if (!isNotCompletedVisit(v)) return false
      } else if (statusFilter && v.effective_status !== statusFilter) {
        return false
      }
      if (awaitingOnly && v.effective_status === 'completed') return false
      if (completedDate) {
        if (
          v.effective_status !== 'completed' ||
          !v.completed_at ||
          toISTDateString(v.completed_at) !== completedDate
        ) {
          return false
        }
      }
      if (customerFilter && contract?.customer_id !== customerFilter) return false
      if (generatorFilter && contract?.generator_id !== generatorFilter) return false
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
    enrichedVisits,
    visitTypeFilter,
    search,
    statusFilter,
    awaitingOnly,
    completedDate,
    customerFilter,
    generatorFilter,
    contractFilter,
    workerFilter,
    dateFrom,
    dateTo,
  ])

  const filteredBreakdowns = useMemo(() => {
    if (visitTypeFilter === 'regular') return []
    const q = search.trim().toLowerCase()
    const contractMap = new Map(contracts.map((c) => [c.id, c]))
    const customerMap = new Map(customers.map((c) => [c.id, c]))
    const generatorMap = new Map(generators.map((g) => [g.id, g]))
    const workerMap = new Map(workers.map((w) => [w.id, w]))
    const reportMap = new Map(breakdownReports.map((r) => [r.non_amc_visit_id, r]))

    return breakdownVisits
      .map((v) => ({
        visit: v,
        contract: v.contract_id ? contractMap.get(v.contract_id) ?? null : null,
        customer: customerMap.get(v.customer_id) ?? null,
        generator: v.generator_id ? generatorMap.get(v.generator_id) ?? null : null,
        worker: v.assigned_worker_id ? workerMap.get(v.assigned_worker_id) ?? null : null,
        report: reportMap.get(v.id) ?? null,
      }))
      .filter(({ visit: v, contract, customer: cust, generator: gen, worker }) => {
        if (statusFilter === 'not_completed') {
          if (v.status === 'completed' || v.status === 'cancelled') return false
        } else if (statusFilter === 'pending') {
          if (v.status !== 'scheduled' && v.status !== 'assigned') return false
        } else if (statusFilter && v.status !== statusFilter) {
          return false
        }
        if (awaitingOnly && (v.status === 'completed' || v.status === 'cancelled')) return false
        if (customerFilter && v.customer_id !== customerFilter) return false
        if (generatorFilter && v.generator_id !== generatorFilter) return false
        if (contractFilter && v.contract_id !== contractFilter) return false
        if (workerFilter === '__unassigned__' && v.assigned_worker_id !== null) return false
        if (
          workerFilter &&
          workerFilter !== '__unassigned__' &&
          v.assigned_worker_id !== workerFilter
        ) {
          return false
        }
        if (dateFrom && v.scheduled_date < dateFrom) return false
        if (dateTo && v.scheduled_date > dateTo) return false
        if (q) {
          const fields = [
            v.visit_code,
            'emergency breakdown',
            v.complaint_description,
            v.scheduled_date,
            v.status,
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
    breakdownVisits,
    breakdownReports,
    contracts,
    customers,
    generators,
    workers,
    visitTypeFilter,
    search,
    statusFilter,
    awaitingOnly,
    customerFilter,
    generatorFilter,
    contractFilter,
    workerFilter,
    dateFrom,
    dateTo,
  ])

  const eligibleFilteredVisits = useMemo(
    () => filteredVisits.filter((item) => item.visit.status !== 'completed'),
    [filteredVisits]
  )

  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds])

  const selectedItems = useMemo(
    () => eligibleFilteredVisits.filter((item) => selectedIdSet.has(item.visit.id)),
    [eligibleFilteredVisits, selectedIdSet]
  )

  // Live worker active workload counts for availability display
  const activeCountByWorker = useMemo(() => {
    const map = new Map<string, number>()
    for (const v of visits) {
      if (v.worker_id && v.effective_status !== 'completed') {
        map.set(v.worker_id, (map.get(v.worker_id) ?? 0) + 1)
      }
    }
    return map
  }, [visits])

  // Advisory same-date warning for bulk assign
  const sameDateWarnings = useMemo(() => {
    if (!bulkWorkerId || selectedItems.length === 0) return []

    const selectedSet = new Set(selectedItems.map((i) => i.visit.id))
    const existingByDate = new Map<string, number>()
    for (const v of visits) {
      if (
        v.worker_id === bulkWorkerId &&
        v.effective_status !== 'completed' &&
        !selectedSet.has(v.id)
      ) {
        existingByDate.set(v.scheduled_date, (existingByDate.get(v.scheduled_date) ?? 0) + 1)
      }
    }

    const selectedByDate = new Map<string, number>()
    for (const item of selectedItems) {
      selectedByDate.set(
        item.visit.scheduled_date,
        (selectedByDate.get(item.visit.scheduled_date) ?? 0) + 1
      )
    }

    const warnings: { date: string; totalOnDate: number; existingCount: number; addingCount: number }[] =
      []
    for (const [date, addingCount] of selectedByDate.entries()) {
      const existingCount = existingByDate.get(date) ?? 0
      const totalOnDate = existingCount + addingCount
      if (totalOnDate > 1) {
        warnings.push({ date, totalOnDate, existingCount, addingCount })
      }
    }

    return warnings.sort((a, b) => a.date.localeCompare(b.date))
  }, [bulkWorkerId, selectedItems, visits])

  const hasActiveFilters = Boolean(
    search ||
      statusFilter ||
      customerFilter ||
      generatorFilter ||
      contractFilter ||
      workerFilter ||
      dateFrom ||
      dateTo ||
      completedDate ||
      awaitingOnly
  )

  useEffect(() => {
    setCurrentPage(1)
  }, [
    search,
    statusFilter,
    customerFilter,
    generatorFilter,
    contractFilter,
    workerFilter,
    dateFrom,
    dateTo,
    completedDate,
    awaitingOnly,
  ])

  const totalPages = Math.max(1, Math.ceil(filteredVisits.length / PAGE_SIZE))
  const safePage = Math.min(currentPage, totalPages)
  const pagedVisits = useMemo(
    () => filteredVisits.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredVisits, safePage]
  )

  function clearFilters() {
    setSearch('')
    setStatusFilter('')
    setCustomerFilter('')
    setGeneratorFilter('')
    setContractFilter('')
    setWorkerFilter('')
    setDateFrom('')
    setDateTo('')
    setCompletedDate('')
    setAwaitingOnly(false)
    setSearchParams({}, { replace: true })
  }

  async function handleSaveScheduledDate(visit: VisitView) {
    const nextDate = editingDateValue.trim()
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDate)) {
      showToast('Please select a valid scheduled date.', 'error')
      return
    }
    if (nextDate === visit.scheduled_date) {
      setEditingDateVisitId(null)
      return
    }

    setSavingDate(true)
    const { error: updateErr } = await supabase
      .from('visits')
      .update({
        scheduled_date: nextDate,
        scheduled_date_manual: true,
        rescheduled_from: visit.rescheduled_from ?? visit.scheduled_date,
      })
      .eq('id', visit.id)

    setSavingDate(false)

    if (updateErr) {
      showToast(updateErr.message || 'Failed to update scheduled date.', 'error')
      return
    }

    setEditingDateVisitId(null)
    showToast(
      `Visit #${visit.visit_no} scheduled date updated to ${formatIndianDate(nextDate)}.`,
      'success'
    )
    void fetchData()
  }

  function toggleSelect(visitId: string) {
    setSelectedIds((prev) =>
      prev.includes(visitId) ? prev.filter((id) => id !== visitId) : [...prev, visitId]
    )
  }

  function toggleSelectAllEligible() {
    const allEligibleIds = eligibleFilteredVisits.map((i) => i.visit.id)
    const allSelected =
      allEligibleIds.length > 0 && allEligibleIds.every((id) => selectedIdSet.has(id))
    if (allSelected) {
      setSelectedIds([])
    } else {
      setSelectedIds(allEligibleIds)
    }
  }

  async function executeBulkAssignment(mode: 'assign' | 'unassign') {
    if (selectedItems.length === 0) return
    if (mode === 'assign' && !bulkWorkerId) return

    setBulkSaving(true)
    setBulkError(null)
    setBulkSuccess(null)

    const targetWorkerId = mode === 'assign' ? bulkWorkerId : null
    let updatedCount = 0
    let skippedCount = 0
    const failedMessages: string[] = []

    for (const item of selectedItems) {
      const { visit, customer, contract } = item
      if (visit.status === 'completed') {
        skippedCount += 1
        continue
      }
      if (visit.worker_id === targetWorkerId) {
        skippedCount += 1
        continue
      }

      const payload: { worker_id: string | null; status?: VisitStatus } = {
        worker_id: targetWorkerId,
      }
      if (targetWorkerId && visit.status === 'scheduled') {
        payload.status = 'assigned'
      } else if (!targetWorkerId && visit.status === 'assigned') {
        payload.status = 'scheduled'
      }

      const { error: updateErr } = await supabase
        .from('visits')
        .update(payload)
        .eq('id', visit.id)

      if (updateErr) {
        failedMessages.push(`Visit #${visit.visit_no}: ${updateErr.message}`)
        continue
      }

      updatedCount += 1

      const custLabel = customer?.name || 'Customer'
      const contractLabel = contract?.contract_no || 'AMC'
      if (targetWorkerId) {
        await createWorkerVisitNotification({
          workerId: targetWorkerId,
          type: 'visit_assigned',
          title: `New Visit Assigned: ${custLabel}`,
          body: `${contractLabel} · Visit #${visit.visit_no} scheduled for ${formatIndianDate(visit.scheduled_date)}.`,
          visitId: visit.id,
        })
      }
      if (visit.worker_id && visit.worker_id !== targetWorkerId) {
        await createWorkerVisitNotification({
          workerId: visit.worker_id,
          type: 'visit_reassigned',
          title: `Visit Reassigned: ${custLabel}`,
          body: `${contractLabel} · Visit #${visit.visit_no} (${formatIndianDate(visit.scheduled_date)}) has been reassigned.`,
          visitId: visit.id,
        })
      }
    }

    setBulkSaving(false)
    setBulkConfirmMode(null)

    if (failedMessages.length > 0) {
      setBulkError(`Some visits failed to update: ${failedMessages.slice(0, 3).join('; ')}`)
    }

    if (updatedCount > 0) {
      setBulkSuccess(
        mode === 'assign'
          ? `Assigned ${updatedCount} visit${updatedCount === 1 ? '' : 's'} successfully${
              skippedCount > 0 ? ` (${skippedCount} unchanged)` : ''
            }.`
          : `Unassigned ${updatedCount} visit${updatedCount === 1 ? '' : 's'} successfully${
              skippedCount > 0 ? ` (${skippedCount} unchanged)` : ''
            }.`
      )
      setSelectedIds([])
      setBulkWorkerId('')
      void fetchData()
    } else if (failedMessages.length === 0) {
      setBulkSuccess('Selected visits already matched the requested assignment.')
      setSelectedIds([])
    }
  }

  function handleExportCSV() {
    exportOperationsVisitsCSV(`visits-export-${getTodayIST()}.csv`, filteredVisits)
  }

  function resolveVisitRestriction(item: EnrichedVisit): string | null {
    return getVisitDeleteRestriction(item.visit, {
      hasReport: Boolean(item.report),
      linkedInvoicesCount: invoiceCountsByVisit.get(item.visit.id) ?? 0,
    })
  }

  async function handleConfirmDeleteVisit() {
    if (!deleteTarget || deleting) return
    setDeleting(true)
    setDeleteError(null)

    const result = await deleteVisitSafely(
      deleteTarget.visit,
      deleteTarget.contract?.contract_no
    )
    setDeleting(false)

    if (!result.ok) {
      setDeleteError(result.message)
      if (!result.restricted) {
        showToast(result.message, 'error')
      }
      return
    }

    const removedId = deleteTarget.visit.id
    setDeleteTarget(null)
    setSelectedIds((prev) => prev.filter((id) => id !== removedId))
    setBulkSuccess(result.message)
    showToast(result.message, 'success')
    void fetchData()
  }

  async function handleConfirmDeleteBreakdown() {
    if (!deleteBreakdownTarget || deletingBreakdown) return
    setDeletingBreakdown(true)
    const { error: delErr } = await supabase
      .from('non_amc_visits')
      .delete()
      .eq('id', deleteBreakdownTarget.id)
    setDeletingBreakdown(false)
    if (delErr) {
      showToast(delErr.message || 'Failed to delete AMC breakdown visit.', 'error')
      return
    }
    const code = deleteBreakdownTarget.visit_code
    setDeleteBreakdownTarget(null)
    emitNonAmcVisitsUpdated()
    showToast(`AMC Breakdown Visit ${code} deleted.`, 'success')
    void fetchData()
  }

  async function handleConfirmBreakdownToggle() {
    if (!breakdownToggleTarget || breakdownToggling) return
    setBreakdownToggling(true)
    setBreakdownToggleError(null)

    const { visit: bdVisit, mode } = breakdownToggleTarget
    const nextStatus = mode === 'complete' ? 'completed' : 'assigned'
    const nextPayload: Record<string, unknown> = {
      status: nextStatus,
      completed_at: mode === 'complete' ? new Date().toISOString() : null,
    }
    if (breakdownToggleRemarks.trim()) {
      nextPayload.admin_remarks = breakdownToggleRemarks.trim()
    }

    const { data, error: updErr } = await supabase
      .from('non_amc_visits')
      .update(nextPayload)
      .eq('id', bdVisit.id)
      .select('id, status, completed_at, admin_remarks')
      .maybeSingle()

    setBreakdownToggling(false)

    if (updErr || !data) {
      const msg = updErr?.message || 'Failed to update AMC breakdown visit status.'
      setBreakdownToggleError(msg)
      showToast(msg, 'error')
      return
    }

    const persisted = data as Pick<NonAmcVisit, 'id' | 'status' | 'completed_at' | 'admin_remarks'>
    setBreakdownVisits((prev) =>
      prev.map((row) =>
        row.id === persisted.id
          ? {
              ...row,
              status: persisted.status,
              completed_at: persisted.completed_at,
              admin_remarks: persisted.admin_remarks,
            }
          : row
      )
    )
    setBreakdownToggleTarget(null)
    setBreakdownToggleRemarks('')
    emitNonAmcVisitsUpdated()
    showToast(
      mode === 'complete'
        ? `${bdVisit.visit_code} marked as Completed.`
        : `${bdVisit.visit_code} marked as Not Completed.`,
      'success'
    )
    void fetchData()
  }

  const allEligibleSelected =
    eligibleFilteredVisits.length > 0 &&
    eligibleFilteredVisits.every((item) => selectedIdSet.has(item.visit.id))

  const selectedBulkWorker = activeWorkers.find((w) => w.id === bulkWorkerId) ?? null

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Visits</h2>
          <p className="text-sm text-slate-600">
            Scheduled maintenance visits, operational filters, and bulk technician assignment
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loading || filteredVisits.length === 0}
            onClick={handleExportCSV}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            Export CSV ({filteredVisits.length})
          </button>
          <button
            type="button"
            data-testid="schedule-amc-breakdown-btn"
            onClick={() => setBreakdownModalOpen(true)}
            className="rounded-md bg-red-700 px-3.5 py-2 text-sm font-semibold text-white hover:bg-red-800 cursor-pointer"
          >
            + Schedule AMC Breakdown
          </button>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              updateUrlParams({ q: e.target.value })
            }}
            placeholder="Search contract, customer, generator, worker..."
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
          />

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value)
              updateUrlParams({ status: e.target.value })
            }}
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
            onChange={(e) => {
              setCustomerFilter(e.target.value)
              setGeneratorFilter('')
              updateUrlParams({ customer: e.target.value, generator: null })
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
              updateUrlParams({ generator: e.target.value })
            }}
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

          <select
            value={contractFilter}
            onChange={(e) => {
              setContractFilter(e.target.value)
              updateUrlParams({ contract: e.target.value })
            }}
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
            onChange={(e) => {
              setWorkerFilter(e.target.value)
              updateUrlParams({ worker: e.target.value })
            }}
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
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <label htmlFor="visit_from">Scheduled from:</label>
            <input
              id="visit_from"
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value)
                updateUrlParams({ dateFrom: e.target.value })
              }}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <label htmlFor="visit_to">to:</label>
            <input
              id="visit_to"
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value)
                updateUrlParams({ dateTo: e.target.value })
              }}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-600">
            <label htmlFor="visit_type_filter">Visit type:</label>
            <select
              id="visit_type_filter"
              aria-label="Filter by visit type"
              value={visitTypeFilter}
              onChange={(e) => {
                setVisitTypeFilter(e.target.value)
                updateUrlParams({ type: e.target.value || null })
              }}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
            >
              <option value="">All Visit Types</option>
              <option value="regular">Regular AMC</option>
              <option value="breakdown">Emergency Breakdown</option>
            </select>
          </div>

          <button
            type="button"
            onClick={() => {
              const next = workerFilter === '__unassigned__' ? '' : '__unassigned__'
              setWorkerFilter(next)
              updateUrlParams({ worker: next || null })
            }}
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
            onClick={() => {
              const next = statusFilter === 'overdue' ? '' : 'overdue'
              setStatusFilter(next)
              updateUrlParams({ status: next || null })
            }}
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
            onClick={() => {
              const next = !awaitingOnly
              setAwaitingOnly(next)
              updateUrlParams({ awaiting: next ? '1' : null })
            }}
            className={`rounded-full px-2.5 py-1 text-xs font-medium border cursor-pointer ${
              awaitingOnly
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            Awaiting Completion
          </button>

          {completedDate && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800">
              Completed on {formatIndianDate(completedDate)}
              <button
                type="button"
                onClick={() => {
                  setCompletedDate('')
                  updateUrlParams({ completedDate: null })
                }}
                className="underline cursor-pointer"
              >
                ×
              </button>
            </span>
          )}

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="ml-auto text-xs font-medium text-slate-700 hover:text-slate-900 underline cursor-pointer"
            >
              Reset Filters
            </button>
          )}
        </div>
      </div>

      {bulkSuccess && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800 flex items-center justify-between">
          <span>{bulkSuccess}</span>
          <button
            type="button"
            onClick={() => setBulkSuccess(null)}
            className="text-xs underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {bulkError && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700"
        >
          {bulkError}
        </div>
      )}

      {/* Bulk Assignment Toolbar (non-completed visits only) */}
      {selectedItems.length > 0 && (
        <div className="rounded-lg border border-slate-300 bg-slate-50 p-4 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="text-sm font-medium text-slate-900">
              {selectedItems.length} eligible visit{selectedItems.length === 1 ? '' : 's'} selected
              <span className="ml-2 text-xs font-normal text-slate-500">
                (Completed visits are automatically excluded)
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Select technician for bulk assignment"
                value={bulkWorkerId}
                onChange={(e) => setBulkWorkerId(e.target.value)}
                disabled={bulkSaving}
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
              >
                <option value="">Choose active technician...</option>
                {activeWorkers.map((w) => {
                  const load = activeCountByWorker.get(w.id) ?? 0
                  return (
                    <option key={w.id} value={w.id}>
                      {formatWorkerDisplayName(w)} ({load} active)
                    </option>
                  )
                })}
              </select>

              <button
                type="button"
                disabled={!bulkWorkerId || bulkSaving}
                onClick={() => setBulkConfirmMode('assign')}
                className="rounded-md bg-slate-900 px-3.5 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                Assign / Reassign Selected
              </button>

              <button
                type="button"
                disabled={bulkSaving}
                onClick={() => setBulkConfirmMode('unassign')}
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
              >
                Unassign Selected
              </button>

              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 underline px-1 cursor-pointer"
              >
                Clear Selection
              </button>
            </div>
          </div>

          {sameDateWarnings.length > 0 && selectedBulkWorker && (
            <div className="rounded-md border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
              <strong>Advisory — Same-Date Workload:</strong>{' '}
              {formatWorkerDisplayName(selectedBulkWorker, 'Selected technician')} will have multiple visits on:{' '}
              {sameDateWarnings
                .map(
                  (w) =>
                    `${formatIndianDate(w.date)} (${w.totalOnDate} total: ${w.existingCount} existing + ${w.addingCount} selected)`
                )
                .join('; ')}
              . You may still proceed if intended.
            </div>
          )}
        </div>
      )}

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
      ) : visits.length === 0 && breakdownVisits.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">
            No visits found. Generate visits from an AMC Contract detail page or schedule an AMC Breakdown.
          </p>
        </div>
      ) : filteredVisits.length === 0 && filteredBreakdowns.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">No visits match the selected filters.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3 w-10">
                  <input
                    type="checkbox"
                    aria-label="Select all eligible non-completed visits"
                    checked={allEligibleSelected}
                    disabled={eligibleFilteredVisits.length === 0}
                    onChange={toggleSelectAllEligible}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                </th>
                <th className="px-4 py-3">Visit #</th>
                <th className="px-4 py-3">Scheduled Date</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Generator</th>
                <th className="px-4 py-3">Contract</th>
                <th className="px-4 py-3">Assigned Worker</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {safePage === 1 &&
                filteredBreakdowns.map(({ visit: bd, contract, customer: cust, generator: gen, worker, report }) => (
                  <tr
                    key={`bd-${bd.id}`}
                    data-testid={`amc-breakdown-row-${bd.visit_code}`}
                    className="bg-orange-50/40 hover:bg-orange-50/80"
                  >
                    <td className="px-4 py-3">
                      <span
                        title="AMC Emergency Breakdown"
                        className="inline-block h-2.5 w-2.5 rounded-full bg-red-600"
                      />
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="flex flex-col gap-1">
                        <Link
                          to={`/admin/non-amc-visits/${bd.id}`}
                          className="font-bold text-slate-900 underline decoration-orange-400 hover:decoration-slate-900"
                        >
                          {bd.visit_code}
                        </Link>
                        <div className="flex items-center gap-1">
                          <span className="inline-flex items-center rounded bg-orange-600 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">
                            Emergency Breakdown
                          </span>
                          <span className="inline-flex items-center rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">
                            {bd.priority.toUpperCase()}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      <span>{formatIndianDate(bd.scheduled_date)}</span>
                      {bd.scheduled_time && (
                        <span className="block text-xs text-slate-500">{bd.scheduled_time}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {cust ? (
                        <Link to={`/admin/customers/${cust.id}`} className="hover:underline">
                          {cust.name}
                        </Link>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{formatGeneratorLabel(gen)}</td>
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
                      {worker ? formatWorkerDisplayName(worker) : 'Unassigned'}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <StatusBadge status={bd.status} />
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-3">
                        <NonAmcVisitStatusToggle
                          visit={bd}
                          disabled={breakdownToggling}
                          onRequestComplete={() => {
                            setBreakdownToggleError(null)
                            setBreakdownToggleRemarks('')
                            setBreakdownToggleTarget({ visit: bd, mode: 'complete' })
                          }}
                          onRequestNotCompleted={() => {
                            setBreakdownToggleError(null)
                            setBreakdownToggleRemarks('')
                            setBreakdownToggleTarget({ visit: bd, mode: 'not_completed' })
                          }}
                        />
                        {report && (
                          <Link
                            to={`/admin/non-amc-visits/${bd.id}/pdf`}
                            className="text-xs font-semibold text-emerald-700 hover:underline"
                          >
                            PDF
                          </Link>
                        )}
                        <Link
                          to={`/admin/non-amc-visits/${bd.id}`}
                          className="text-slate-700 hover:text-slate-900 font-medium"
                        >
                          View
                        </Link>
                        <DeleteActionButton
                          recordLabel={`AMC Breakdown ${bd.visit_code}`}
                          onClick={() => setDeleteBreakdownTarget(bd)}
                        />
                      </div>
                    </td>
                  </tr>
                ))}

              {pagedVisits.map((item) => {
                const { visit, contract, customer: cust, generator: gen, worker } = item
                const isCompleted = visit.status === 'completed'
                const isChecked = selectedIdSet.has(visit.id)

                return (
                  <tr
                    key={visit.id}
                    className={isChecked ? 'bg-slate-50' : 'hover:bg-slate-50'}
                  >
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        aria-label={`Select Visit #${visit.visit_no}`}
                        checked={isChecked}
                        disabled={isCompleted}
                        onChange={() => toggleSelect(visit.id)}
                        className="h-4 w-4 rounded border-slate-300 disabled:opacity-30"
                      />
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">
                      <Link
                        to={`/admin/visits/${visit.id}`}
                        className="underline decoration-slate-300 hover:decoration-slate-900"
                      >
                        Visit #{visit.visit_no}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      {editingDateVisitId === visit.id ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="date"
                            aria-label={`Scheduled date for Visit #${visit.visit_no}`}
                            value={editingDateValue}
                            disabled={savingDate}
                            onChange={(e) => setEditingDateValue(e.target.value)}
                            className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
                          />
                          <button
                            type="button"
                            disabled={savingDate}
                            onClick={() => void handleSaveScheduledDate(visit)}
                            className="rounded bg-slate-900 px-2 py-1 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                          >
                            {savingDate ? 'Saving...' : 'Save'}
                          </button>
                          <button
                            type="button"
                            disabled={savingDate}
                            onClick={() => setEditingDateVisitId(null)}
                            className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-2">
                          <span>{formatIndianDate(visit.scheduled_date)}</span>
                          <button
                            type="button"
                            aria-label={`Edit scheduled date for Visit #${visit.visit_no}`}
                            onClick={() => {
                              setEditingDateVisitId(visit.id)
                              setEditingDateValue(visit.scheduled_date)
                            }}
                            className="text-xs font-medium text-slate-600 hover:text-slate-900 underline cursor-pointer"
                          >
                            Edit
                          </button>
                        </div>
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
                    <td className="px-4 py-3 text-slate-700">{formatGeneratorLabel(gen)}</td>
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
                      {worker ? (
                        <Link to={`/admin/workers/${worker.id}`} className="hover:underline">
                          {formatWorkerDisplayName(worker)}
                        </Link>
                      ) : (
                        <span className="text-amber-700 font-medium">Unassigned</span>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {isNotCompletedVisit(visit) ? (
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1">
                            <StatusBadge status="not_completed" />
                            {visit.effective_status === 'overdue' && (
                              <StatusBadge status="overdue" />
                            )}
                          </div>
                          {extractNotCompletedReason(visit.pending_reason) && (
                            <p
                              className="text-xs text-slate-600 max-w-[180px] truncate"
                              title={extractNotCompletedReason(visit.pending_reason)}
                            >
                              {extractNotCompletedReason(visit.pending_reason)}
                            </p>
                          )}
                        </div>
                      ) : (
                        <StatusBadge status={visit.effective_status} />
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-3">
                        <VisitStatusToggle
                          visit={visit}
                          onRequestComplete={() => setStatusModal({ item, mode: 'complete' })}
                          onRequestNotCompleted={() =>
                            setStatusModal({ item, mode: 'not_completed' })
                          }
                        />
                        <Link
                          to={`/admin/visits/${visit.id}`}
                          className="text-slate-700 hover:text-slate-900 font-medium"
                        >
                          View
                        </Link>
                        <DeleteActionButton
                          recordLabel={
                            contract
                              ? `${contract.contract_no} Visit #${visit.visit_no}`
                              : `Visit #${visit.visit_no}`
                          }
                          restrictedReason={resolveVisitRestriction(item)}
                          onClick={() => {
                            setDeleteError(null)
                            setDeleteTarget(item)
                          }}
                        />
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {!loading && !error && filteredVisits.length > 0 && (
        <PaginationBar
          currentPage={safePage}
          totalItems={filteredVisits.length}
          pageSize={PAGE_SIZE}
          onPageChange={setCurrentPage}
          itemLabel="visits"
        />
      )}

      {/* Confirmation Dialog for Bulk Assignment / Unassignment */}
      {bulkConfirmMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white shadow-lg p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">
              {bulkConfirmMode === 'assign'
                ? 'Confirm Bulk Technician Assignment'
                : 'Confirm Bulk Unassignment'}
            </h3>
            <p className="text-sm text-slate-600">
              {bulkConfirmMode === 'assign' ? (
                <>
                  Assign{' '}
                  <span className="font-semibold text-slate-900">
                    {selectedItems.length} visit{selectedItems.length === 1 ? '' : 's'}
                  </span>{' '}
                  to{' '}
                  <span className="font-semibold text-slate-900">
                    {formatWorkerDisplayName(selectedBulkWorker, 'selected technician')}
                  </span>
                  ? Scheduled visits will move to <strong>Assigned</strong>; in-progress and pending
                  statuses will be preserved.
                </>
              ) : (
                <>
                  Remove assigned technicians from{' '}
                  <span className="font-semibold text-slate-900">
                    {selectedItems.length} visit{selectedItems.length === 1 ? '' : 's'}
                  </span>
                  ? Assigned visits will return to <strong>Scheduled</strong>.
                </>
              )}
            </p>

            {bulkConfirmMode === 'assign' && sameDateWarnings.length > 0 && (
              <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                Advisory: Same-date overlap detected on{' '}
                {sameDateWarnings.map((w) => formatIndianDate(w.date)).join(', ')}.
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={bulkSaving}
                onClick={() => setBulkConfirmMode(null)}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={bulkSaving}
                onClick={() => void executeBulkAssignment(bulkConfirmMode)}
                className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                {bulkSaving ? 'Updating...' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}

      <AdminVisitStatusModal
        open={Boolean(statusModal)}
        mode={statusModal?.mode ?? 'complete'}
        visit={statusModal?.item.visit ?? null}
        contractNo={statusModal?.item.contract?.contract_no ?? null}
        customerName={statusModal?.item.customer?.name ?? null}
        onCancel={() => setStatusModal(null)}
        onUpdated={(message) => {
          const updatedId = statusModal?.item.visit.id
          const wasCompleted = statusModal?.mode === 'complete'
          setStatusModal(null)
          if (wasCompleted && updatedId) {
            setSelectedIds((prev) => prev.filter((id) => id !== updatedId))
          }
          showToast(message, 'success')
          void fetchData()
        }}
      />

      {breakdownModalOpen && (
        <AmcBreakdownVisitModal
          onClose={() => setBreakdownModalOpen(false)}
          onSaved={(_saved, message) => {
            setBreakdownModalOpen(false)
            showToast(message, 'success')
            void fetchData()
          }}
        />
      )}

      {breakdownToggleTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white shadow-lg p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">
              {breakdownToggleTarget.mode === 'complete'
                ? `Mark ${breakdownToggleTarget.visit.visit_code} as Completed?`
                : `Mark ${breakdownToggleTarget.visit.visit_code} as Not Completed?`}
            </h3>
            <p className="text-sm text-slate-600">
              {breakdownToggleTarget.mode === 'complete'
                ? `Confirm marking ${breakdownToggleTarget.visit.visit_code} as Completed. This removes it from active urgent queues on both Admin and Worker dashboards.`
                : `Confirm marking ${breakdownToggleTarget.visit.visit_code} as Not Completed. It will return to active status.`}
            </p>
            <div>
              <label
                htmlFor="amc-bd-toggle-remarks"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                {breakdownToggleTarget.mode === 'complete'
                  ? 'Completion Remarks (Optional)'
                  : 'Reason / Remarks (Optional)'}
              </label>
              <textarea
                id="amc-bd-toggle-remarks"
                rows={2}
                value={breakdownToggleRemarks}
                onChange={(e) => setBreakdownToggleRemarks(e.target.value)}
                disabled={breakdownToggling}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
              />
            </div>
            {breakdownToggleError && (
              <p className="text-xs text-red-600">{breakdownToggleError}</p>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={breakdownToggling}
                onClick={() => setBreakdownToggleTarget(null)}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={breakdownToggling}
                onClick={() => void handleConfirmBreakdownToggle()}
                className={
                  breakdownToggleTarget.mode === 'complete'
                    ? 'rounded-md bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 cursor-pointer'
                    : 'rounded-md bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 cursor-pointer'
                }
              >
                {breakdownToggling
                  ? 'Updating...'
                  : breakdownToggleTarget.mode === 'complete'
                    ? 'Confirm Completed'
                    : 'Confirm Not Completed'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDeleteModal
        open={Boolean(deleteBreakdownTarget)}
        recordName={
          deleteBreakdownTarget ? `AMC Breakdown ${deleteBreakdownTarget.visit_code}` : 'Breakdown Visit'
        }
        recordDetails={
          deleteBreakdownTarget
            ? `Scheduled: ${formatIndianDate(deleteBreakdownTarget.scheduled_date)}${deleteBreakdownTarget.scheduled_time ? ` · ${deleteBreakdownTarget.scheduled_time}` : ''}`
            : null
        }
        deleting={deletingBreakdown}
        onCancel={() => setDeleteBreakdownTarget(null)}
        onConfirm={() => void handleConfirmDeleteBreakdown()}
      />

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        recordName={
          deleteTarget
            ? deleteTarget.contract
              ? `${deleteTarget.contract.contract_no} — Visit #${deleteTarget.visit.visit_no}`
              : `Visit #${deleteTarget.visit.visit_no}`
            : 'Visit'
        }
        recordDetails={
          deleteTarget
            ? [
                deleteTarget.customer ? `Customer: ${deleteTarget.customer.name}` : null,
                `Scheduled: ${formatIndianDate(deleteTarget.visit.scheduled_date)}`,
              ]
                .filter(Boolean)
                .join(' · ')
            : null
        }
        restrictedReason={deleteTarget ? resolveVisitRestriction(deleteTarget) : null}
        error={deleteError}
        deleting={deleting}
        onCancel={() => {
          setDeleteTarget(null)
          setDeleteError(null)
        }}
        onConfirm={() => void handleConfirmDeleteVisit()}
      />
    </div>
  )
}
