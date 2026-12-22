import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { formatIndianDate, formatTimestampIST } from '../../lib/date'
import { formatWorkerDisplayName } from '../../lib/nonAmcVisits'
import {
  extractReportActivities,
  formatGeneratorLabel,
  type EnrichedVisit,
  type ReportQualityStatus,
} from './operationsTypes'

interface VisitQualityControlPanelProps {
  visits: EnrichedVisit[]
}

type QualityFilter = 'all' | ReportQualityStatus

export function VisitQualityControlPanel({ visits }: VisitQualityControlPanelProps) {
  const [filter, setFilter] = useState<QualityFilter>('all')
  const [previewItem, setPreviewItem] = useState<EnrichedVisit | null>(null)

  const completedVisits = useMemo(() => {
    return visits
      .filter((item) => item.visit.effective_status === 'completed')
      .sort((a, b) => {
        const tsA = a.visit.completed_at ?? a.visit.scheduled_date
        const tsB = b.visit.completed_at ?? b.visit.scheduled_date
        return tsB.localeCompare(tsA)
      })
  }, [visits])

  const counts = useMemo(() => {
    const c: Record<QualityFilter, number> = {
      all: completedVisits.length,
      missing: 0,
      incomplete: 0,
      complete: 0,
    }
    for (const item of completedVisits) {
      c[item.reportStatus] += 1
    }
    return c
  }, [completedVisits])

  const filteredCompleted = useMemo(() => {
    if (filter === 'all') return completedVisits
    return completedVisits.filter((item) => item.reportStatus === filter)
  }, [completedVisits, filter])

  const previewActivities = useMemo(
    () => extractReportActivities(previewItem?.report ?? null),
    [previewItem]
  )

  return (
    <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 space-y-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Visit Completion Quality Control (Read-Only)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Review completed maintenance visits and verify service report submissions. Completed
            visits and worker reports are strictly read-only here.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { key: 'all', label: 'All Completed' },
              { key: 'missing', label: 'Missing Report' },
              { key: 'incomplete', label: 'Incomplete Report' },
              { key: 'complete', label: 'Complete Report' },
            ] as const
          ).map((tab) => {
            const active = filter === tab.key
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilter(tab.key)}
                className={`rounded-full px-3 py-1 text-xs font-medium border cursor-pointer ${
                  active
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                {tab.label} ({counts[tab.key]})
              </button>
            )
          })}
        </div>
      </div>

      {completedVisits.length === 0 ? (
        <div className="p-8 text-center">
          <p className="text-sm text-slate-600">
            No completed visits match the current operational filters.
          </p>
        </div>
      ) : filteredCompleted.length === 0 ? (
        <div className="p-8 text-center">
          <p className="text-sm text-slate-600">
            No completed visits in this report quality category.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Visit / Contract</th>
                <th className="px-4 py-3">Customer &amp; Generator</th>
                <th className="px-4 py-3">Technician</th>
                <th className="px-4 py-3">Completed At (IST)</th>
                <th className="px-4 py-3">Report Check</th>
                <th className="px-4 py-3">Photos / Ack</th>
                <th className="px-4 py-3 text-right">Review</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredCompleted.map((item) => {
                const { visit, contract, customer, generator, worker, report } = item
                return (
                  <tr key={visit.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Link
                        to={`/admin/visits/${visit.id}`}
                        className="font-medium text-slate-900 hover:underline"
                      >
                        Visit #{visit.visit_no}
                      </Link>
                      {contract && (
                        <div className="text-xs text-slate-500">{contract.contract_no}</div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">
                        {customer ? customer.name : '—'}
                      </div>
                      <div className="text-xs text-slate-500">
                        {formatGeneratorLabel(generator)}
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-700">
                      {worker ? (
                        <Link to={`/admin/workers/${worker.id}`} className="hover:underline">
                          {formatWorkerDisplayName(worker, 'Worker')}
                        </Link>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-700">
                      <div>{formatTimestampIST(visit.completed_at)}</div>
                      <div className="text-slate-400">
                        Sched: {formatIndianDate(visit.scheduled_date)}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {item.reportStatus === 'complete' ? (
                        <span className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                          Report Complete
                        </span>
                      ) : item.reportStatus === 'incomplete' ? (
                        <div>
                          <span className="inline-flex items-center rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
                            Incomplete
                          </span>
                          <div className="text-[11px] text-amber-700 mt-0.5">
                            Missing: {item.missingReportFields.join(', ')}
                          </div>
                        </div>
                      ) : (
                        <span className="inline-flex items-center rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700">
                          Missing Report
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700 whitespace-nowrap">
                      {report ? (
                        <div>
                          <div>Photos: {report.photo_paths?.length ?? 0}</div>
                          <div className="text-slate-500 truncate max-w-36">
                            Ack: {report.customer_ack_name || '—'}
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-right space-x-2">
                      {report && (
                        <button
                          type="button"
                          onClick={() => setPreviewItem(item)}
                          className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          View Report
                        </button>
                      )}
                      <Link
                        to={`/admin/visits/${visit.id}`}
                        className="text-xs font-medium text-slate-700 hover:text-slate-900 underline"
                      >
                        Open Visit
                      </Link>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Read-Only Service Report Preview Modal */}
      {previewItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-2xl rounded-lg border border-slate-200 bg-white shadow-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h4 className="text-base font-semibold text-slate-900">
                  Service Report —{' '}
                  {previewItem.contract?.contract_no
                    ? `${previewItem.contract.contract_no} · `
                    : ''}
                  Visit #{previewItem.visit.visit_no}
                </h4>
                <p className="text-xs text-slate-500">
                  Read-only verification · {previewItem.customer?.name || 'Customer'} (
                  {formatGeneratorLabel(previewItem.generator)})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto text-sm">
              {previewItem.report ? (
                <>
                  <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                        Submitted At (IST)
                      </dt>
                      <dd className="mt-1 text-slate-900">
                        {formatTimestampIST(previewItem.report.submitted_at)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                        Customer Acknowledgement
                      </dt>
                      <dd className="mt-1 text-slate-900">
                        {previewItem.report.customer_ack_name || '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                        Photos / Signature
                      </dt>
                      <dd className="mt-1 text-slate-900">
                        {previewItem.report.photo_paths?.length ?? 0} photo(s) ·{' '}
                        {previewItem.report.customer_signature_path ? 'Signed' : 'No signature'}
                      </dd>
                    </div>
                  </dl>

                  {previewItem.missingReportFields.length > 0 && (
                    <div className="rounded-md border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                      Incomplete report items: {previewItem.missingReportFields.join(', ')}.
                    </div>
                  )}

                  <div>
                    <h5 className="text-xs font-medium uppercase tracking-wide text-slate-500 mb-1">
                      Technician Remarks
                    </h5>
                    <p className="rounded-md border border-slate-200 bg-slate-50 p-3 text-slate-800 whitespace-pre-wrap">
                      {previewItem.report.remarks?.trim() || 'No remarks recorded.'}
                    </p>
                  </div>

                  <div>
                    <h5 className="text-xs font-medium uppercase tracking-wide text-slate-500 mb-1">
                      Recorded Activities ({previewActivities.length})
                    </h5>
                    {previewActivities.length === 0 ? (
                      <p className="text-xs text-slate-500">No activities listed.</p>
                    ) : (
                      <ul className="list-disc pl-5 space-y-1 text-slate-800">
                        {previewActivities.map((act, idx) => (
                          <li key={idx}>{act}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                </>
              ) : (
                <p className="text-sm text-red-700">
                  No service report exists for this completed visit.
                </p>
              )}
            </div>

            <div className="px-6 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <Link
                to={`/admin/visits/${previewItem.visit.id}`}
                className="rounded-md bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                Open Full Visit Details →
              </Link>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
