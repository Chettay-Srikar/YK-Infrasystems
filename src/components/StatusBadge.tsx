interface StatusBadgeProps {
  status: string | null | undefined
}

const STATUS_STYLES: Record<string, string> = {
  // Contract statuses (v_contracts.effective_status)
  active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  expiring_soon: 'bg-amber-50 text-amber-800 border-amber-200',
  expired: 'bg-red-50 text-red-700 border-red-200',
  renewed: 'bg-blue-50 text-blue-700 border-blue-200',
  cancelled: 'bg-slate-100 text-slate-600 border-slate-200',

  // Visit statuses (v_visits.effective_status + admin not_completed + Non-AMC statuses)
  scheduled: 'bg-slate-100 text-slate-700 border-slate-200',
  assigned: 'bg-blue-50 text-blue-700 border-blue-200',
  in_progress: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  report_submitted: 'bg-purple-50 text-purple-800 border-purple-200',
  under_admin_review: 'bg-cyan-50 text-cyan-800 border-cyan-200',
  completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  pending: 'bg-amber-50 text-amber-800 border-amber-200',
  not_completed: 'bg-orange-50 text-orange-800 border-orange-200',
  overdue: 'bg-red-50 text-red-700 border-red-200',

  // Non-AMC Priority badges
  urgent: 'bg-red-600 text-white border-red-700',
  high: 'bg-orange-100 text-orange-800 border-orange-300',
  normal: 'bg-slate-100 text-slate-700 border-slate-200',

  // Quotation & Invoice statuses
  draft: 'bg-slate-100 text-slate-700 border-slate-200',
  sent: 'bg-blue-50 text-blue-700 border-blue-200',
  submitted: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  rejected: 'bg-red-50 text-red-700 border-red-200',

  // Payment statuses
  unpaid: 'bg-red-50 text-red-700 border-red-200',
  partially_paid: 'bg-amber-50 text-amber-800 border-amber-200',
  paid: 'bg-emerald-50 text-emerald-700 border-emerald-200',
}

export function formatStatusLabel(status: string | null | undefined): string {
  if (!status) return '—'
  return status
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

export function StatusBadge({ status }: StatusBadgeProps) {
  const key = (status ?? '').toLowerCase()
  const style = STATUS_STYLES[key] ?? 'bg-slate-100 text-slate-700 border-slate-200'

  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${style}`}
    >
      {formatStatusLabel(status)}
    </span>
  )
}
