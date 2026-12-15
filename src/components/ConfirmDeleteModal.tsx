import { useEffect } from 'react'
import { TrashIcon } from './DeleteActionButton'

interface ConfirmDeleteModalProps {
  open: boolean
  recordName: string
  recordDetails?: string | null
  restrictedReason?: string | null
  error?: string | null
  deleting?: boolean
  onCancel: () => void
  onConfirm: () => void
}

export function ConfirmDeleteModal({
  open,
  recordName,
  recordDetails = null,
  restrictedReason = null,
  error = null,
  deleting = false,
  onCancel,
  onConfirm,
}: ConfirmDeleteModalProps) {
  useEffect(() => {
    if (!open) return
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !deleting) {
        onCancel()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, deleting, onCancel])

  if (!open) return null

  const isRestricted = Boolean(restrictedReason)

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-delete-dialog-title"
      data-testid="confirm-delete-modal"
      className="no-print fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !deleting) {
          onCancel()
        }
      }}
    >
      <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white shadow-lg p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div
            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border ${
              isRestricted
                ? 'border-amber-200 bg-amber-50 text-amber-700'
                : 'border-red-200 bg-red-50 text-red-600'
            }`}
            aria-hidden="true"
          >
            <TrashIcon className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <h3
              id="confirm-delete-dialog-title"
              className="text-lg font-semibold text-slate-900 break-words"
            >
              {isRestricted ? `Cannot Delete ${recordName}` : `Delete ${recordName}?`}
            </h3>
            {isRestricted ? (
              <p className="mt-1.5 text-sm text-slate-700">{restrictedReason}</p>
            ) : (
              <p className="mt-1.5 text-sm text-slate-600">
                Are you sure you want to delete this record? This action may not be reversible.
              </p>
            )}
          </div>
        </div>

        {recordDetails && (
          <div className="rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700">
            {recordDetails}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        <div className="flex flex-col-reverse sm:flex-row justify-end gap-2.5 pt-2">
          {isRestricted ? (
            <button
              type="button"
              onClick={onCancel}
              className="w-full sm:w-auto rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 cursor-pointer"
            >
              Close
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={deleting}
                onClick={onCancel}
                className="w-full sm:w-auto rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={onConfirm}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
              >
                <TrashIcon className="h-4 w-4" />
                <span>{deleting ? 'Deleting...' : 'Delete'}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
