import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { addDaysYmd, daysSinceDate, formatIndianDate } from '../../lib/date'
import { formatWorkerDisplayName } from '../../lib/nonAmcVisits'
import { StatusBadge } from '../StatusBadge'
import { formatGeneratorLabel, type EnrichedVisit } from './operationsTypes'

interface PriorityDelayPanelProps {
  visits: EnrichedVisit[]
  todayIST: string
  onQuickAssign?: (item: EnrichedVisit) => void
}

type AttentionCategory =
  | 'all'
  | 'overdue'
  | 'assigned_not_started'
  | 'pending'
  | 'unassigned_approaching'
  | 'incomplete_report'

interface AttentionItem {
  key: string
  category: Exclude<AttentionCategory, 'all'>
  label: string
  badgeClass: string
  detail: string
  enriched: EnrichedVisit
}

export function PriorityDelayPanel({
  visits,
  todayIST,
  onQuickAssign,
}: PriorityDelayPanelProps) {
  const [selectedCategory, setSelectedCategory] = useState<AttentionCategory>('all')

  const upcomingCutoff = useMemo(() => addDaysYmd(todayIST, 7), [todayIST])

  const { items, counts } = useMemo(() => {
    const list: AttentionItem[] = []
    const countMap: Record<AttentionCategory, number> = {
      all: 0,
      overdue: 0,
      assigned_not_started: 0,
      pending: 0,
      unassigned_approaching: 0,
      incomplete_report: 0,
    }

    for (const item of visits) {
      const v = item.visit

      // 1. Overdue visits (never completed)
      if (v.effective_status === 'overdue' && v.status !== 'completed') {
        const overdueDays = Math.max(1, daysSinceDate(v.scheduled_date, todayIST))
        list.push({
          key: `${v.id}-overdue`,
          category: 'overdue',
          label: 'Overdue',
          badgeClass: 'border-red-200 bg-red-50 text-red-700',
          detail: `${overdueDays} day${overdueDays === 1 ? '' : 's'} past scheduled date (${formatIndianDate(v.scheduled_date)}).`,
          enriched: item,
        })
        countMap.overdue += 1
      }

      // 2. Assigned but not started on/past scheduled date
      if (
        v.worker_id !== null &&
        v.started_at === null &&
        v.status !== 'completed' &&
        v.status !== 'in_progress' &&
        v.scheduled_date <= todayIST
      ) {
        const daysPast = daysSinceDate(v.scheduled_date, todayIST)
        list.push({
          key: `${v.id}-assigned-not-started`,
          category: 'assigned_not_started',
          label: 'Assigned, Not Started',
          badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
          detail:
            daysPast === 0
              ? 'Scheduled for today (IST) and not yet started by the assigned technician.'
              : `Scheduled ${daysPast} day${daysPast === 1 ? '' : 's'} ago with no start timestamp recorded.`,
          enriched: item,
        })
        countMap.assigned_not_started += 1
      }

      // 3. Pending visits requiring admin follow-up
      // Note: visits table has no pending_since / updated_at column, so pending duration is intentionally omitted.
      if (v.status === 'pending') {
        list.push({
          key: `${v.id}-pending`,
          category: 'pending',
          label: 'Pending Follow-up',
          badgeClass: 'border-orange-200 bg-orange-50 text-orange-800',
          detail: v.pending_reason
            ? `Reason: ${v.pending_reason}`
            : 'Marked pending with no pending reason recorded.',
          enriched: item,
        })
        countMap.pending += 1
      }

      // 4. Unassigned and approaching scheduled date (today through next 7 days)
      if (
        v.worker_id === null &&
        v.status !== 'completed' &&
        v.scheduled_date >= todayIST &&
        v.scheduled_date <= upcomingCutoff
      ) {
        const daysAway = daysSinceDate(todayIST, v.scheduled_date)
        list.push({
          key: `${v.id}-unassigned-approaching`,
          category: 'unassigned_approaching',
          label: 'Unassigned & Approaching',
          badgeClass: 'border-yellow-300 bg-yellow-50 text-yellow-900',
          detail:
            daysAway === 0
              ? 'Scheduled for today (IST) with no technician assigned.'
              : `Scheduled in ${daysAway} day${daysAway === 1 ? '' : 's'} (${formatIndianDate(v.scheduled_date)}) with no technician assigned.`,
          enriched: item,
        })
        countMap.unassigned_approaching += 1
      }

      // 5. Completed visits with missing or incomplete service report
      if (v.effective_status === 'completed' && item.reportStatus !== 'complete') {
        list.push({
          key: `${v.id}-incomplete-report`,
          category: 'incomplete_report',
          label: item.reportStatus === 'missing' ? 'Missing Report' : 'Incomplete Report',
          badgeClass: 'border-purple-200 bg-purple-50 text-purple-800',
          detail:
            item.reportStatus === 'missing'
              ? 'Visit is marked completed, but no service report has been submitted.'
              : `Missing report fields: ${item.missingReportFields.join(', ')}.`,
          enriched: item,
        })
        countMap.incomplete_report += 1
      }
    }

    countMap.all = list.length

    list.sort((a, b) =>
      a.enriched.visit.scheduled_date.localeCompare(b.enriched.visit.scheduled_date)
    )

    return { items: list, counts: countMap }
  }, [visits, todayIST, upcomingCutoff])

  const visibleItems = useMemo(() => {
    if (selectedCategory === 'all') return items
    return items.filter((it) => it.category === selectedCategory)
  }, [items, selectedCategory])

  return (
    <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 space-y-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Visit Delays &amp; Operational Attention
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Derived strictly from live database statuses, scheduled dates, start timestamps, and
            service reports. Pending duration is omitted because the database does not store a
            pending timestamp.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { key: 'all', label: 'All Alerts' },
              { key: 'overdue', label: 'Overdue' },
              { key: 'assigned_not_started', label: 'Assigned, Not Started' },
              { key: 'pending', label: 'Pending' },
              { key: 'unassigned_approaching', label: 'Unassigned (≤ 7d)' },
              { key: 'incomplete_report', label: 'Report Issues' },
            ] as const
          ).map((pill) => {
            const active = selectedCategory === pill.key
            return (
              <button
                key={pill.key}
                type="button"
                onClick={() => setSelectedCategory(pill.key)}
                className={`rounded-full px-3 py-1 text-xs font-medium border cursor-pointer ${
                  active
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                {pill.label} ({counts[pill.key]})
              </button>
            )
          })}
        </div>
      </div>

      {visibleItems.length === 0 ? (
        <div className="p-8 text-center">
          <p className="text-sm text-slate-600">
            No operational attention items in this category for the current filters.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Attention Flag</th>
                <th className="px-4 py-3">Visit / Contract</th>
                <th className="px-4 py-3">Customer &amp; Generator</th>
                <th className="px-4 py-3">Scheduled Date</th>
                <th className="px-4 py-3">Worker</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {visibleItems.map((row) => {
                const { visit, contract, customer, generator, worker } = row.enriched
                return (
                  <tr key={row.key} className="hover:bg-slate-50 align-top">
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${row.badgeClass}`}
                      >
                        {row.label}
                      </span>
                      <p className="text-xs text-slate-600 mt-1 max-w-xs">{row.detail}</p>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Link
                        to={`/admin/visits/${visit.id}`}
                        className="font-medium text-slate-900 hover:underline"
                      >
                        Visit #{visit.visit_no}
                      </Link>
                      {contract && (
                        <div className="text-xs text-slate-500">
                          <Link
                            to={`/admin/contracts/${contract.id}`}
                            className="hover:underline"
                          >
                            {contract.contract_no}
                          </Link>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">
                        {customer ? (
                          <Link
                            to={`/admin/customers/${customer.id}`}
                            className="hover:underline"
                          >
                            {customer.name}
                          </Link>
                        ) : (
                          '—'
                        )}
                      </div>
                      <div className="text-xs text-slate-500">
                        {formatGeneratorLabel(generator)}
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-700">
                      {formatIndianDate(visit.scheduled_date)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-700">
                      {worker ? (
                        <Link
                          to={`/admin/workers/${worker.id}`}
                          className="hover:underline text-slate-800"
                        >
                          {formatWorkerDisplayName(worker, 'Worker')}
                        </Link>
                      ) : (
                        <span className="text-amber-700 font-medium">Unassigned</span>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <StatusBadge status={visit.effective_status} />
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-right space-x-2">
                      {onQuickAssign && visit.status !== 'completed' && (
                        <button
                          type="button"
                          onClick={() => onQuickAssign(row.enriched)}
                          className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          {worker ? 'Reassign' : 'Assign'}
                        </button>
                      )}
                      <Link
                        to={`/admin/visits/${visit.id}`}
                        className="text-xs font-medium text-slate-700 hover:text-slate-900 underline"
                      >
                        Open
                      </Link>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
