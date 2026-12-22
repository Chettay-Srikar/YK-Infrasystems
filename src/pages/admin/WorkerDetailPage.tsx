import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import type { AmcContractView, Customer, Profile, VisitView } from '../../types/database'
import { StatusBadge } from '../../components/StatusBadge'
import { ConfirmDeleteModal } from '../../components/ConfirmDeleteModal'
import { DeleteActionButton } from '../../components/DeleteActionButton'
import { EditWorkerModal } from '../../components/EditWorkerModal'
import { formatTimestampIST } from '../../lib/date'

export function WorkerDetailPage() {
  const { id } = useParams<{ id: string }>()

  const [worker, setWorker] = useState<Profile | null>(null)
  const [visits, setVisits] = useState<VisitView[]>([])
  const [contracts, setContracts] = useState<AmcContractView[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [confirmDeactivate, setConfirmDeactivate] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [restrictedDeleteOpen, setRestrictedDeleteOpen] = useState(false)
  const [updating, setUpdating] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [actionSuccess, setActionSuccess] = useState<string | null>(null)

  const fetchData = useCallback(async () => {
    if (!id) {
      setError('Invalid worker ID.')
      setLoading(false)
      return
    }

    setLoading(true)
    setError(null)

    const [profileRes, visitsRes, contractsRes, customersRes] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, full_name, phone, role, is_active, created_at')
        .eq('id', id)
        .eq('role', 'worker')
        .maybeSingle(),
      supabase
        .from('v_visits')
        .select('*')
        .eq('worker_id', id)
        .order('scheduled_date', { ascending: true }),
      supabase.from('v_contracts').select('*'),
      supabase.from('customers').select('id, name, site_location'),
    ])

    if (profileRes.error) {
      setError(profileRes.error.message)
      setWorker(null)
      setLoading(false)
      return
    }

    if (!profileRes.data) {
      setError('Worker not found.')
      setWorker(null)
      setLoading(false)
      return
    }

    if (visitsRes.error || contractsRes.error || customersRes.error) {
      setError(
        visitsRes.error?.message ||
          contractsRes.error?.message ||
          customersRes.error?.message ||
          'Failed to load worker visits.'
      )
    } else {
      setWorker(profileRes.data as Profile)
      setVisits((visitsRes.data ?? []) as VisitView[])
      setContracts((contractsRes.data ?? []) as AmcContractView[])
      setCustomers((customersRes.data ?? []) as Customer[])
    }

    setLoading(false)
  }, [id])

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

  const stats = useMemo(() => {
    return {
      total: visits.length,
      completed: visits.filter((v) => v.effective_status === 'completed').length,
      inProgress: visits.filter((v) => v.effective_status === 'in_progress').length,
      overdue: visits.filter((v) => v.effective_status === 'overdue').length,
    }
  }, [visits])

  async function handleToggleActive(nextActive: boolean) {
    if (!worker) return
    setUpdating(true)
    setActionError(null)
    setActionSuccess(null)

    const { error: updateError } = await supabase
      .from('profiles')
      .update({ is_active: nextActive })
      .eq('id', worker.id)
      .eq('role', 'worker')

    setUpdating(false)
    setConfirmDeactivate(false)

    if (updateError) {
      setActionError(
        updateError.code === '42501'
          ? 'You do not have permission to update worker status.'
          : updateError.message || 'Failed to update worker status.'
      )
      return
    }

    setActionSuccess(`Worker has been ${nextActive ? 'activated' : 'deactivated'}.`)
    void fetchData()
  }

  if (loading) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
        <p className="text-sm text-slate-600">Loading worker profile...</p>
      </div>
    )
  }

  if (error || !worker) {
    return (
      <div className="space-y-4">
        <Link to="/admin/workers" className="text-sm text-slate-600 hover:text-slate-900">
          ← Back to Workers
        </Link>
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 flex items-center justify-between gap-4">
          <p className="text-sm text-red-700">{error || 'Worker not found.'}</p>
          <button
            type="button"
            onClick={() => void fetchData()}
            className="rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <Link to="/admin/workers" className="text-sm text-slate-600 hover:text-slate-900">
          ← Back to Workers
        </Link>
        <div className="mt-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-3">
            <h2 className="text-xl font-semibold text-slate-900">
              {worker.full_name || 'Unnamed Worker'}
            </h2>
            {worker.is_active ? (
              <span className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                Active
              </span>
            ) : (
              <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                Inactive
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => {
                setActionError(null)
                setActionSuccess(null)
                setEditOpen(true)
              }}
              className="rounded-md border border-[#02379F] bg-blue-50 px-4 py-2 text-sm font-medium text-[#02379F] hover:bg-blue-100 cursor-pointer"
            >
              Edit Profile
            </button>
            {worker.is_active ? (
              <button
                type="button"
                disabled={updating}
                onClick={() => setConfirmDeactivate(true)}
                className="rounded-md border border-red-300 bg-white px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 cursor-pointer"
              >
                Deactivate Worker
              </button>
            ) : (
              <button
                type="button"
                disabled={updating}
                onClick={() => void handleToggleActive(true)}
                className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                {updating ? 'Activating...' : 'Activate Worker'}
              </button>
            )}
            <DeleteActionButton
              variant="button"
              label="Delete Worker"
              recordLabel={worker.full_name || 'Worker'}
              restrictedReason={
                visits.length > 0
                  ? `Cannot delete worker "${worker.full_name || 'this worker'}" because they have ${visits.length} assigned or historical service ${visits.length === 1 ? 'visit' : 'visits'}. Use Deactivate instead to revoke portal access while preserving service history.`
                  : `Worker account "${worker.full_name || 'this worker'}" is linked to Supabase Authentication and cannot be deleted from the frontend portal. Use Deactivate instead to block portal access safely.`
              }
              onClick={() => setRestrictedDeleteOpen(true)}
            />
          </div>
        </div>
      </div>

      {actionSuccess && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          {actionSuccess}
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

      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <h3 className="text-base font-semibold text-slate-900 mb-4">Profile Details</h3>
        <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Full Name
            </dt>
            <dd className="mt-1 font-medium text-slate-900">{worker.full_name || '—'}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Phone</dt>
            <dd className="mt-1 text-slate-900">{worker.phone || '—'}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Created</dt>
            <dd className="mt-1 text-slate-900">{formatTimestampIST(worker.created_at)}</dd>
          </div>
        </dl>
      </section>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Total Assigned</p>
          <p className="mt-1 text-2xl font-semibold text-slate-900">{stats.total}</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">In Progress</p>
          <p className="mt-1 text-2xl font-semibold text-indigo-700">{stats.inProgress}</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Completed</p>
          <p className="mt-1 text-2xl font-semibold text-emerald-700">{stats.completed}</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Overdue</p>
          <p className="mt-1 text-2xl font-semibold text-red-700">{stats.overdue}</p>
        </div>
      </div>

      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-6 py-4">
          <h3 className="text-base font-semibold text-slate-900">Assigned Visits</h3>
        </div>
        {visits.length === 0 ? (
          <div className="p-6 text-center">
            <p className="text-sm text-slate-600">No visits assigned to this worker yet.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Visit #</th>
                  <th className="px-4 py-3">Scheduled Date</th>
                  <th className="px-4 py-3">Contract</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {visits.map((visit) => {
                  const contract = contractMap.get(visit.contract_id)
                  const cust = contract ? customerMap.get(contract.customer_id) : undefined
                  return (
                    <tr key={visit.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-medium text-slate-900">
                        Visit #{visit.visit_no}
                      </td>
                      <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                        {visit.scheduled_date}
                      </td>
                      <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                        {contract ? (
                          <Link to={`/admin/contracts/${contract.id}`} className="hover:underline">
                            {contract.contract_no}
                          </Link>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-700">{cust ? cust.name : '—'}</td>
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
      </section>

      {confirmDeactivate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-lg bg-white border border-slate-200 shadow-lg p-6 space-y-4">
            <h3 className="text-lg font-semibold text-slate-900">Deactivate Worker</h3>
            <p className="text-sm text-slate-600">
              Deactivating{' '}
              <span className="font-medium text-slate-900">
                {worker.full_name || 'this worker'}
              </span>{' '}
              will block them from signing in until reactivated. Proceed?
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={updating}
                onClick={() => setConfirmDeactivate(false)}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={updating}
                onClick={() => void handleToggleActive(false)}
                className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
              >
                {updating ? 'Deactivating...' : 'Confirm Deactivate'}
              </button>
            </div>
          </div>
        </div>
      )}

      <EditWorkerModal
        worker={editOpen ? worker : null}
        onClose={() => setEditOpen(false)}
        onSaved={(updated) => {
          setEditOpen(false)
          setWorker(updated)
          setActionSuccess(`Worker profile updated to "${updated.full_name || 'Worker'}".`)
          void fetchData()
        }}
      />

      <ConfirmDeleteModal
        open={restrictedDeleteOpen}
        recordName={worker.full_name || 'Worker'}
        restrictedReason={
          visits.length > 0
            ? `Cannot delete worker "${worker.full_name || 'this worker'}" because they have ${visits.length} assigned or historical service ${visits.length === 1 ? 'visit' : 'visits'}. Use Deactivate instead to revoke portal access while preserving service history.`
            : `Worker account "${worker.full_name || 'this worker'}" is linked to Supabase Authentication and cannot be deleted from the frontend portal. Use Deactivate instead to block portal access safely.`
        }
        onCancel={() => setRestrictedDeleteOpen(false)}
        onConfirm={() => setRestrictedDeleteOpen(false)}
      />
    </div>
  )
}
