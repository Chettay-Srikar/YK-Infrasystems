import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import type { Profile } from '../../types/database'
import { PaginationBar } from '../../components/PaginationBar'
import { ConfirmDeleteModal } from '../../components/ConfirmDeleteModal'
import { DeleteActionButton } from '../../components/DeleteActionButton'
import { EditWorkerModal } from '../../components/EditWorkerModal'

const PAGE_SIZE = 25

interface VisitCountRow {
  worker_id: string | null
  effective_status: string
}

export function WorkersPage() {
  const [workers, setWorkers] = useState<Profile[]>([])
  const [visitCounts, setVisitCounts] = useState<Map<string, { total: number; overdue: number }>>(
    new Map()
  )
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const [search, setSearch] = useState('')
  const [activeFilter, setActiveFilter] = useState<'all' | 'active' | 'inactive'>('all')
  const [currentPage, setCurrentPage] = useState(1)

  const [confirmDeactivate, setConfirmDeactivate] = useState<Profile | null>(null)
  const [editWorker, setEditWorker] = useState<Profile | null>(null)
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  const [restrictedDeleteWorker, setRestrictedDeleteWorker] = useState<Profile | null>(null)

  function getWorkerDeleteRestriction(worker: Profile): string {
    const counts = visitCounts.get(worker.id) ?? { total: 0, overdue: 0 }
    const name = worker.full_name || 'this worker'
    if (counts.total > 0) {
      return `Cannot delete worker "${name}" because they have ${counts.total} assigned or historical service ${counts.total === 1 ? 'visit' : 'visits'}. Use Deactivate instead to revoke portal access while preserving service history.`
    }
    return `Worker account "${name}" is linked to Supabase Authentication and cannot be deleted from the frontend portal. Use Deactivate instead to block portal access safely.`
  }

  const fetchWorkers = useCallback(async () => {
    setLoading(true)
    setError(null)

    const [workersRes, visitsRes] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, full_name, phone, role, is_active, created_at')
        .eq('role', 'worker')
        .order('full_name', { ascending: true }),
      supabase
        .from('v_visits')
        .select('worker_id, effective_status')
        .not('worker_id', 'is', null),
    ])

    if (workersRes.error) {
      setError(workersRes.error.message)
      setWorkers([])
      setLoading(false)
      return
    }

    setWorkers((workersRes.data ?? []) as Profile[])

    if (!visitsRes.error && visitsRes.data) {
      const counts = new Map<string, { total: number; overdue: number }>()
      for (const row of visitsRes.data as VisitCountRow[]) {
        if (!row.worker_id) continue
        const prev = counts.get(row.worker_id) ?? { total: 0, overdue: 0 }
        prev.total += 1
        if (row.effective_status === 'overdue') {
          prev.overdue += 1
        }
        counts.set(row.worker_id, prev)
      }
      setVisitCounts(counts)
    }

    setLoading(false)
  }, [])

  useEffect(() => {
    void fetchWorkers()
  }, [fetchWorkers])

  const filteredWorkers = useMemo(() => {
    const q = search.trim().toLowerCase()
    return workers.filter((w) => {
      if (activeFilter === 'active' && !w.is_active) return false
      if (activeFilter === 'inactive' && w.is_active) return false
      if (q) {
        const fields = [w.full_name, w.phone]
        if (!fields.some((f) => f && f.toLowerCase().includes(q))) return false
      }
      return true
    })
  }, [workers, search, activeFilter])

  useEffect(() => {
    setCurrentPage(1)
  }, [search, activeFilter])

  const totalPages = Math.max(1, Math.ceil(filteredWorkers.length / PAGE_SIZE))
  const safePage = Math.min(currentPage, totalPages)
  const pagedWorkers = useMemo(
    () => filteredWorkers.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredWorkers, safePage]
  )

  async function handleSetActive(worker: Profile, nextActive: boolean) {
    setUpdatingId(worker.id)
    setActionError(null)
    setFeedback(null)

    const { error: updateError } = await supabase
      .from('profiles')
      .update({ is_active: nextActive })
      .eq('id', worker.id)
      .eq('role', 'worker')

    setUpdatingId(null)
    setConfirmDeactivate(null)

    if (updateError) {
      if (updateError.code === '42501') {
        setActionError('You do not have permission to update worker status.')
      } else {
        setActionError(updateError.message || 'Failed to update worker status.')
      }
      return
    }

    setFeedback(
      `${worker.full_name || 'Worker'} has been ${nextActive ? 'activated' : 'deactivated'}.`
    )
    void fetchWorkers()
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold text-slate-900">Workers</h2>
        <p className="text-sm text-slate-600">
          View technician profiles, assigned visit counts, and account status
        </p>
      </div>

      <div className="rounded-md border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
        New worker login accounts must be provisioned in Supabase Authentication (with a matching{' '}
        <code className="font-mono">profiles</code> row where <code className="font-mono">role = &apos;worker&apos;</code>).
        Worker profiles cannot be deleted from the portal; deactivate them instead.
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

      {actionError && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700"
        >
          {actionError}
        </div>
      )}

      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by worker name or phone..."
          className="w-full max-w-md rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
        />

        <select
          value={activeFilter}
          onChange={(e) => setActiveFilter(e.target.value as 'all' | 'active' | 'inactive')}
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none sm:w-48"
        >
          <option value="all">All Workers</option>
          <option value="active">Active Only</option>
          <option value="inactive">Inactive Only</option>
        </select>
      </div>

      {loading ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">Loading workers...</p>
        </div>
      ) : error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 flex items-center justify-between gap-4">
          <p className="text-sm text-red-700">Failed to load workers: {error}</p>
          <button
            type="button"
            onClick={() => void fetchWorkers()}
            className="rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : workers.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">No worker profiles found.</p>
        </div>
      ) : filteredWorkers.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">No workers match the selected filter.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Worker Name</th>
                <th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Assigned Visits</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {pagedWorkers.map((worker) => {
                const counts = visitCounts.get(worker.id) ?? { total: 0, overdue: 0 }
                const isBusy = updatingId === worker.id

                return (
                  <tr key={worker.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-900">
                      <Link
                        to={`/admin/workers/${worker.id}`}
                        className="underline decoration-slate-300 hover:decoration-slate-900"
                      >
                        {worker.full_name || 'Unnamed Worker'}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      {worker.phone || '—'}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {worker.is_active ? (
                        <span className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                          Active
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                          Inactive
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      <span>{counts.total}</span>
                      {counts.overdue > 0 && (
                        <span className="ml-2 text-xs font-medium text-red-700">
                          ({counts.overdue} overdue)
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-3">
                      <Link
                        to={`/admin/workers/${worker.id}`}
                        className="text-slate-700 hover:text-slate-900 font-medium"
                      >
                        View
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          setActionError(null)
                          setFeedback(null)
                          setEditWorker(worker)
                        }}
                        className="text-[#02379F] hover:text-[#0345c4] font-medium cursor-pointer"
                      >
                        Edit
                      </button>
                      {worker.is_active ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmDeactivate(worker)}
                          className="text-red-700 hover:text-red-900 font-medium disabled:opacity-50 cursor-pointer"
                        >
                          Deactivate
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleSetActive(worker, true)}
                          className="text-emerald-700 hover:text-emerald-900 font-medium disabled:opacity-50 cursor-pointer"
                        >
                          {isBusy ? 'Updating...' : 'Activate'}
                        </button>
                      )}
                      <DeleteActionButton
                        recordLabel={worker.full_name || 'Worker'}
                        restrictedReason={getWorkerDeleteRestriction(worker)}
                        onClick={() => setRestrictedDeleteWorker(worker)}
                      />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {!loading && !error && filteredWorkers.length > 0 && (
        <PaginationBar
          currentPage={safePage}
          totalItems={filteredWorkers.length}
          pageSize={PAGE_SIZE}
          onPageChange={setCurrentPage}
          itemLabel="workers"
        />
      )}

      {/* Deactivate Confirmation Dialog */}
      {confirmDeactivate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-lg bg-white border border-slate-200 shadow-lg p-6 space-y-4">
            <h3 className="text-lg font-semibold text-slate-900">Deactivate Worker</h3>
            <p className="text-sm text-slate-600">
              Are you sure you want to deactivate{' '}
              <span className="font-medium text-slate-900">
                {confirmDeactivate.full_name || 'this worker'}
              </span>
              ? They will be signed out and blocked from accessing the Worker Portal until
              reactivated. Existing visit records will be preserved.
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={updatingId === confirmDeactivate.id}
                onClick={() => setConfirmDeactivate(null)}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={updatingId === confirmDeactivate.id}
                onClick={() => void handleSetActive(confirmDeactivate, false)}
                className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
              >
                {updatingId === confirmDeactivate.id ? 'Deactivating...' : 'Confirm Deactivate'}
              </button>
            </div>
          </div>
        </div>
      )}

      <EditWorkerModal
        worker={editWorker}
        onClose={() => setEditWorker(null)}
        onSaved={(updated) => {
          setEditWorker(null)
          setFeedback(`Worker profile updated to "${updated.full_name || 'Worker'}".`)
          void fetchWorkers()
        }}
      />

      <ConfirmDeleteModal
        open={Boolean(restrictedDeleteWorker)}
        recordName={restrictedDeleteWorker?.full_name || 'Worker'}
        restrictedReason={
          restrictedDeleteWorker ? getWorkerDeleteRestriction(restrictedDeleteWorker) : null
        }
        onCancel={() => setRestrictedDeleteWorker(null)}
        onConfirm={() => setRestrictedDeleteWorker(null)}
      />
    </div>
  )
}
