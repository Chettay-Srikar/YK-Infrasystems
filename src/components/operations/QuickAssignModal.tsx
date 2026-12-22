import { useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { formatIndianDate } from '../../lib/date'
import { formatWorkerDisplayName } from '../../lib/nonAmcVisits'
import { createWorkerVisitNotification } from '../../lib/notifications'
import type { Profile, VisitStatus, VisitView } from '../../types/database'
import type { EnrichedVisit } from './operationsTypes'

interface QuickAssignModalProps {
  target: EnrichedVisit
  activeWorkers: Profile[]
  allVisits: VisitView[]
  onClose: () => void
  onAssigned: () => void
}

export function QuickAssignModal({
  target,
  activeWorkers,
  allVisits,
  onClose,
  onAssigned,
}: QuickAssignModalProps) {
  const { visit, contract, customer, worker: currentWorker } = target

  const [selectedWorkerId, setSelectedWorkerId] = useState(visit.worker_id ?? '')
  const [confirming, setConfirming] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const workerAvailability = useMemo(() => {
    const activeByWorker = new Map<string, number>()
    const sameDateByWorker = new Map<string, number>()

    for (const v of allVisits) {
      if (!v.worker_id || v.id === visit.id) continue
      if (v.effective_status !== 'completed') {
        activeByWorker.set(v.worker_id, (activeByWorker.get(v.worker_id) ?? 0) + 1)
        if (v.scheduled_date === visit.scheduled_date) {
          sameDateByWorker.set(v.worker_id, (sameDateByWorker.get(v.worker_id) ?? 0) + 1)
        }
      }
    }

    return { activeByWorker, sameDateByWorker }
  }, [allVisits, visit.id, visit.scheduled_date])

  const nextWorkerId = selectedWorkerId || null
  const unchanged = nextWorkerId === visit.worker_id
  const sameDateCount = nextWorkerId ? workerAvailability.sameDateByWorker.get(nextWorkerId) ?? 0 : 0
  const nextWorker = activeWorkers.find((w) => w.id === nextWorkerId) ?? null

  async function executeAssignment() {
    if (visit.status === 'completed' || unchanged) return
    setSaving(true)
    setError(null)

    const payload: { worker_id: string | null; status?: VisitStatus } = {
      worker_id: nextWorkerId,
    }

    if (nextWorkerId && visit.status === 'scheduled') {
      payload.status = 'assigned'
    } else if (!nextWorkerId && visit.status === 'assigned') {
      payload.status = 'scheduled'
    }

    const { error: updateError } = await supabase
      .from('visits')
      .update(payload)
      .eq('id', visit.id)

    if (updateError) {
      setSaving(false)
      setError(
        updateError.code === '42501'
          ? 'You do not have permission to update visit assignments.'
          : updateError.message || 'Failed to update assignment.'
      )
      return
    }

    const custLabel = customer?.name || 'Customer'
    const contractLabel = contract?.contract_no || 'AMC'
    if (nextWorkerId) {
      await createWorkerVisitNotification({
        workerId: nextWorkerId,
        type: 'visit_assigned',
        title: `New Visit Assigned: ${custLabel}`,
        body: `${contractLabel} · Visit #${visit.visit_no} scheduled for ${formatIndianDate(visit.scheduled_date)}.`,
        visitId: visit.id,
      })
    }
    if (visit.worker_id && visit.worker_id !== nextWorkerId) {
      await createWorkerVisitNotification({
        workerId: visit.worker_id,
        type: 'visit_reassigned',
        title: `Visit Reassigned: ${custLabel}`,
        body: `${contractLabel} · Visit #${visit.visit_no} (${formatIndianDate(visit.scheduled_date)}) has been reassigned.`,
        visitId: visit.id,
      })
    }

    setSaving(false)
    onAssigned()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white shadow-lg p-6 space-y-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            {visit.worker_id ? 'Reassign / Unassign Technician' : 'Assign Technician'}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {contract?.contract_no ? `${contract.contract_no} · ` : ''}Visit #{visit.visit_no} ·{' '}
            {customer?.name || 'Customer'} · Scheduled {formatIndianDate(visit.scheduled_date)}
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
          >
            {error}
          </div>
        )}

        {!confirming ? (
          <div className="space-y-3">
            <div>
              <label
                htmlFor="quick_assign_worker"
                className="block text-xs font-medium uppercase tracking-wide text-slate-500 mb-1"
              >
                Active Technician (with current workload)
              </label>
              <select
                id="quick_assign_worker"
                value={selectedWorkerId}
                onChange={(e) => setSelectedWorkerId(e.target.value)}
                disabled={saving}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
              >
                <option value="">Unassigned</option>
                {currentWorker && !currentWorker.is_active && (
                  <option value={currentWorker.id}>
                    {formatWorkerDisplayName(currentWorker)} (Inactive)
                  </option>
                )}
                {activeWorkers.map((w) => {
                  const activeCount = workerAvailability.activeByWorker.get(w.id) ?? 0
                  const dayCount = workerAvailability.sameDateByWorker.get(w.id) ?? 0
                  return (
                    <option key={w.id} value={w.id}>
                      {formatWorkerDisplayName(w)} — {activeCount} active
                      {dayCount > 0 ? `, ${dayCount} on ${formatIndianDate(visit.scheduled_date)}` : ''}
                    </option>
                  )
                })}
              </select>
            </div>

            {sameDateCount > 0 && nextWorker && (
              <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                <strong>Advisory:</strong> {formatWorkerDisplayName(nextWorker, 'This technician')} already has{' '}
                {sameDateCount} other active visit{sameDateCount === 1 ? '' : 's'} scheduled on{' '}
                {formatIndianDate(visit.scheduled_date)}. You may still proceed if intended.
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                disabled={saving}
                className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={unchanged || saving}
                onClick={() => setConfirming(true)}
                className="rounded-md bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                Review &amp; Confirm
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700 space-y-1">
              <p>
                <strong>Action:</strong>{' '}
                {!nextWorkerId
                  ? 'Unassign technician from this visit'
                  : visit.worker_id
                  ? `Reassign to ${formatWorkerDisplayName(nextWorker, 'selected technician')}`
                  : `Assign to ${formatWorkerDisplayName(nextWorker, 'selected technician')}`}
              </p>
              {visit.status === 'scheduled' && nextWorkerId && (
                <p className="text-xs text-slate-500">
                  Visit status will transition from <strong>Scheduled</strong> to{' '}
                  <strong>Assigned</strong>.
                </p>
              )}
              {visit.status === 'assigned' && !nextWorkerId && (
                <p className="text-xs text-slate-500">
                  Visit status will return from <strong>Assigned</strong> to{' '}
                  <strong>Scheduled</strong>.
                </p>
              )}
            </div>

            {sameDateCount > 0 && nextWorker && (
              <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                Advisory: Technician will have {sameDateCount + 1} visits on{' '}
                {formatIndianDate(visit.scheduled_date)}.
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirming(false)}
                disabled={saving}
                className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Back
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void executeAssignment()}
                className="rounded-md bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                {saving ? 'Updating...' : 'Confirm Assignment'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
