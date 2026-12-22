import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { addDaysYmd, daysSinceDate, formatIndianDate } from '../../lib/date'
import { formatWorkerDisplayName } from '../../lib/nonAmcVisits'
import { StatusBadge } from '../StatusBadge'
import {
  exportOperationsVisitsCSV,
  formatGeneratorLabel,
  type EnrichedVisit,
} from './operationsTypes'

interface DailyServiceControlBoardProps {
  selectedDate: string
  todayIST: string
  onChangeDate: (nextDate: string) => void
  filteredVisits: EnrichedVisit[]
  onQuickAssign?: (item: EnrichedVisit) => void
  printDispatchUrl?: string
}

interface BoardSection {
  key: 'unassigned' | 'assigned' | 'in_progress' | 'completed' | 'pending' | 'overdue'
  title: string
  description: string
  headerClass: string
  badgeClass: string
  items: EnrichedVisit[]
}

export function DailyServiceControlBoard({
  selectedDate,
  todayIST,
  onChangeDate,
  filteredVisits,
  onQuickAssign,
  printDispatchUrl,
}: DailyServiceControlBoardProps) {
  const isToday = selectedDate === todayIST

  const { sections, visibleBoardVisits } = useMemo(() => {
    const dayVisits = filteredVisits.filter((item) => item.visit.scheduled_date === selectedDate)

    const unassigned: EnrichedVisit[] = []
    const assigned: EnrichedVisit[] = []
    const inProgress: EnrichedVisit[] = []
    const completed: EnrichedVisit[] = []
    const pending: EnrichedVisit[] = []
    const overdue: EnrichedVisit[] = []

    const overduePool = isToday
      ? filteredVisits.filter(
          (item) =>
            item.visit.effective_status === 'overdue' && item.visit.status !== 'completed'
        )
      : dayVisits.filter(
          (item) =>
            item.visit.effective_status === 'overdue' && item.visit.status !== 'completed'
        )

    for (const item of overduePool) {
      overdue.push(item)
    }

    for (const item of dayVisits) {
      const eff = item.visit.effective_status
      // Never classify completed visits as overdue
      if (eff === 'completed' || item.visit.status === 'completed') {
        completed.push(item)
      } else if (eff === 'overdue') {
        // Already placed in overdue section
        continue
      } else if (eff === 'in_progress') {
        inProgress.push(item)
      } else if (eff === 'pending') {
        pending.push(item)
      } else if (!item.visit.worker_id) {
        unassigned.push(item)
      } else {
        assigned.push(item)
      }
    }

    const builtSections: BoardSection[] = [
      {
        key: 'unassigned',
        title: 'Unassigned',
        description: `Visits on ${formatIndianDate(selectedDate)} without an assigned technician`,
        headerClass: 'border-amber-200 bg-amber-50/70',
        badgeClass: 'bg-amber-100 text-amber-800',
        items: unassigned,
      },
      {
        key: 'assigned',
        title: 'Assigned',
        description: `Technician assigned for ${formatIndianDate(selectedDate)}, not yet started`,
        headerClass: 'border-blue-200 bg-blue-50/70',
        badgeClass: 'bg-blue-100 text-blue-800',
        items: assigned,
      },
      {
        key: 'in_progress',
        title: 'In Progress',
        description: `Field service actively underway on ${formatIndianDate(selectedDate)}`,
        headerClass: 'border-indigo-200 bg-indigo-50/70',
        badgeClass: 'bg-indigo-100 text-indigo-800',
        items: inProgress,
      },
      {
        key: 'pending',
        title: 'Pending',
        description: `Paused or awaiting follow-up on ${formatIndianDate(selectedDate)}`,
        headerClass: 'border-orange-200 bg-orange-50/70',
        badgeClass: 'bg-orange-100 text-orange-800',
        items: pending,
      },
      {
        key: 'overdue',
        title: 'Overdue',
        description: isToday
          ? 'All active non-completed visits past their scheduled date (IST)'
          : `Uncompleted visits scheduled on ${formatIndianDate(selectedDate)} that are overdue`,
        headerClass: 'border-red-200 bg-red-50/70',
        badgeClass: 'bg-red-100 text-red-800',
        items: overdue,
      },
      {
        key: 'completed',
        title: 'Completed',
        description: `Completed visits scheduled for ${formatIndianDate(selectedDate)}`,
        headerClass: 'border-emerald-200 bg-emerald-50/70',
        badgeClass: 'bg-emerald-100 text-emerald-800',
        items: completed,
      },
    ]

    const seen = new Set<string>()
    const combined: EnrichedVisit[] = []
    for (const sec of builtSections) {
      for (const item of sec.items) {
        if (!seen.has(item.visit.id)) {
          seen.add(item.visit.id)
          combined.push(item)
        }
      }
    }

    return { sections: builtSections, visibleBoardVisits: combined }
  }, [filteredVisits, selectedDate, isToday])

  function handleExportDailyBoard() {
    exportOperationsVisitsCSV(`daily-service-board-${selectedDate}.csv`, visibleBoardVisits)
  }

  return (
    <div className="space-y-4">
      {/* Date Navigation & Export Bar */}
      <div className="rounded-lg border border-slate-200 bg-white p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Daily Service Control Board — {formatIndianDate(selectedDate)}
            {isToday && (
              <span className="ml-2 inline-flex items-center rounded-md bg-slate-900 px-2 py-0.5 text-xs font-medium text-white">
                Today (IST)
              </span>
            )}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {visibleBoardVisits.length} visit{visibleBoardVisits.length === 1 ? '' : 's'} shown
            across 6 operational stages
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onChangeDate(addDaysYmd(selectedDate, -1))}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            ← Prev Day
          </button>

          <input
            type="date"
            aria-label="Select service date"
            value={selectedDate}
            onChange={(e) => {
              if (e.target.value) onChangeDate(e.target.value)
            }}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
          />

          <button
            type="button"
            onClick={() => onChangeDate(addDaysYmd(selectedDate, 1))}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Next Day →
          </button>

          {!isToday && (
            <button
              type="button"
              onClick={() => onChangeDate(todayIST)}
              className="rounded-md border border-slate-300 bg-slate-100 px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-200 cursor-pointer"
            >
              Today
            </button>
          )}

          <button
            type="button"
            disabled={visibleBoardVisits.length === 0}
            onClick={handleExportDailyBoard}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            Export Board CSV
          </button>

          {printDispatchUrl && (
            <Link
              to={printDispatchUrl}
              className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
            >
              Print Dispatch Sheet
            </Link>
          )}
        </div>
      </div>

      {/* 6 Logical Board Sections */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {sections.map((section) => (
          <section
            key={section.key}
            className="rounded-lg border border-slate-200 bg-white overflow-hidden flex flex-col"
          >
            <div
              className={`px-4 py-3 border-b flex items-center justify-between gap-2 ${section.headerClass}`}
            >
              <div>
                <h4 className="text-sm font-semibold text-slate-900">{section.title}</h4>
                <p className="text-xs text-slate-600">{section.description}</p>
              </div>
              <span
                className={`inline-flex items-center justify-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${section.badgeClass}`}
              >
                {section.items.length}
              </span>
            </div>

            {section.items.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No {section.title.toLowerCase()} visits for this view.
              </div>
            ) : (
              <ul className="divide-y divide-slate-200 max-h-96 overflow-y-auto">
                {section.items.map((item) => {
                  const overdueDays =
                    item.visit.effective_status === 'overdue'
                      ? Math.max(0, daysSinceDate(item.visit.scheduled_date, todayIST))
                      : 0

                  return (
                    <li key={item.visit.id} className="p-3.5 hover:bg-slate-50 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              to={`/admin/visits/${item.visit.id}`}
                              className="text-sm font-semibold text-slate-900 hover:underline"
                            >
                              {item.contract?.contract_no
                                ? `${item.contract.contract_no} · Visit #${item.visit.visit_no}`
                                : `Visit #${item.visit.visit_no}`}
                            </Link>
                            <StatusBadge status={item.visit.effective_status} />
                            {overdueDays > 0 && (
                              <span className="text-[11px] font-medium text-red-700">
                                {overdueDays}d overdue
                              </span>
                            )}
                          </div>
                          <p className="text-sm text-slate-800 mt-0.5 truncate">
                            {item.customer ? (
                              <Link
                                to={`/admin/customers/${item.customer.id}`}
                                className="hover:underline"
                              >
                                {item.customer.name}
                              </Link>
                            ) : (
                              'Unknown Customer'
                            )}
                            {item.customer?.site_location && (
                              <span className="text-xs text-slate-500">
                                {' '}
                                · {item.customer.site_location}
                              </span>
                            )}
                          </p>
                          <p className="text-xs text-slate-600 truncate">
                            {formatGeneratorLabel(item.generator)}
                          </p>
                        </div>

                        <div className="flex flex-col items-end gap-1.5 shrink-0">
                          <Link
                            to={`/admin/visits/${item.visit.id}`}
                            className="text-xs font-medium text-slate-700 hover:text-slate-900 underline"
                          >
                            Details →
                          </Link>
                          {onQuickAssign && item.visit.status !== 'completed' && (
                            <button
                              type="button"
                              onClick={() => onQuickAssign(item)}
                              className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                            >
                              {item.worker ? 'Reassign' : 'Assign'}
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pt-1 border-t border-slate-100">
                        <span>
                          Scheduled:{' '}
                          <span className="font-medium text-slate-700">
                            {formatIndianDate(item.visit.scheduled_date)}
                          </span>
                        </span>
                        <span>
                          Worker:{' '}
                          {item.worker ? (
                            <Link
                              to={`/admin/workers/${item.worker.id}`}
                              className="font-medium text-slate-800 hover:underline"
                            >
                              {formatWorkerDisplayName(item.worker, 'Worker')}
                            </Link>
                          ) : (
                            <span className="font-medium text-amber-700">Unassigned</span>
                          )}
                        </span>
                      </div>

                      {item.visit.pending_reason && item.visit.status === 'pending' && (
                        <p className="text-xs text-orange-800 bg-orange-50 border border-orange-200 rounded px-2 py-1">
                          Pending reason: {item.visit.pending_reason}
                        </p>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        ))}
      </div>
    </div>
  )
}
