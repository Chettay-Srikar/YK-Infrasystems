import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { emitNonAmcVisitsUpdated } from '../lib/nonAmcVisits'
import type { Profile } from '../types/database'

interface EditWorkerModalProps {
  worker: Profile | null
  onClose: () => void
  onSaved: (updated: Profile) => void
}

export function EditWorkerModal({ worker, onClose, onSaved }: EditWorkerModalProps) {
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!worker) return
    setFullName(worker.full_name ?? '')
    setPhone(worker.phone ?? '')
    setError(null)
  }, [worker])

  if (!worker) return null

  const currentWorker = worker

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const trimmedName = fullName.trim()
    const trimmedPhone = phone.trim()

    if (!trimmedName) {
      setError('Worker full name is required.')
      return
    }
    if (trimmedName.includes('@')) {
      setError('Please enter the worker’s actual name (e.g. Rafi) instead of an email address.')
      return
    }

    setSaving(true)
    setError(null)

    const { data, error: updErr } = await supabase
      .from('profiles')
      .update({
        full_name: trimmedName,
        phone: trimmedPhone || null,
      })
      .eq('id', currentWorker.id)
      .eq('role', 'worker')
      .select('id, full_name, phone, role, is_active, created_at')
      .single()

    setSaving(false)

    if (updErr || !data) {
      setError(
        updErr?.code === '42501'
          ? 'You do not have permission to edit worker profiles.'
          : updErr?.message || 'Failed to update worker profile.'
      )
      return
    }

    emitNonAmcVisitsUpdated()
    onSaved(data as Profile)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white shadow-lg p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-lg font-semibold text-slate-900">Edit Worker Profile</h3>
          <button
            type="button"
            onClick={onClose}
            className="text-sm text-slate-500 hover:text-slate-800 cursor-pointer"
          >
            Close
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div>
            <label htmlFor="edit-worker-name" className="block text-sm font-medium text-slate-700">
              Worker Name <span className="text-red-600">*</span>
            </label>
            <input
              id="edit-worker-name"
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Rafi"
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
            />
            <p className="mt-1 text-xs text-slate-500">
              Displayed across Dashboard, Non-AMC Visits, AMC Visits, and FSR Check Sheets.
            </p>
          </div>

          <div>
            <label htmlFor="edit-worker-phone" className="block text-sm font-medium text-slate-700">
              Phone Number
            </label>
            <input
              id="edit-worker-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="e.g. 9392140373"
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
            >
              {error}
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-md bg-[#02379F] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0345c4] disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

