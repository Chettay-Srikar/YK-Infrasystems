import { type ReactNode } from 'react'

export function TrashIcon({ className = 'h-4 w-4 shrink-0' }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      className={className}
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6h14ZM10 11v6M14 11v6"
      />
    </svg>
  )
}

interface DeleteActionButtonProps {
  onClick: () => void
  recordLabel?: string
  label?: ReactNode
  iconOnly?: boolean
  variant?: 'inline' | 'button'
  disabled?: boolean
  restrictedReason?: string | null
  className?: string
  testId?: string
}

export function DeleteActionButton({
  onClick,
  recordLabel,
  label = 'Delete',
  iconOnly = false,
  variant = 'inline',
  disabled = false,
  restrictedReason = null,
  className = '',
  testId,
}: DeleteActionButtonProps) {
  const isRestricted = Boolean(restrictedReason)
  const ariaLabel = recordLabel
    ? isRestricted
      ? `Delete ${recordLabel} (restricted)`
      : `Delete ${recordLabel}`
    : 'Delete'

  const titleText = restrictedReason || (recordLabel ? `Delete ${recordLabel}` : 'Delete')

  if (variant === 'button') {
    return (
      <button
        type="button"
        disabled={disabled}
        data-restricted={isRestricted ? 'true' : undefined}
        aria-label={ariaLabel}
        title={titleText}
        data-testid={testId}
        onClick={onClick}
        className={`inline-flex items-center justify-center gap-1.5 rounded-md border px-3.5 py-2 text-sm font-medium transition-colors motion-reduce:transition-none ${
          isRestricted
            ? 'border-slate-200 bg-slate-50 text-slate-400 hover:bg-slate-100 cursor-not-allowed'
            : 'border-red-300 bg-white text-red-700 hover:bg-red-50 cursor-pointer'
        } disabled:opacity-50 ${className}`}
      >
        <TrashIcon className="h-4 w-4 shrink-0" />
        {!iconOnly && <span>{label}</span>}
      </button>
    )
  }

  return (
    <button
      type="button"
      disabled={disabled}
      data-restricted={isRestricted ? 'true' : undefined}
      aria-label={ariaLabel}
      title={titleText}
      data-testid={testId}
      onClick={onClick}
      className={`inline-flex items-center gap-1 font-medium align-middle transition-colors motion-reduce:transition-none ${
        isRestricted
          ? 'text-slate-400 hover:text-slate-500 cursor-not-allowed'
          : 'text-red-600 hover:text-red-800 cursor-pointer'
      } disabled:opacity-50 ${className}`}
    >
      <TrashIcon className="h-3.5 w-3.5 shrink-0" />
      {!iconOnly && <span>{label}</span>}
    </button>
  )
}
