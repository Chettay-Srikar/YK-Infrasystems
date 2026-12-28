import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { supabase } from '../../lib/supabase'
import { derivePaymentSummary, formatINR } from '../../lib/currency'
import { formatIndianDate, getCurrentMonthIST } from '../../lib/date'
import {
  formatTimePending,
  formatWorkerDisplayName,
  isActiveNonAmcVisit,
  sortNonAmcVisitsByUrgency,
  subscribeNonAmcVisitsUpdated,
} from '../../lib/nonAmcVisits'
import {
  isLowStockMaterial,
  subscribeInventoryUpdated,
} from '../../lib/inventoryAlerts'
import { formatGeneratorLabel } from '../../components/operations/operationsTypes'
import { StatusBadge } from '../../components/StatusBadge'
import type {
  Customer,
  Generator,
  Material,
  NonAmcVisit,
  NonAmcVisitReport,
  Profile,
} from '../../types/database'

interface UrgentNonAmcItem {
  visit: NonAmcVisit
  customerName: string
  generatorLabel: string
  workerName: string | null
  report: NonAmcVisitReport | null
}

interface AmcBreakdownSummary {
  pending: number
  inProgress: number
  reportsSubmitted: number
  completed: number
}

interface DashboardMetrics {
  totalContracts: number
  activeContracts: number
  expiringContracts: number
  expiredContracts: number
  scheduledVisits: number
  overdueVisits: number
  totalCollections: number
  collectionsThisMonth: number
  outstandingAmount: number
  outstandingInvoiceCount: number
}

