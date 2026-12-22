import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import {
  createWorkerNonAmcVisitNotification,
  emitNonAmcVisitsUpdated,
  formatWorkerDisplayName,
  notifyPreviousWorkerNonAmcReassigned,
} from '../lib/nonAmcVisits'
import type { NonAmcVisit, Profile } from '../types/database'

interface ReassignNonAmcWorkerModalProps {
  open: boolean
  visit: NonAmcVisit
  customerName: string
  onCancel: () => void
  onReassigned: (workerName: string) => void
}

export function ReassignNonAmcWorkerModal({
  open,
  visit,
  customerName,
  onCancel,
  onReassigned,
}: ReassignNonAmcWorkerModalProps) {
  const [workers, setWorkers] = useState<Profile[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [selectedWorkerId, setSelectedWorkerId] = useState<string>(visit.assigned_worker_id ?? '')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    let active = true
    setSelectedWorkerId(visit.assigned_worker_id ?? '')
    setSearch('')
    setSaveError(null)
    setLoading(true)
    setLoadError(null)

    async function loadWorkers() {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, phone, role, is_active')
        .eq('role', 'worker')
        .eq('is_active', true)
        .order('full_name', { ascending: true })

      if (!active) return
      if (error) {
        setLoadError(error.message || 'Failed to load active workers.')
        setWorkers([])
      } else {
        setWorkers((data ?? []) as Profile[])
      }
      setLoading(false)
    }

    void loadWorkers()
    return () => {
      active = false
    }
  }, [open, visit.assigned_worker_id])

  const filteredWorkers = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return workers
    return workers.filter((w) =>
      [w.full_name, w.phone].some((field) => field && field.toLowerCase().includes(q))
    )
  }, [workers, search])

  if (!open) return null

  async function handleConfirm(e: FormEvent) {
    e.preventDefault()
    if (saving) return
    if (!selectedWorkerId) {
      setSaveError('Please select a worker to assign.')
      return
    }

    setSaving(true)
    setSaveError(null)

    const nextStatus = visit.status === 'scheduled' ? 'assigned' : visit.status

    const { error: updErr } = await supabase
      .from('non_amc_visits')
      .update({
        assigned_worker_id: selectedWorkerId,
        status: nextStatus,
      })
      .eq('id', visit.id)

    if (updErr) {
      setSaving(false)
      setSaveError(updErr.message || 'Failed to reassign worker.')
      return
    }

    const chosen = workers.find((w) => w.id === selectedWorkerId) ?? null
    const chosenName = formatWorkerDisplayName(chosen)

    if (selectedWorkerId !== visit.assigned_worker_id) {
      await createWorkerNonAmcVisitNotification({
        workerId: selectedWorkerId,
        visitId: visit.id,
        visitCode: visit.visit_code,
        customerName,
        complaint: visit.complaint_description,
        scheduledDate: visit.scheduled_date,
        scheduledTime: visit.scheduled_time,
        kind: visit.assigned_worker_id ? 'reassigned' : 'assigned',
      })

      if (visit.assigned_worker_id) {
        await notifyPreviousWorkerNonAmcReassigned({
          previousWorkerId: visit.assigned_worker_id,
          visitId: visit.id,
          visitCode: visit.visit_code,
          customerName,
        })
      }
    }

    setSaving(false)
    emitNonAmcVisitsUpdated()
    onReassigned(chosenName)
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reassign-worker-modal-title"
    >
      <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white shadow-lg p-6 space-y-4">
        <div className="space-y-1">
          <h3 id="reassign-worker-modal-title" className="text-lg font-semibold text-slate-900">
            Reassign Worker
          </h3>
          <p className="text-xs text-slate-600">
            {visit.visit_code} · {customerName}
          </p>
        </div>

        {saveError && (
          <div
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
          >
            {saveError}
          </div>
        )}

        <form onSubmit={handleConfirm} className="space-y-3">
          <div>
            <input
              type="search"
              aria-label="Search workers"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search active workers by name or phone..."
              disabled={loading || saving}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
            />
          </div>

          <div className="max-h-64 overflow-y-auto rounded-md border border-slate-200 divide-y divide-slate-200">
            {loading ? (
              <p className="p-4 text-center text-sm text-slate-500">Loading active workers...</p>
            ) : loadError ? (
              <p className="p-4 text-center text-sm text-red-600">{loadError}</p>
            ) : filteredWorkers.length === 0 ? (
              <p className="p-4 text-center text-sm text-slate-500">No active workers found.</p>
            ) : (
              filteredWorkers.map((worker) => {
                const isSelected = selectedWorkerId === worker.id
                const isCurrent = visit.assigned_worker_id === worker.id
                const displayName = formatWorkerDisplayName(worker)
                return (
                  <label
                    key={worker.id}
                    className={`flex items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer transition-colors ${
                      isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <input
                        type="radio"
                        name="non_amc_reassign_worker"
                        value={worker.id}
                        checked={isSelected}
                        onChange={() => setSelectedWorkerId(worker.id)}
                        disabled={saving}
                        className="h-4 w-4 text-[#02379F] border-slate-300 focus:ring-[#02379F]"
                      />
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-slate-900 truncate">
                          {displayName}
                        </span>
                        {worker.phone && worker.full_name && (
                          <span className="block text-xs text-slate-500">{worker.phone}</span>
                        )}
                      </span>
                    </span>
                    {isCurrent && (
                      <span className="rounded bg-slate-100 border border-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 shrink-0">
                        Current
                      </span>
                    )}
                  </label>
                )
              })
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={onCancel}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || loading || !selectedWorkerId}
              className="rounded-md bg-[#02379F] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0345c4] disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Reassigning...' : 'Confirm Reassignment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
