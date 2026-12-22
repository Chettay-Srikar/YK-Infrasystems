import type { NonAmcVisit } from '../types/database'
import { StatusBadge } from './StatusBadge'

interface NonAmcVisitStatusToggleProps {
  visit: Pick<NonAmcVisit, 'id' | 'visit_code' | 'status'>
  onRequestComplete: () => void
  onRequestNotCompleted: () => void
  disabled?: boolean
}

/**
 * Controlled Admin-only completion toggle switch for Non-AMC Visits.
 * Mirrors the AMC VisitStatusToggle design and always reflects the
 * authoritative database status (`visit.status === 'completed'`).
 */
export function NonAmcVisitStatusToggle({
  visit,
  onRequestComplete,
  onRequestNotCompleted,
  disabled = false,
}: NonAmcVisitStatusToggleProps) {
  if (visit.status === 'cancelled') {
    return <StatusBadge status="cancelled" />
  }

  const isCompleted = visit.status === 'completed'

  function handleClick() {
    if (disabled) return
    if (isCompleted) {
      onRequestNotCompleted()
    } else {
      onRequestComplete()
    }
  }

  return (
    <div className="inline-flex items-center gap-2 align-middle">
      <button
        type="button"
        role="switch"
        aria-checked={isCompleted}
        aria-label={`${visit.visit_code} completion status: ${isCompleted ? 'Completed' : 'Not Completed'}`}
        title={
          isCompleted
            ? 'Completed — click to mark as Not Completed'
            : 'Not Completed — click to mark as Completed'
        }
        disabled={disabled}
        onClick={handleClick}
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-offset-1 disabled:opacity-50 cursor-pointer ${
          isCompleted
            ? 'bg-emerald-600 focus:ring-emerald-500'
            : 'bg-slate-300 hover:bg-slate-400/90 focus:ring-slate-400'
        }`}
      >
        <span
          aria-hidden="true"
          className={`pointer-events-none inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${
            isCompleted ? 'translate-x-[18px]' : 'translate-x-[3px]'
          }`}
        />
      </button>
      <span
        className={`inline-block w-[88px] text-left text-xs font-medium select-none ${
          isCompleted ? 'text-emerald-700' : 'text-slate-600'
        }`}
      >
        {isCompleted ? 'Completed' : 'Not Completed'}
      </span>
    </div>
  )
}
