import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { exportToCSV } from '../../lib/csv'
import { formatWorkerDisplayName } from '../../lib/nonAmcVisits'
import type { DateRange, ReportsDataset } from './types'

interface WorkerReportsProps {
  data: ReportsDataset
  dateRange: DateRange
}

type SortKey = 'completion_desc' | 'assigned_desc' | 'completed_desc' | 'overdue_desc' | 'name_asc'

function inRange(dateStr: string, range: DateRange): boolean {
  if (range.from && dateStr < range.from) return false
  if (range.to && dateStr > range.to) return false
  return true
}

export function WorkerReports({ data, dateRange }: WorkerReportsProps) {
  const [search, setSearch] = useState('')
  const [activeFilter, setActiveFilter] = useState<'all' | 'active' | 'inactive'>('all')
  const [sortBy, setSortBy] = useState<SortKey>('completion_desc')

  const rows = useMemo(() => {
    const workers = data.profiles.filter((p) => p.role === 'worker')
    const periodVisits = data.visits.filter((v) => inRange(v.scheduled_date, dateRange))

    return workers.map((w) => {
      const wVisits = periodVisits.filter((v) => v.worker_id === w.id)
      const assigned = wVisits.length
      const completed = wVisits.filter((v) => v.effective_status === 'completed').length
      const pending = wVisits.filter((v) => v.effective_status === 'pending').length
      const inProgress = wVisits.filter((v) => v.effective_status === 'in_progress').length
      const overdue = wVisits.filter((v) => v.effective_status === 'overdue').length
      const completionRate = assigned > 0 ? Math.round((completed / assigned) * 1000) / 10 : 0

      return {
        id: w.id,
        name: formatWorkerDisplayName(w, 'Unnamed Worker'),
        phone: w.phone || '—',
        isActive: w.is_active,
        assigned,
        completed,
        pending,
        inProgress,
        overdue,
        completionRate,
      }
    })
  }, [data.profiles, data.visits, dateRange])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = rows.filter((r) => {
      if (activeFilter === 'active' && !r.isActive) return false
      if (activeFilter === 'inactive' && r.isActive) return false
      if (q && !r.name.toLowerCase().includes(q) && !r.phone.toLowerCase().includes(q)) {
        return false
      }
      return true
    })

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case 'assigned_desc':
          return b.assigned - a.assigned
        case 'completed_desc':
          return b.completed - a.completed
        case 'overdue_desc':
          return b.overdue - a.overdue
        case 'name_asc':
          return a.name.localeCompare(b.name)
        case 'completion_desc':
        default:
          return b.completionRate - a.completionRate || b.completed - a.completed
      }
    })
  }, [rows, search, activeFilter, sortBy])

  const totals = useMemo(() => {
    const assigned = rows.reduce((s, r) => s + r.assigned, 0)
    const completed = rows.reduce((s, r) => s + r.completed, 0)
    const overdue = rows.reduce((s, r) => s + r.overdue, 0)
    const overallRate = assigned > 0 ? Math.round((completed / assigned) * 1000) / 10 : 0
    return {
      totalWorkers: rows.length,
      activeWorkers: rows.filter((r) => r.isActive).length,
      assigned,
      completed,
      overdue,
      overallRate,
    }
  }, [rows])

  function handleExportCSV() {
    exportToCSV(
      `worker-performance-${data.todayIST}.csv`,
      [
        'Worker Name',
        'Account Status',
        'Assigned Visits',
        'Completed Visits',
        'Pending Visits',
        'In-Progress Visits',
        'Overdue Visits',
        'Completion Rate (%)',
      ],
      filtered.map((r) => [
        r.name,
        r.isActive ? 'Active' : 'Inactive',
        r.assigned,
        r.completed,
        r.pending,
        r.inProgress,
        r.overdue,
        r.assigned > 0 ? `${r.completionRate}%` : '0%',
      ])
    )
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Workers</p>
          <p className="mt-1 text-2xl font-semibold text-slate-900">{totals.totalWorkers}</p>
          <p className="text-xs text-slate-500">{totals.activeWorkers} active</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Assigned Visits (Period)
          </p>
          <p className="mt-1 text-2xl font-semibold text-slate-900">{totals.assigned}</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Completed Visits
          </p>
          <p className="mt-1 text-2xl font-semibold text-emerald-700">{totals.completed}</p>
          <p className="text-xs text-red-700">{totals.overdue} overdue</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Overall Completion Rate
          </p>
          <p className="mt-1 text-2xl font-semibold text-slate-900">{totals.overallRate}%</p>
        </div>
      </div>

      <div className="no-print rounded-lg border border-slate-200 bg-white p-4 flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search worker name..."
          className="flex-1 min-w-48 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
        />

        <select
          value={activeFilter}
          onChange={(e) => setActiveFilter(e.target.value as 'all' | 'active' | 'inactive')}
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
        >
          <option value="all">All Workers</option>
          <option value="active">Active Only</option>
          <option value="inactive">Inactive Only</option>
        </select>

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortKey)}
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
        >
          <option value="completion_desc">Completion Rate (High-Low)</option>
          <option value="assigned_desc">Assigned Visits (High-Low)</option>
          <option value="completed_desc">Completed Visits (High-Low)</option>
          <option value="overdue_desc">Overdue Visits (High-Low)</option>
          <option value="name_asc">Worker Name (A-Z)</option>
        </select>

        <button
          type="button"
          onClick={handleExportCSV}
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          Export CSV
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
          No worker performance records match the selected filters.
        </div>
      ) : (
        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Worker Name</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Assigned</th>
                  <th className="px-4 py-3 text-right">Completed</th>
                  <th className="px-4 py-3 text-right">Pending</th>
                  <th className="px-4 py-3 text-right">In Progress</th>
                  <th className="px-4 py-3 text-right">Overdue</th>
                  <th className="px-4 py-3 w-44">Completion Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filtered.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-900">
                      <Link
                        to={`/admin/workers/${r.id}`}
                        className="underline decoration-slate-300 hover:decoration-slate-900"
                      >
                        {r.name}
                      </Link>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {r.isActive ? (
                        <span className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                          Active
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                          Inactive
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-slate-900">{r.assigned}</td>
                    <td className="px-4 py-3 text-right text-emerald-700 font-medium">
                      {r.completed}
                    </td>
                    <td className="px-4 py-3 text-right text-amber-700">{r.pending}</td>
                    <td className="px-4 py-3 text-right text-indigo-700">{r.inProgress}</td>
                    <td className="px-4 py-3 text-right text-red-700 font-medium">{r.overdue}</td>
                    <td className="px-4 py-3">
                      {r.assigned === 0 ? (
                        <span className="text-xs text-slate-400">No visits</span>
                      ) : (
                        <div className="space-y-1">
                          <div className="flex justify-between text-xs font-medium text-slate-800">
                            <span>{r.completionRate}%</span>
                          </div>
                          <div className="w-full h-2 bg-slate-100 rounded border border-slate-200 overflow-hidden">
                            <div
                              className="h-full bg-emerald-600"
                              style={{ width: `${Math.min(100, r.completionRate)}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