export function DashboardPage() {
  const { profile, user, loading: authLoading } = useAuth()
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null)
  const [urgentNonAmcVisits, setUrgentNonAmcVisits] = useState<UrgentNonAmcItem[]>([])
  const [urgentAmcBreakdowns, setUrgentAmcBreakdowns] = useState<UrgentNonAmcItem[]>([])
  const [amcBreakdownStats, setAmcBreakdownStats] = useState<AmcBreakdownSummary>({
    pending: 0,
    inProgress: 0,
    reportsSubmitted: 0,
    completed: 0,
  })
  const [lowStockMaterials, setLowStockMaterials] = useState<
    Pick<Material, 'id' | 'name' | 'part_no' | 'stock_quantity' | 'is_active'>[]
  >([])
  const [nonAmcError, setNonAmcError] = useState<string | null>(null)
  const [loadingMetrics, setLoadingMetrics] = useState(true)
  const [metricsError, setMetricsError] = useState<string | null>(null)

  const fetchMetrics = useCallback(async () => {
    if (authLoading || !user?.id) return
    setLoadingMetrics(true)
    setMetricsError(null)
    setNonAmcError(null)

    const currentMonthIST = getCurrentMonthIST()

    const [
      contractsRes,
      visitsRes,
      paymentsRes,
      invoicesRes,
      nonAmcRes,
      nonAmcReportsRes,
      customersRes,
      generatorsRes,
      workersRes,
      materialsRes,
    ] = await Promise.all([
      supabase.from('v_contracts').select('effective_status'),
      supabase.from('v_visits').select('effective_status'),
      supabase.from('payments').select('invoice_id, amount, paid_on'),
      supabase.from('repair_invoices').select('id, total').eq('status', 'approved'),
      supabase
        .from('non_amc_visits')
        .select('*')
        .order('scheduled_date', { ascending: true })
        .order('created_at', { ascending: false }),
      supabase.from('non_amc_visit_reports').select('*'),
      supabase.from('customers').select('id, name'),
      supabase.from('generators').select('id, manufacturer, model, kva, serial_number'),
      supabase.from('profiles').select('id, full_name, phone').eq('role', 'worker'),
      supabase
        .from('materials')
        .select('id, name, part_no, stock_quantity, is_active')
        .eq('is_active', true)
        .order('stock_quantity', { ascending: true })
        .order('name', { ascending: true }),
    ])

    if (contractsRes.error || visitsRes.error || paymentsRes.error || invoicesRes.error) {
      setMetricsError(
        contractsRes.error?.message ||
          visitsRes.error?.message ||
          paymentsRes.error?.message ||
          invoicesRes.error?.message ||
          'Failed to load summary metrics.'
      )
      setMetrics(null)
    } else {
      const contracts = (contractsRes.data ?? []) as { effective_status: string }[]
      const visits = (visitsRes.data ?? []) as { effective_status: string }[]
      const payments = (paymentsRes.data ?? []) as {
        invoice_id: string | null
        amount: number
        paid_on: string
      }[]
      const approvedInvoices = (invoicesRes.data ?? []) as { id: string; total: number }[]

      const paymentsByInvoice = new Map<string, { amount: number }[]>()
      for (const p of payments) {
        if (!p.invoice_id) continue
        const list = paymentsByInvoice.get(p.invoice_id) ?? []
        list.push(p)
        paymentsByInvoice.set(p.invoice_id, list)
      }

      const totalCollections =
        Math.round(payments.reduce((sum, p) => sum + Number(p.amount ?? 0), 0) * 100) / 100
      const collectionsThisMonth =
        Math.round(
          payments
            .filter((p) => p.paid_on.startsWith(currentMonthIST))
            .reduce((sum, p) => sum + Number(p.amount ?? 0), 0) * 100
        ) / 100
      let outstandingInvoiceCount = 0
      const outstandingAmount =
        Math.round(
          approvedInvoices.reduce((sum, inv) => {
            const { balanceDue } = derivePaymentSummary(
              inv.total,
              paymentsByInvoice.get(inv.id) ?? []
            )
            if (balanceDue > 0) outstandingInvoiceCount += 1
            return sum + balanceDue
          }, 0) * 100
        ) / 100

      setMetrics({
        totalContracts: contracts.length,
        activeContracts: contracts.filter((c) => c.effective_status === 'active').length,
        expiringContracts: contracts.filter((c) => c.effective_status === 'expiring_soon').length,
        expiredContracts: contracts.filter((c) => c.effective_status === 'expired').length,
        scheduledVisits: visits.filter(
          (v) => v.effective_status === 'scheduled' || v.effective_status === 'assigned'
        ).length,
        overdueVisits: visits.filter((v) => v.effective_status === 'overdue').length,
        totalCollections,
        collectionsThisMonth,
        outstandingAmount,
        outstandingInvoiceCount,
      })

      if (!nonAmcRes.error && nonAmcRes.data) {
        const custMap = new Map(
          ((customersRes.data ?? []) as Pick<Customer, 'id' | 'name'>[]).map((c) => [c.id, c.name])
        )
        const genMap = new Map(
          ((generatorsRes.data ?? []) as Generator[]).map((g) => [g.id, g])
        )
        const workerMap = new Map(
          ((workersRes.data ?? []) as Pick<Profile, 'id' | 'full_name' | 'phone'>[]).map((w) => [
            w.id,
            formatWorkerDisplayName(w),
          ])
        )
        const reportMap = new Map(
          ((nonAmcReportsRes.data ?? []) as NonAmcVisitReport[]).map((r) => [
            r.non_amc_visit_id,
            r,
          ])
        )

        const allUrgentRaw = (nonAmcRes.data ?? []) as NonAmcVisit[]
        const pureNonAmc = allUrgentRaw.filter((v) => !v.contract_id)
        const amcBreakdowns = allUrgentRaw.filter((v) => Boolean(v.contract_id))

        const toUrgentItem = (visit: NonAmcVisit): UrgentNonAmcItem => ({
          visit,
          customerName: custMap.get(visit.customer_id) || 'Customer',
          generatorLabel: formatGeneratorLabel(
            visit.generator_id ? genMap.get(visit.generator_id) ?? null : null
          ),
          workerName: visit.assigned_worker_id
            ? workerMap.get(visit.assigned_worker_id) ?? null
            : null,
          report: reportMap.get(visit.id) ?? null,
        })

        const activeUrgent = sortNonAmcVisitsByUrgency(
          pureNonAmc.filter(isActiveNonAmcVisit)
        ).map(toUrgentItem)

        const activeBreakdowns = sortNonAmcVisitsByUrgency(
          amcBreakdowns.filter(isActiveNonAmcVisit)
        ).map(toUrgentItem)

        setUrgentNonAmcVisits(activeUrgent)
        setUrgentAmcBreakdowns(activeBreakdowns)
        setAmcBreakdownStats({
          pending: amcBreakdowns.filter(
            (v) => v.status === 'scheduled' || v.status === 'assigned'
          ).length,
          inProgress: amcBreakdowns.filter((v) => v.status === 'in_progress').length,
          reportsSubmitted: amcBreakdowns.filter(
            (v) => v.status === 'report_submitted' || v.status === 'under_admin_review'
          ).length,
          completed: amcBreakdowns.filter((v) => v.status === 'completed').length,
        })
        setNonAmcError(null)
      } else {
        setUrgentNonAmcVisits([])
        setUrgentAmcBreakdowns([])
        setAmcBreakdownStats({ pending: 0, inProgress: 0, reportsSubmitted: 0, completed: 0 })
        if (nonAmcRes.error) {
          setNonAmcError(nonAmcRes.error.message || 'Failed to load Non-AMC visits.')
        }
      }

      if (!materialsRes.error && materialsRes.data) {
        const lowItems = (
          materialsRes.data as Pick<
            Material,
            'id' | 'name' | 'part_no' | 'stock_quantity' | 'is_active'
          >[]
        )
          .filter(isLowStockMaterial)
          .sort(
            (a, b) =>
              Number(a.stock_quantity ?? 0) - Number(b.stock_quantity ?? 0) ||
              a.name.localeCompare(b.name)
          )
        setLowStockMaterials(lowItems)
      } else {
        setLowStockMaterials([])
      }
    }

    setLoadingMetrics(false)
  }, [authLoading, user?.id])

  useEffect(() => {
    if (authLoading || !user?.id) return
    void fetchMetrics()
  }, [authLoading, user?.id, fetchMetrics])

  useEffect(() => {
    if (authLoading || !user?.id) return
    const unsubNonAmc = subscribeNonAmcVisitsUpdated(() => {
      void fetchMetrics()
    })
    const unsubInventory = subscribeInventoryUpdated(() => {
      void fetchMetrics()
    })
    return () => {
      unsubNonAmc()
      unsubInventory()
    }
  }, [authLoading, user?.id, fetchMetrics])

  if (authLoading) {
    return <p className="text-sm text-slate-600">Loading dashboard...</p>
  }

  if (!profile) {
    return (
      <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        Unable to load your profile information.
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-slate-900">Dashboard</h2>
        <p className="text-sm text-slate-600">
          Signed in as{' '}
          <span className="font-medium text-slate-900">{profile.full_name || user?.email}</span> (
          <span className="capitalize">{profile.role}</span>)
        </p>
      </div>

      {loadingMetrics ? (
        <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
          Loading summary...
        </div>
      ) : metricsError ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 flex items-center justify-between gap-4">
          <p className="text-sm text-red-700">Failed to load dashboard metrics: {metricsError}</p>
          <button
            type="button"
            onClick={() => void fetchMetrics()}
            className="rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : metrics ? (
        <div className="space-y-6">
          {/* AMC EMERGENCY BREAKDOWN VISITS SUMMARY & URGENT QUEUE */}
          <section
            data-testid="admin-amc-breakdown-section"
            className="space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
                AMC Emergency Breakdown Visits
              </h3>
              <Link
                to="/admin/visits?type=breakdown"
                className="text-xs font-medium text-red-700 hover:text-red-900 underline"
              >
                View All AMC Breakdowns →
              </Link>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <Link
                to="/admin/visits?type=breakdown"
                className="block rounded-lg border border-orange-200 bg-white p-4 hover:border-orange-300"
              >
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Pending AMC Breakdowns
                </p>
                <p
                  data-testid="kpi-amc-bd-pending"
                  className="mt-1.5 text-2xl font-semibold text-red-700"
                >
                  {amcBreakdownStats.pending}
                </p>
              </Link>

              <Link
                to="/admin/visits?type=breakdown"
                className="block rounded-lg border border-slate-200 bg-white p-4 hover:border-slate-300"
              >
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  In Progress Breakdowns
                </p>
                <p
                  data-testid="kpi-amc-bd-in-progress"
                  className="mt-1.5 text-2xl font-semibold text-amber-700"
                >
                  {amcBreakdownStats.inProgress}
                </p>
              </Link>

              <Link
                to="/admin/visits?type=breakdown"
                className="block rounded-lg border border-slate-200 bg-white p-4 hover:border-slate-300"
              >
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Breakdown Reports Submitted
                </p>
                <p
                  data-testid="kpi-amc-bd-submitted"
                  className="mt-1.5 text-2xl font-semibold text-blue-700"
                >
                  {amcBreakdownStats.reportsSubmitted}
                </p>
              </Link>

              <Link
                to="/admin/visits?type=breakdown"
                className="block rounded-lg border border-slate-200 bg-white p-4 hover:border-slate-300"
              >
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Completed AMC Breakdowns
                </p>
                <p
                  data-testid="kpi-amc-bd-completed"
                  className="mt-1.5 text-2xl font-semibold text-emerald-700"
                >
                  {amcBreakdownStats.completed}
                </p>
              </Link>
            </div>

            {urgentAmcBreakdowns.length > 0 && (
              <div
                data-testid="admin-urgent-amc-breakdown-queue"
                className="rounded-lg border-2 border-orange-300 bg-orange-50/50 p-4 sm:p-5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex h-2.5 w-2.5 rounded-full bg-orange-600" aria-hidden="true" />
                    <h4 className="text-sm font-bold uppercase tracking-wide text-orange-900">
                      URGENT AMC BREAKDOWN QUEUE ({urgentAmcBreakdowns.length})
                    </h4>
                  </div>
                  <Link
                    to="/admin/visits?type=breakdown"
                    className="text-xs font-semibold text-orange-900 hover:underline"
                  >
                    Manage in AMC Visits →
                  </Link>
                </div>

                <div className="space-y-2.5">
                  {urgentAmcBreakdowns.map(
                    ({ visit, customerName, generatorLabel, workerName, report }) => (
                      <div
                        key={visit.id}
                        className="rounded-md border border-orange-200 bg-white p-3.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold text-slate-900">
                              {visit.visit_code}
                            </span>
                            <span className="rounded bg-orange-600 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">
                              Emergency Breakdown
                            </span>
                            <span className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">
                              {visit.priority.toUpperCase()}
                            </span>
                            <StatusBadge status={visit.status} />
                          </div>
                          <p className="text-sm font-semibold text-slate-900">
                            {customerName}{' '}
                            <span className="font-normal text-slate-500">· {generatorLabel}</span>
                          </p>
                          {visit.complaint_description && (
                            <p className="text-xs text-slate-700 line-clamp-2">
                              {visit.complaint_description}
                            </p>
                          )}
                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                            <span>
                              Worker:{' '}
                              <strong className={workerName ? 'text-slate-800' : 'text-amber-700'}>
                                {workerName || 'Unassigned'}
                              </strong>
                            </span>
                            <span>
                              Scheduled: {formatIndianDate(visit.scheduled_date)}
                              {visit.scheduled_time ? ` · ${visit.scheduled_time}` : ''}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {report && (
                            <Link
                              to={`/admin/non-amc-visits/${visit.id}/pdf`}
                              className="rounded-md border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                            >
                              Breakdown FSR PDF ({report.fsr_no})
                            </Link>
                          )}
                          <Link
                            to={`/admin/non-amc-visits/${visit.id}`}
                            className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                          >
                            View Visit
                          </Link>
                        </div>
                      </div>
                    )
                  )}
                </div>
              </div>
            )}
          </section>

          {/* PRIORITY 1: URGENT NON-AMC VISITS (Rendered ONLY when at least one active Non-AMC visit exists) */}
          {nonAmcError && (
            <div className="flex items-center justify-between gap-3 rounded-md border border-red-300 bg-red-50 px-4 py-2.5 text-xs text-red-700">
              <span>Unable to load Non-AMC visits: {nonAmcError}</span>
              <button
                type="button"
                onClick={() => void fetchMetrics()}
                className="font-semibold underline cursor-pointer shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          {urgentNonAmcVisits.length > 0 && (
            <section
              data-testid="admin-urgent-non-amc-section"
              className="rounded-lg border-2 border-red-200 bg-red-50/40 p-4 sm:p-5 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex h-2.5 w-2.5 rounded-full bg-red-600" aria-hidden="true" />
                  <h3 className="text-sm font-bold uppercase tracking-wide text-red-800">
                    URGENT NON-AMC VISITS ({urgentNonAmcVisits.length})
                  </h3>
                  <span className="rounded bg-red-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                    HIGHEST PRIORITY
                  </span>
                </div>
                <Link
                  to="/admin/non-amc-visits"
                  className="text-xs font-semibold text-red-800 hover:text-red-950 underline"
                >
                  Manage All Non-AMC Visits →
                </Link>
              </div>

              <div className="space-y-2.5">
                {urgentNonAmcVisits.map(
                  ({ visit, customerName, generatorLabel, workerName, report }) => (
                    <div
                      key={visit.id}
                      className="rounded-md border border-red-200 bg-white p-3.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-slate-900">
                            {visit.visit_code}
                          </span>
                          <span className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">
                            {visit.priority === 'urgent' ? 'URGENT' : visit.priority}
                          </span>
                          <StatusBadge status={visit.status} />
                          <span
                            className={`text-[11px] font-medium ${
                              visit.status === 'report_submitted' ||
                              visit.status === 'under_admin_review'
                                ? 'text-emerald-700'
                                : 'text-red-700'
                            }`}
                          >
                            {formatTimePending(visit.created_at, visit.scheduled_date, visit.status)}
                          </span>
                        </div>
                        <p className="text-sm font-semibold text-slate-900">
                          {customerName}{' '}
                          <span className="font-normal text-slate-500">· {generatorLabel}</span>
                        </p>
                        <p className="text-xs text-slate-700 line-clamp-2">
                          {visit.complaint_description}
                        </p>
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                          <span>
                            Worker:{' '}
                            <strong className={workerName ? 'text-slate-800' : 'text-amber-700'}>
                              {workerName || 'Unassigned'}
                            </strong>
                          </span>
                          <span>
                            Scheduled: {formatIndianDate(visit.scheduled_date)}
                            {visit.scheduled_time ? ` · ${visit.scheduled_time}` : ''}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {report && (
                          <Link
                            to={`/admin/non-amc-visits/${visit.id}/pdf`}
                            className="rounded-md border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                          >
                            FSR PDF ({report.fsr_no})
                          </Link>
                        )}
                        <Link
                          to={`/admin/non-amc-visits/${visit.id}`}
                          className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                        >
                          View Visit
                        </Link>
                      </div>
                    </div>
                  )
                )}
              </div>
            </section>
          )}

          {/* LOW STOCK ALERTS (Rendered ONLY when at least one active material has stock <= 10) */}
          {lowStockMaterials.length > 0 && (
            <section
              data-testid="admin-low-stock-alerts-section"
              className="rounded-lg border-2 border-red-200 bg-red-50/40 p-4 sm:p-5 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="inline-flex h-2.5 w-2.5 rounded-full bg-red-600 ring-2 ring-red-200"
                    aria-hidden="true"
                  />
                  <h3 className="text-sm font-bold uppercase tracking-wide text-red-800">
                    LOW STOCK ALERTS ({lowStockMaterials.length})
                  </h3>
                  <span className="rounded bg-red-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                    REPLENISHMENT REQUIRED
                  </span>
                </div>
                <Link
                  to="/admin/materials"
                  className="text-xs font-semibold text-red-800 hover:text-red-950 underline"
                >
                  View Inventory →
                </Link>
              </div>

              <div className="overflow-x-auto rounded-md border border-red-200 bg-white">
                <table className="min-w-full divide-y divide-slate-200 text-sm">
                  <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">Item</th>
                      <th className="px-4 py-2.5">Part No</th>
                      <th className="px-4 py-2.5 text-right">Stock</th>
                      <th className="px-4 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {lowStockMaterials.map((item) => (
                      <tr key={item.id} className="hover:bg-red-50/40">
                        <td className="px-4 py-2.5 font-medium text-slate-900">
                          <Link
                            to="/admin/materials"
                            className="hover:underline text-slate-900"
                          >
                            {item.name}
                          </Link>
                        </td>
                        <td className="px-4 py-2.5 text-slate-700 whitespace-nowrap">
                          {item.part_no || '—'}
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          <span className="inline-flex items-center rounded border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-bold text-red-700">
                            {Number(item.stock_quantity ?? 0)}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          <span
                            title="Low Stock — Attention Required (Stock is 10 or below)"
                            className="inline-flex items-center gap-2 text-xs font-semibold text-red-700"
                          >
                            <span
                              aria-hidden="true"
                              className="inline-block h-2.5 w-2.5 rounded-full bg-red-500 ring-2 ring-red-200 shrink-0"
                            />
                            <span>Low Stock — Replenishment Required</span>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          <section className="space-y-3">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
              AMC & Service Operations
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <Link
                to="/admin/contracts"
                className="block rounded-lg border border-slate-200 bg-white p-5 hover:border-slate-300"
              >
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Total AMC Contracts
                </p>
                <p className="mt-2 text-2xl font-semibold text-slate-900">
                  {metrics.totalContracts}
                </p>
              </Link>

              <Link
                to="/admin/contracts"
                className="block rounded-lg border border-slate-200 bg-white p-5 hover:border-slate-300"
              >
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Active Contracts
                </p>
                <p className="mt-2 text-2xl font-semibold text-emerald-700">
                  {metrics.activeContracts}
                </p>
              </Link>

              <Link
                to="/admin/contracts"
                className="block rounded-lg border border-slate-200 bg-white p-5 hover:border-slate-300"
              >
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Expiring Soon
                </p>
                <p className="mt-2 text-2xl font-semibold text-amber-700">
                  {metrics.expiringContracts}
                </p>
              </Link>

              <Link
                to="/admin/contracts"
                className="block rounded-lg border border-slate-200 bg-white p-5 hover:border-slate-300"
              >
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Expired Contracts
                </p>
                <p className="mt-2 text-2xl font-semibold text-red-700">
                  {metrics.expiredContracts}
                </p>
              </Link>

              <Link
                to="/admin/visits"
                className="block rounded-lg border border-slate-200 bg-white p-5 hover:border-slate-300"
              >
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Scheduled / Assigned Visits
                </p>
                <p className="mt-2 text-2xl font-semibold text-slate-900">
                  {metrics.scheduledVisits}
                </p>
              </Link>

              <Link
                to="/admin/visits"
                className="block rounded-lg border border-slate-200 bg-white p-5 hover:border-slate-300"
              >
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Overdue Visits
                </p>
                <p className="mt-2 text-2xl font-semibold text-red-700">{metrics.overdueVisits}</p>
              </Link>
            </div>
          </section>

          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
                Financial Overview
              </h3>
              <Link
                to="/admin/payments"
                className="text-xs font-medium text-slate-700 hover:text-slate-900 underline"
              >
                Open Financial Dashboard →
              </Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Link
                to="/admin/payments"
                className="block rounded-lg border border-slate-200 bg-white p-5 hover:border-slate-300"
              >
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Total Collections
                </p>
                <p className="mt-2 text-2xl font-semibold text-emerald-700">
                  ₹ {formatINR(metrics.totalCollections)}
                </p>
              </Link>

              <Link
                to="/admin/payments?tab=ledger"
                className="block rounded-lg border border-slate-200 bg-white p-5 hover:border-slate-300"
              >
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Collections This Month
                </p>
                <p className="mt-2 text-2xl font-semibold text-slate-900">
                  ₹ {formatINR(metrics.collectionsThisMonth)}
                </p>
              </Link>

              <Link
                to="/admin/payments?tab=outstanding"
                className="block rounded-lg border border-slate-200 bg-white p-5 hover:border-slate-300"
              >
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Outstanding Receivables
                </p>
                <p className="mt-2 text-2xl font-semibold text-amber-800">
                  ₹ {formatINR(metrics.outstandingAmount)}
                </p>
              </Link>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  )
}
