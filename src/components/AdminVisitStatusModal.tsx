import { useEffect, useState, type FormEvent } from 'react'
import { formatIndianDate } from '../lib/date'
import {
  NOT_COMPLETED_REASON_OPTIONS,
  adminMarkVisitCompleted,
  adminMarkVisitNotCompleted,
  extractNotCompletedReason,
  type NotCompletedReasonOption,
} from '../lib/adminVisitStatus'
import { useAuth } from '../context/AuthContext'
import type { VisitView } from '../types/database'

export type AdminVisitStatusMode = 'complete' | 'not_completed'

interface AdminVisitStatusModalProps {
  open: boolean
  mode: AdminVisitStatusMode
  visit: VisitView | null
  contractNo?: string | null
  customerName?: string | null
  onCancel: () => void
  onUpdated: (message: string) => void
}

export function AdminVisitStatusModal({
  open,
  mode,
  visit,
  contractNo,
  customerName,
  onCancel,
  onUpdated,
}: AdminVisitStatusModalProps) {
  const { user, profile } = useAuth()
  const isAdmin = profile?.role === 'admin'

  const [remarks, setRemarks] = useState('')
  const [selectedReason, setSelectedReason] = useState<NotCompletedReasonOption>(
    'Generator not available'
  )
  const [customReason, setCustomReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open || !visit) return
    setError(null)
    setSaving(false)
    setRemarks('')

    const existingReason = extractNotCompletedReason(visit.pending_reason)
    if (existingReason) {
      const matched = NOT_COMPLETED_REASON_OPTIONS.find(
        (opt) => opt !== 'Other' && opt.toLowerCase() === existingReason.toLowerCase()
      )
      if (matched) {
        setSelectedReason(matched)
        setCustomReason('')
      } else {
        setSelectedReason('Other')
        setCustomReason(existingReason)
      }
    } else {
      setSelectedReason('Generator not available')
      setCustomReason('')
    }
  }, [open, mode, visit])

  if (!open || !visit) return null

  const visitLabel = contractNo
    ? `${contractNo} — Visit #${visit.visit_no}`
    : `Visit #${visit.visit_no}`

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!visit || saving) return
    setError(null)

    if (mode === 'complete') {
      setSaving(true)
      const res = await adminMarkVisitCompleted({
        visit,
        adminUserId: user?.id,
        isAdmin,
        remarks,
      })
      setSaving(false)

      if (!res.ok) {
        setError(res.message)
        return
      }
      onUpdated(res.message)
      return
    }

    const finalReason =
      selectedReason === 'Other' ? customReason.trim() : selectedReason

    if (!finalReason) {
      setError('Please enter a custom reason when "Other" is selected.')
      return
    }

    setSaving(true)
    const res = await adminMarkVisitNotCompleted({
      visit,
      isAdmin,
      reason: finalReason,
    })
    setSaving(false)

    if (!res.ok) {
      setError(res.message)
      return
    }
    onUpdated(res.message)
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-visit-status-modal-title"
    >
      <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white shadow-lg p-6 space-y-4">
        <div className="space-y-1">
          <h3
            id="admin-visit-status-modal-title"
            className="text-lg font-semibold text-slate-900"
          >
            {mode === 'complete'
              ? 'Mark Visit as Completed'
              : 'Mark Visit as Not Completed'}
          </h3>
          <p className="text-sm text-slate-600">
            <span className="font-medium text-slate-900">{visitLabel}</span>
            {customerName ? ` · ${customerName}` : ''}
          </p>
          <p className="text-xs text-slate-500">
            Scheduled Date: {formatIndianDate(visit.scheduled_date)}
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'complete' ? (
            <>
              <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
                Confirming will mark this visit as <strong>Completed</strong>. It will no
                longer appear as Pending or Overdue on the dashboard or reports.
              </div>

              <div>
                <label
                  htmlFor="admin_complete_remarks"
                  className="block text-sm font-medium text-slate-700 mb-1"
                >
                  Completion Remarks{' '}
                  <span className="text-xs font-normal text-slate-400">(optional)</span>
                </label>
                <textarea
                  id="admin_complete_remarks"
                  rows={3}
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  disabled={saving}
                  placeholder="e.g. Paper check sheet #1535 verified, service completed on site..."
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
                />
              </div>
            </>
          ) : (
            <>
              <div className="rounded-md border border-orange-200 bg-orange-50 px-3.5 py-2.5 text-xs text-orange-900">
                The visit will remain <strong>Pending / Not Completed</strong> with your
                recorded reason and will not be marked as completed.
              </div>

              <div>
                <label
                  htmlFor="admin_not_completed_reason"
                  className="block text-sm font-medium text-slate-700 mb-1"
                >
                  Reason <span className="text-red-600">*</span>
                </label>
                <select
                  id="admin_not_completed_reason"
                  value={selectedReason}
                  onChange={(e) =>
                    setSelectedReason(e.target.value as NotCompletedReasonOption)
                  }
                  disabled={saving}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
                >
                  {NOT_COMPLETED_REASON_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              {selectedReason === 'Other' && (
                <div>
                  <label
                    htmlFor="admin_not_completed_custom"
                    className="block text-sm font-medium text-slate-700 mb-1"
                  >
                    Custom Reason <span className="text-red-600">*</span>
                  </label>
                  <textarea
                    id="admin_not_completed_custom"
                    rows={3}
                    required
                    value={customReason}
                    onChange={(e) => setCustomReason(e.target.value)}
                    disabled={saving}
                    placeholder="Enter reason why the visit was not completed..."
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
                  />
                </div>
              )}
            </>
          )}

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={onCancel}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className={
                mode === 'complete'
                  ? 'rounded-md bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer'
                  : 'rounded-md bg-orange-600 px-4 py-2 text-sm font-medium text-white hover:bg-orange-700 disabled:opacity-50 cursor-pointer'
              }
            >
              {saving
                ? 'Saving...'
                : mode === 'complete'
                  ? 'Confirm Completed'
                  : 'Confirm Not Completed'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
