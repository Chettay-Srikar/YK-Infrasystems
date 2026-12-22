import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import type { Profile, VisitView } from '../../types/database'
import { formatWorkerDisplayName } from '../../lib/nonAmcVisits'

interface WorkerWorkloadPanelProps {
  activeWorkers: Profile[]
  visits: VisitView[]
  todayIST: string
  compact?: boolean
}

interface WorkerMetrics {
  worker: Profile
  assigned: number
  inProgress: number
  pending: number
  overdue: number
  upcoming: number
  completed: number
  todayActive: number
  total: number
}

export function WorkerWorkloadPanel({
  activeWorkers,
  visits,
  todayIST,
  compact = false,
}: WorkerWorkloadPanelProps) {
  const rows = useMemo<WorkerMetrics[]>(() => {
    return activeWorkers
      .map((worker) => {
        const wVisits = visits.filter((v) => v.worker_id === worker.id)
        const assigned = wVisits.filter(
          (v) => v.effective_status === 'assigned' || v.effective_status === 'scheduled'
        ).length
        const inProgress = wVisits.filter((v) => v.effective_status === 'in_progress').length
        const pending = wVisits.filter((v) => v.effective_status === 'pending').length
        const overdue = wVisits.filter((v) => v.effective_status === 'overdue').length
        const completed = wVisits.filter((v) => v.effective_status === 'completed').length
        const upcoming = wVisits.filter(
          (v) =>
            v.effective_status !== 'completed' &&
            v.effective_status !== 'overdue' &&
            v.scheduled_date >= todayIST
        ).length
        const todayActive = wVisits.filter(
          (v) => v.scheduled_date === todayIST && v.effective_status !== 'completed'
        ).length

        return {
          worker,
          assigned,
          inProgress,
          pending,
          overdue,
          upcoming,
          completed,
          todayActive,
          total: wVisits.length,
        }
      })
      .sort((a, b) => {
        const activeLoadA = a.overdue * 3 + a.inProgress * 2 + a.assigned + a.pending
        const activeLoadB = b.overdue * 3 + b.inProgress * 2 + b.assigned + b.pending
        if (activeLoadB !== activeLoadA) return activeLoadB - activeLoadA
        return (a.worker.full_name || '').localeCompare(b.worker.full_name || '')
      })
  }, [activeWorkers, visits, todayIST])

  if (activeWorkers.length === 0) {
    return (
      <section className="rounded-lg border border-slate-200 bg-white p-6 text-center">
        <p className="text-sm text-slate-600">No active technicians found.</p>
      </section>
    )
  }

  return (
    <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Technician Workload &amp; Performance Overview
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Live visit distribution across {activeWorkers.length} active technician
            {activeWorkers.length === 1 ? '' : 's'}. Click a technician to open their profile.
          </p>
        </div>
        <Link
          to="/admin/workers"
          className="text-xs font-medium text-slate-700 hover:text-slate-900 underline self-start sm:self-auto"
        >
          Manage Workers →
        </Link>
      </div>

      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3">Technician</th>
              <th className="px-4 py-3 text-right">Today</th>
              <th className="px-4 py-3 text-right">Assigned</th>
              <th className="px-4 py-3 text-right">In Progress</th>
              <th className="px-4 py-3 text-right">Pending</th>
              <th className="px-4 py-3 text-right">Overdue</th>
              {!compact && <th className="px-4 py-3 text-right">Upcoming</th>}
              <th className="px-4 py-3 text-right">Completed</th>
              <th className="px-4 py-3 text-right">Visits</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {rows.map((row) => (
              <tr key={row.worker.id} className="hover:bg-slate-50">
                <td className="px-4 py-3">
                  <Link
                    to={`/admin/workers/${row.worker.id}`}
                    className="font-medium text-slate-900 hover:underline"
                  >
                    {formatWorkerDisplayName(row.worker, 'Unnamed Technician')}
                  </Link>
                  {row.worker.phone && (
                    <div className="text-xs text-slate-500">{row.worker.phone}</div>
                  )}
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  {row.todayActive > 0 ? (
                    <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-800">
                      {row.todayActive} active
                    </span>
                  ) : (
                    <span className="text-xs text-emerald-700 font-medium">Available</span>
                  )}
                </td>
                <td className="px-4 py-3 text-right text-slate-800 font-medium">{row.assigned}</td>
                <td className="px-4 py-3 text-right">
                  <span
                    className={
                      row.inProgress > 0 ? 'font-semibold text-indigo-700' : 'text-slate-500'
                    }
                  >
                    {row.inProgress}
                  </span>
                </td>
                <td className="px-4 py-3 text-right">
                  <span
                    className={
                      row.pending > 0 ? 'font-semibold text-orange-700' : 'text-slate-500'
                    }
                  >
                    {row.pending}
                  </span>
                </td>
                <td className="px-4 py-3 text-right">
                  <span
                    className={row.overdue > 0 ? 'font-semibold text-red-700' : 'text-slate-500'}
                  >
                    {row.overdue}
                  </span>
                </td>
                {!compact && (
                  <td className="px-4 py-3 text-right text-slate-700">{row.upcoming}</td>
                )}
                <td className="px-4 py-3 text-right">
                  <span className="font-medium text-emerald-700">{row.completed}</span>
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  <Link
                    to={`/admin/visits?worker=${row.worker.id}`}
                    className="text-xs font-medium text-slate-700 hover:text-slate-900 underline"
                  >
                    View ({row.total})
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
