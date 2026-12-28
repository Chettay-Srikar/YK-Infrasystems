import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { formatIndianDate } from '../../lib/date'
import {
  emitNonAmcVisitsUpdated,
  formatNonAmcPriorityLabel,
  formatNonAmcVisitType,
  formatWorkerDisplayName,
  getSimplifiedNonAmcStatus,
  isMissingNonAmcTableError,
  sortNonAmcVisitsByUrgency,
  subscribeNonAmcVisitsUpdated,
  type SimplifiedNonAmcStatus,
} from '../../lib/nonAmcVisits'
import { formatGeneratorLabel } from '../../components/operations/operationsTypes'
import { NonAmcVisitStatusToggle } from '../../components/NonAmcVisitStatusToggle'
import { PaginationBar } from '../../components/PaginationBar'
import { NonAmcVisitFormModal } from '../../components/NonAmcVisitFormModal'
import { ConfirmDeleteModal } from '../../components/ConfirmDeleteModal'
import { DeleteActionButton } from '../../components/DeleteActionButton'
import { useToast } from '../../context/ToastContext'
import type {
  Customer,
  Generator,
  NonAmcVisit,
  NonAmcVisitPriority,
  Profile,
} from '../../types/database'

const PAGE_SIZE = 25

export function NonAmcVisitsPage() {
  const { showToast } = useToast()

  const [visits, setVisits] = useState<NonAmcVisit[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [generators, setGenerators] = useState<Generator[]>([])
  const [workers, setWorkers] = useState<Profile[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [migrationMissing, setMigrationMissing] = useState(false)

  // Filters
  const [search, setSearch] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [workerFilter, setWorkerFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState<'' | SimplifiedNonAmcStatus>('')
  const [priorityFilter, setPriorityFilter] = useState<'' | NonAmcVisitPriority>('')
  const [currentPage, setCurrentPage] = useState(1)

  // Modals
  const [formModalOpen, setFormModalOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<NonAmcVisit | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [toggleTarget, setToggleTarget] = useState<{
    visit: NonAmcVisit
    mode: 'complete' | 'not_completed'
  } | null>(null)
  const [toggleRemarks, setToggleRemarks] = useState('')
  const [toggling, setToggling] = useState(false)
  const [toggleError, setToggleError] = useState<string | null>(null)

  const fetchData = useCallback(async () => {
    setLoading(true)
    setError(null)
    setMigrationMissing(false)

    const [visitsRes, customersRes, generatorsRes, workersRes] = await Promise.all([
      supabase
        .from('non_amc_visits')
        .select('*')
        .order('scheduled_date', { ascending: true })
        .order('created_at', { ascending: false }),
      supabase.from('customers').select('id, name, customer_code, phone, site_location'),
      supabase
        .from('generators')
        .select('id, customer_id, manufacturer, model, kva, serial_number, installation_date'),
      supabase
        .from('profiles')
        .select('id, full_name, phone, role, is_active')
        .eq('role', 'worker')
        .order('full_name', { ascending: true }),
    ])

    if (visitsRes.error) {
      if (isMissingNonAmcTableError(visitsRes.error)) {
        setMigrationMissing(true)
      } else {
        setError(visitsRes.error.message || 'Failed to load Non-AMC visits.')
      }
      setVisits([])
      setLoading(false)
      return
    }

    setVisits(((visitsRes.data ?? []) as NonAmcVisit[]).filter((v) => !v.contract_id))
    setCustomers((customersRes.data ?? []) as Customer[])
    setGenerators((generatorsRes.data ?? []) as Generator[])
    setWorkers((workersRes.data ?? []) as Profile[])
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

  const customerMap = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers])
  const generatorMap = useMemo(() => new Map(generators.map((g) => [g.id, g])), [generators])
  const workerMap = useMemo(() => new Map(workers.map((w) => [w.id, w])), [workers])

  const summary = useMemo(() => {
    const total = visits.length
    const pending = visits.filter((v) => v.status === 'scheduled' || v.status === 'assigned').length
    const inProgress = visits.filter((v) => v.status === 'in_progress').length
    const reportsSubmitted = visits.filter(
      (v) => v.status === 'report_submitted' || v.status === 'under_admin_review'
    ).length
    const completed = visits.filter((v) => v.status === 'completed').length
    return { total, pending, inProgress, reportsSubmitted, completed }
  }, [visits])

  const filteredVisits = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = visits.filter((v) => {
      const displayStatus = getSimplifiedNonAmcStatus(v.status)
      if (statusFilter && displayStatus !== statusFilter) return false
      if (priorityFilter && v.priority !== priorityFilter) return false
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
        const cust = customerMap.get(v.customer_id)
        const gen = v.generator_id ? generatorMap.get(v.generator_id) : undefined
        const worker = v.assigned_worker_id ? workerMap.get(v.assigned_worker_id) : undefined
        const fields = [
          v.visit_code,
          v.complaint_description,
          v.site_address,
          v.visit_type,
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

    return sortNonAmcVisitsByUrgency(list)
  }, [
    visits,
    search,
    statusFilter,
    priorityFilter,
    workerFilter,
    dateFrom,
    dateTo,
    customerMap,
    generatorMap,
    workerMap,
  ])

  useEffect(() => {
    setCurrentPage(1)
  }, [search, dateFrom, dateTo, workerFilter, statusFilter, priorityFilter])

  const totalPages = Math.max(1, Math.ceil(filteredVisits.length / PAGE_SIZE))
  const safePage = Math.min(currentPage, totalPages)
  const pagedVisits = useMemo(
    () => filteredVisits.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredVisits, safePage]
  )

  const hasFilters = Boolean(
    search || dateFrom || dateTo || workerFilter || statusFilter || priorityFilter
  )

  async function handleConfirmDelete() {
    if (!deleteTarget || deleting) return
    setDeleting(true)
    setDeleteError(null)

    const { error: delErr } = await supabase
      .from('non_amc_visits')
      .delete()
      .eq('id', deleteTarget.id)

    setDeleting(false)

    if (delErr) {
      setDeleteError(delErr.message || 'Failed to delete Non-AMC visit.')
      return
    }

    const code = deleteTarget.visit_code
    setDeleteTarget(null)
    emitNonAmcVisitsUpdated()
    showToast(`Non-AMC Visit ${code} deleted.`, 'success')
    void fetchData()
  }

  async function handleConfirmToggle() {
    if (!toggleTarget || toggling) return
    const { visit, mode } = toggleTarget
    setToggling(true)
    setToggleError(null)

    const nextStatus =
      mode === 'complete' ? 'completed' : visit.assigned_worker_id ? 'assigned' : 'scheduled'
    const trimmedRemarks = toggleRemarks.trim()
    const patch: Record<string, unknown> = {
      status: nextStatus,
      completed_at: mode === 'complete' ? new Date().toISOString() : null,
    }
    if (trimmedRemarks) {
      patch.admin_remarks = visit.admin_remarks
        ? `${visit.admin_remarks}\n${trimmedRemarks}`
        : trimmedRemarks
    }

    const { data: updated, error: updErr } = await supabase
      .from('non_amc_visits')
      .update(patch)
      .eq('id', visit.id)
      .select('id, status, completed_at, admin_remarks')
      .single()

    setToggling(false)

    if (updErr || !updated) {
      setToggleError(updErr?.message || 'Failed to update Non-AMC visit status.')
      return
    }

    const persisted = updated as Pick<
      NonAmcVisit,
      'id' | 'status' | 'completed_at' | 'admin_remarks'
    >
    setVisits((prev) =>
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
    setToggleTarget(null)
    setToggleRemarks('')
    emitNonAmcVisitsUpdated()
    showToast(
      mode === 'complete'
        ? `${visit.visit_code} marked as Completed.`
        : `${visit.visit_code} marked as Not Completed.`,
      'success'
    )
    void fetchData()
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-semibold text-slate-900">Non-AMC Visits</h2>
            <span className="inline-flex items-center rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700">
              URGENT PRIORITY QUEUE
            </span>
          </div>
          <p className="text-sm text-slate-600">
            Independently schedule urgent breakdown, repair, and inspection visits for non-AMC
            customers
          </p>
        </div>

        <button
          type="button"
          onClick={() => setFormModalOpen(true)}
          className="inline-flex items-center justify-center rounded-md bg-[#02379F] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0345c4] self-start sm:self-auto cursor-pointer"
        >
          + Schedule New Visit
        </button>
      </div>

      {migrationMissing && (
        <div
          role="alert"
          className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 space-y-1"
        >
          <p className="font-semibold">Database Migration Required for Non-AMC Visits</p>
          <p>
            Run{' '}
            <code className="font-mono">
              supabase/migrations/20261222_non_amc_visits_module.sql
            </code>{' '}
            in your Supabase Staging SQL Editor, then refresh this page.
          </p>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Total Non-AMC Visits
          </p>
          <p className="mt-1.5 text-2xl font-semibold text-slate-900">{summary.total}</p>
        </div>
        <div className="rounded-lg border border-amber-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-amber-700">
            Pending Visits
          </p>
          <p className="mt-1.5 text-2xl font-semibold text-amber-700">{summary.pending}</p>
        </div>
        <div className="rounded-lg border border-indigo-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-indigo-700">
            In Progress
          </p>
          <p className="mt-1.5 text-2xl font-semibold text-indigo-700">{summary.inProgress}</p>
        </div>
        <div className="rounded-lg border border-purple-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-purple-700">
            Reports Submitted
          </p>
          <p className="mt-1.5 text-2xl font-semibold text-purple-700">
            {summary.reportsSubmitted}
          </p>
        </div>
        <div className="rounded-lg border border-emerald-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-emerald-700">
            Completed Visits
          </p>
          <p className="mt-1.5 text-2xl font-semibold text-emerald-700">{summary.completed}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search visit ID, customer, worker..."
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none lg:col-span-2"
          />

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as '' | SimplifiedNonAmcStatus)}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
          >
            <option value="">All Statuses</option>
            <option value="not_completed">Not Completed</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>

          <select
            aria-label="Filter by priority"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as '' | NonAmcVisitPriority)}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
          >
            <option value="">All Priorities</option>
            <option value="urgent">Urgent (Non-AMC)</option>
            <option value="high">High</option>
            <option value="normal">Normal</option>
          </select>

          <select
            aria-label="Filter by worker"
            value={workerFilter}
            onChange={(e) => setWorkerFilter(e.target.value)}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
          >
            <option value="">All Workers</option>
            <option value="__unassigned__">Unassigned</option>
            {workers.map((w) => (
              <option key={w.id} value={w.id}>
                {formatWorkerDisplayName(w)}
              </option>
            ))}
          </select>

          <div className="flex gap-2">
            <input
              type="date"
              aria-label="Date from"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-1/2 rounded-md border border-slate-300 bg-white px-2 py-2 text-xs text-slate-900 focus:border-slate-500 focus:outline-none"
            />
            <input
              type="date"
              aria-label="Date to"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-1/2 rounded-md border border-slate-300 bg-white px-2 py-2 text-xs text-slate-900 focus:border-slate-500 focus:outline-none"
            />
          </div>
        </div>

        {hasFilters && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setSearch('')
                setDateFrom('')
                setDateTo('')
                setWorkerFilter('')
                setStatusFilter('')
                setPriorityFilter('')
              }}
              className="text-xs font-medium text-slate-600 hover:text-slate-900 underline cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        )}
      </div>

      {/* Main Visits Table (Simplified Columns & Actions) */}
      {loading ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">Loading Non-AMC visits...</p>
        </div>
      ) : error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 flex items-center justify-between gap-4">
          <p className="text-sm text-red-700">{error}</p>
          <button
            type="button"
            onClick={() => void fetchData()}
            className="rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : visits.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center space-y-2">
          <p className="text-sm font-medium text-slate-900">No Non-AMC visits scheduled yet.</p>
          <p className="text-xs text-slate-600">
            Click <strong>+ Schedule New Visit</strong> to dispatch a technician for an urgent
            non-AMC breakdown or repair.
          </p>
        </div>
      ) : filteredVisits.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">No Non-AMC visits match the selected filters.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Visit ID</th>
                <th className="px-4 py-3">Customer Name</th>
                <th className="px-4 py-3">Generator</th>
                <th className="px-4 py-3">Assigned Worker</th>
                <th className="px-4 py-3">Scheduled Date &amp; Time</th>
                <th className="px-4 py-3">Priority</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {pagedVisits.map((visit) => {
                const cust = customerMap.get(visit.customer_id)
                const gen = visit.generator_id ? generatorMap.get(visit.generator_id) ?? null : null
                const worker = visit.assigned_worker_id
                  ? workerMap.get(visit.assigned_worker_id)
                  : undefined

                return (
                  <tr key={visit.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-semibold text-slate-900 whitespace-nowrap">
                      <Link
                        to={`/admin/non-amc-visits/${visit.id}`}
                        className="underline decoration-slate-300 hover:decoration-slate-900"
                      >
                        {visit.visit_code}
                      </Link>
                      <div className="text-[11px] font-normal text-slate-500">
                        {formatNonAmcVisitType(visit.visit_type)}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-800">
                      {cust ? (
                        <Link
                          to={`/admin/customers/${cust.id}`}
                          className="font-medium hover:underline"
                        >
                          {cust.name}
                        </Link>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{formatGeneratorLabel(gen)}</td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      {worker ? (
                        <Link to={`/admin/workers/${worker.id}`} className="hover:underline">
                          {formatWorkerDisplayName(worker)}
                        </Link>
                      ) : (
                        <span className="text-amber-700 font-medium">Unassigned</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      <div>{formatIndianDate(visit.scheduled_date)}</div>
                      {visit.scheduled_time && (
                        <div className="text-xs text-slate-500">{visit.scheduled_time}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        title={formatNonAmcPriorityLabel(visit.priority)}
                        className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-bold uppercase ${visit.priority === 'urgent'
                          ? 'border-red-700 bg-red-600 text-white'
                          : visit.priority === 'high'
                            ? 'border-orange-300 bg-orange-100 text-orange-800'
                            : 'border-slate-200 bg-slate-100 text-slate-700'
                          }`}
                      >
                        {visit.priority === 'urgent' ? 'URGENT' : visit.priority}
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <NonAmcVisitStatusToggle
                        visit={visit}
                        disabled={toggling}
                        onRequestComplete={() => {
                          setToggleError(null)
                          setToggleRemarks('')
                          setToggleTarget({ visit, mode: 'complete' })
                        }}
                        onRequestNotCompleted={() => {
                          setToggleError(null)
                          setToggleRemarks('')
                          setToggleTarget({ visit, mode: 'not_completed' })
                        }}
                      />
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-3">
                        <Link
                          to={`/admin/non-amc-visits/${visit.id}`}
                          className="text-slate-800 hover:text-slate-950 font-medium hover:underline"
                        >
                          View
                        </Link>
                        <DeleteActionButton
                          recordLabel={visit.visit_code}
                          onClick={() => {
                            setDeleteError(null)
                            setDeleteTarget(visit)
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
          itemLabel="Non-AMC visits"
        />
      )}

      {/* Schedule Modal */}
      {formModalOpen && (
        <NonAmcVisitFormModal
          onClose={() => setFormModalOpen(false)}
          onSaved={(_saved, message) => {
            setFormModalOpen(false)
            emitNonAmcVisitsUpdated()
            showToast(message, 'success')
            void fetchData()
          }}
        />
      )}

      {/* Status Toggle Confirmation Modal */}
      {toggleTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white shadow-lg p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">
              {toggleTarget.mode === 'complete'
                ? `Mark ${toggleTarget.visit.visit_code} as Completed?`
                : `Mark ${toggleTarget.visit.visit_code} as Not Completed?`}
            </h3>
            <p className="text-sm text-slate-600">
              {toggleTarget.mode === 'complete'
                ? `Confirm marking ${toggleTarget.visit.visit_code} (${customerMap.get(toggleTarget.visit.customer_id)?.name || 'Customer'}) as Completed. This will remove it from active urgent queues on both Admin and Worker dashboards.`
                : `Confirm marking ${toggleTarget.visit.visit_code} (${customerMap.get(toggleTarget.visit.customer_id)?.name || 'Customer'}) as Not Completed. It will return to active status.`}
            </p>
            <div>
              <label
                htmlFor="non-amc-toggle-remarks"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                {toggleTarget.mode === 'complete'
                  ? 'Completion Remarks (Optional)'
                  : 'Reason / Remarks (Optional)'}
              </label>
              <textarea
                id="non-amc-toggle-remarks"
                rows={2}
                value={toggleRemarks}
                onChange={(e) => setToggleRemarks(e.target.value)}
                placeholder={
                  toggleTarget.mode === 'complete'
                    ? 'e.g. Verified FSR and customer sign-off'
                    : 'e.g. Follow-up inspection required'
                }
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
              />
            </div>
            {toggleError && (
              <div
                role="alert"
                className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
              >
                {toggleError}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={toggling}
                onClick={() => {
                  setToggleTarget(null)
                  setToggleRemarks('')
                  setToggleError(null)
                }}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={toggling}
                onClick={() => void handleConfirmToggle()}
                className={
                  toggleTarget.mode === 'complete'
                    ? 'rounded-md bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer'
                    : 'rounded-md bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer'
                }
              >
                {toggling
                  ? 'Updating...'
                  : toggleTarget.mode === 'complete'
                    ? 'Confirm Complete'
                    : 'Confirm Not Completed'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Safe Delete Confirmation Modal */}
      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        recordName={deleteTarget ? deleteTarget.visit_code : 'Non-AMC Visit'}
        recordDetails={
          deleteTarget
            ? `Customer: ${customerMap.get(deleteTarget.customer_id)?.name || 'Unknown'} · Scheduled: ${formatIndianDate(deleteTarget.scheduled_date)}. Any linked Non-AMC FSR record for this visit will also be removed; AMC visits and reports are unaffected.`
            : null
        }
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
