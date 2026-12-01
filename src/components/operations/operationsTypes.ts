import { exportToCSV } from '../../lib/csv'
import { formatTimestampIST } from '../../lib/date'
import { formatStatusLabel } from '../StatusBadge'
import type {
  AmcContractView,
  Customer,
  Generator,
  Profile,
  VisitReport,
  VisitView,
} from '../../types/database'

export type ReportQualityStatus = 'complete' | 'incomplete' | 'missing'

export interface EnrichedVisit {
  visit: VisitView
  contract: AmcContractView | null
  customer: Customer | null
  generator: Generator | null
  worker: Profile | null
  report: VisitReport | null
  reportStatus: ReportQualityStatus
  missingReportFields: string[]
}

export function formatGeneratorLabel(gen: Generator | null | undefined): string {
  if (!gen) return '—'
  const parts = [
    gen.manufacturer,
    gen.model,
    gen.kva !== null && gen.kva !== undefined ? `${gen.kva} kVA` : null,
  ].filter(Boolean)
  return parts.length > 0 ? parts.join(' · ') : gen.serial_number || 'Generator'
}

export function extractReportActivities(report: VisitReport | null): string[] {
  if (!report || !Array.isArray(report.activities)) return []
  return report.activities
    .map((item) => (typeof item === 'string' ? item.trim() : JSON.stringify(item)))
    .filter((s) => s.length > 0)
}

export function evaluateVisitReport(report: VisitReport | null): {
  status: ReportQualityStatus
  missingFields: string[]
} {
  if (!report) {
    return { status: 'missing', missingFields: ['Service Report'] }
  }

  const missing: string[] = []
  if (!report.remarks || report.remarks.trim().length === 0) {
    missing.push('Remarks')
  }
  const activities = extractReportActivities(report)
  if (activities.length === 0) {
    missing.push('Activities')
  }
  if (!report.customer_ack_name || report.customer_ack_name.trim().length === 0) {
    missing.push('Customer Acknowledgement')
  }

  return {
    status: missing.length === 0 ? 'complete' : 'incomplete',
    missingFields: missing,
  }
}

export function formatReportAvailability(item: EnrichedVisit): string {
  if (item.reportStatus === 'missing') return 'Missing'
  if (item.reportStatus === 'incomplete') {
    return `Incomplete (${item.missingReportFields.join(', ')})`
  }
  return 'Available (Complete)'
}

export function exportOperationsVisitsCSV(filename: string, items: EnrichedVisit[]): void {
  const headers = [
    'Visit ID',
    'Visit #',
    'Contract No',
    'Customer',
    'Generator',
    'Worker',
    'Scheduled Date',
    'Visit Status',
    'Started Date/Time (IST)',
    'Completed Date/Time (IST)',
    'Report Availability',
  ]

  const rows = items.map((item) => [
    item.visit.id,
    `Visit #${item.visit.visit_no}`,
    item.contract?.contract_no ?? '',
    item.customer?.name ?? '',
    formatGeneratorLabel(item.generator),
    item.worker ? item.worker.full_name || item.worker.phone || '' : 'Unassigned',
    item.visit.scheduled_date,
    formatStatusLabel(item.visit.effective_status),
    item.visit.started_at ? formatTimestampIST(item.visit.started_at) : '',
    item.visit.completed_at ? formatTimestampIST(item.visit.completed_at) : '',
    formatReportAvailability(item),
  ])

  exportToCSV(filename, headers, rows)
}
