import { Link } from 'react-router-dom'
import { formatIndianDate, formatTimestampIST, getTodayIST } from '../../lib/date'
import type { AmcContractView, Profile, Quotation, VisitView } from '../../types/database'

interface ContractTimelineProps {
  contract: AmcContractView
  visits: VisitView[]
  workerMap: Map<string, Profile>
  linkedQuotation: Quotation | null
  parentContract: AmcContractView | null
  childContract: AmcContractView | null
}

interface TimelineEvent {
  id: string
  sortKey: string
  dateLabel: string
  title: string
  description: string
  link?: string
  tone: 'neutral' | 'success' | 'warning' | 'info'
}

const DOT_STYLES: Record<TimelineEvent['tone'], string> = {
  neutral: 'bg-slate-400',
  success: 'bg-emerald-600',
  warning: 'bg-amber-600',
  info: 'bg-blue-600',
}

export function ContractTimeline({
  contract,
  visits,
  workerMap,
  linkedQuotation,
  parentContract,
  childContract,
}: ContractTimelineProps) {
  const todayIST = getTodayIST()
  const events: TimelineEvent[] = []

  if (parentContract) {
    events.push({
      id: `parent-${parentContract.id}`,
      sortKey: parentContract.end_date,
      dateLabel: formatIndianDate(parentContract.end_date),
      title: `Renewed from ${parentContract.contract_no}`,
      description: `Previous AMC contract ended on ${formatIndianDate(parentContract.end_date)}.`,
      link: `/admin/contracts/${parentContract.id}`,
      tone: 'info',
    })
  }

  if (linkedQuotation) {
    events.push({
      id: `quote-${linkedQuotation.id}`,
      sortKey: linkedQuotation.created_at,
      dateLabel: formatIndianDate(linkedQuotation.quote_date),
      title: `Linked Quotation ${linkedQuotation.quotation_no} (v${linkedQuotation.version})`,
      description: `Status: ${linkedQuotation.status}`,
      link: `/admin/quotations/${linkedQuotation.id}`,
      tone: 'info',
    })
  }

  events.push({
    id: `created-${contract.id}`,
    sortKey: contract.created_at,
    dateLabel: formatTimestampIST(contract.created_at),
    title: `Contract ${contract.contract_no} Created`,
    description: `Planned for ${contract.visits_count} scheduled visits.`,
    tone: 'neutral',
  })

  events.push({
    id: `start-${contract.id}`,
    sortKey: `${contract.start_date}T00:00:00Z`,
    dateLabel: formatIndianDate(contract.start_date),
    title: contract.start_date <= todayIST ? 'Contract Period Started' : 'Scheduled Start Date',
    description: `Coverage begins on ${formatIndianDate(contract.start_date)}.`,
    tone: 'info',
  })

  // Factual visit completion / start timestamps from v_visits
  for (const v of visits) {
    const worker = v.worker_id ? workerMap.get(v.worker_id) : null
    if (v.started_at) {
      events.push({
        id: `visit-start-${v.id}`,
        sortKey: v.started_at,
        dateLabel: formatTimestampIST(v.started_at),
        title: `Visit #${v.visit_no} Started`,
        description: worker?.full_name ? `Technician: ${worker.full_name}` : 'Maintenance started',
        link: `/admin/visits/${v.id}`,
        tone: 'info',
      })
    }
    if (v.completed_at) {
      events.push({
        id: `visit-done-${v.id}`,
        sortKey: v.completed_at,
        dateLabel: formatTimestampIST(v.completed_at),
        title: `Visit #${v.visit_no} Completed`,
        description: worker?.full_name
          ? `Completed by ${worker.full_name} (scheduled ${formatIndianDate(v.scheduled_date)}).`
          : `Completed (scheduled ${formatIndianDate(v.scheduled_date)}).`,
        link: `/admin/visits/${v.id}`,
        tone: 'success',
      })
    }
  }

  events.push({
    id: `end-${contract.id}`,
    sortKey: `${contract.end_date}T23:59:59Z`,
    dateLabel: formatIndianDate(contract.end_date),
    title: contract.end_date < todayIST ? 'Contract Expired' : 'Scheduled Expiry Date',
    description: `Coverage ends on ${formatIndianDate(contract.end_date)}.`,
    tone: contract.end_date < todayIST ? 'warning' : 'neutral',
  })

  if (childContract) {
    events.push({
      id: `child-${childContract.id}`,
      sortKey: childContract.created_at,
      dateLabel: formatTimestampIST(childContract.created_at),
      title: `Renewed as ${childContract.contract_no}`,
      description: `New contract period ${formatIndianDate(childContract.start_date)} – ${formatIndianDate(childContract.end_date)}.`,
      link: `/admin/contracts/${childContract.id}`,
      tone: 'success',
    })
  }

  events.sort((a, b) => a.sortKey.localeCompare(b.sortKey))

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-6">
      <h3 className="text-base font-semibold text-slate-900 mb-4">Contract Timeline</h3>
      <ol className="relative border-l border-slate-200 ml-2 space-y-4">
        {events.map((ev) => (
          <li key={ev.id} className="pl-5 relative">
            <span
              className={`absolute -left-1.5 top-1.5 h-3 w-3 rounded-full border-2 border-white ${DOT_STYLES[ev.tone]}`}
            />
            <p className="text-xs text-slate-500">{ev.dateLabel}</p>
            <p className="text-sm font-medium text-slate-900">
              {ev.link ? (
                <Link
                  to={ev.link}
                  className="underline decoration-slate-300 hover:decoration-slate-900"
                >
                  {ev.title}
                </Link>
              ) : (
                ev.title
              )}
            </p>
            <p className="text-xs text-slate-600">{ev.description}</p>
          </li>
        ))}
      </ol>
    </section>
  )
}
