import { supabase } from './supabase'
import { formatIndianDate } from './date'
import {
  DG_PM_FORMAT_VERSION,
  DG_PM_PERFORMANCE_ITEMS,
  type DgPmCheckSheetData,
} from './dgPmCheckSheet'
import type {
  Customer,
  Generator,
  NonAmcVisit,
  NonAmcVisitPriority,
  NonAmcVisitStatus,
  NonAmcVisitType,
  Profile,
} from '../types/database'

export const NON_AMC_UPDATED_EVENT = 'yk:non-amc-updated'
const NON_AMC_UPDATED_STORAGE_KEY = 'yk:non-amc-updated-ts'

export function emitNonAmcVisitsUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(NON_AMC_UPDATED_EVENT))
    try {
      window.localStorage.setItem(NON_AMC_UPDATED_STORAGE_KEY, String(Date.now()))
    } catch {
      // Ignore storage quota/privacy mode errors
    }
  }
}

/**
 * Subscribes to same-tab custom events, cross-tab localStorage updates,
 * window focus, and visibility changes so Admin Dashboard, Non-AMC Visits,
 * and Worker Portal stay synchronized without a full page reload.
 */
export function subscribeNonAmcVisitsUpdated(onUpdate: () => void): () => void {
  if (typeof window === 'undefined') return () => {}

  const handleCustom = () => onUpdate()
  const handleStorage = (e: StorageEvent) => {
    if (e.key === NON_AMC_UPDATED_STORAGE_KEY) {
      onUpdate()
    }
  }
  const handleVisibility = () => {
    if (document.visibilityState === 'visible') {
      onUpdate()
    }
  }

  window.addEventListener(NON_AMC_UPDATED_EVENT, handleCustom)
  window.addEventListener('storage', handleStorage)
  document.addEventListener('visibilitychange', handleVisibility)

  return () => {
    window.removeEventListener(NON_AMC_UPDATED_EVENT, handleCustom)
    window.removeEventListener('storage', handleStorage)
    document.removeEventListener('visibilitychange', handleVisibility)
  }
}

export type SimplifiedNonAmcStatus = 'completed' | 'not_completed' | 'cancelled'

export function getSimplifiedNonAmcStatus(status: NonAmcVisitStatus): SimplifiedNonAmcStatus {
  if (status === 'completed') return 'completed'
  if (status === 'cancelled') return 'cancelled'
  return 'not_completed'
}

/**
 * Displays the worker's actual name from `profiles.full_name` (never falls back to email).
 */
export function formatWorkerDisplayName(
  worker: Pick<Profile, 'full_name' | 'phone'> | null | undefined,
  emptyFallback = 'Unassigned'
): string {
  if (!worker) return emptyFallback
  const name = (worker.full_name ?? '').trim()
  if (name) return name
  const phone = (worker.phone ?? '').trim()
  if (phone) return phone
  return emptyFallback === 'Unassigned' ? 'Unnamed Worker' : emptyFallback
}

export async function notifyPreviousWorkerNonAmcReassigned(params: {
  previousWorkerId: string
  visitId: string
  visitCode: string
  customerName: string
}): Promise<void> {
  await supabase.from('notifications').insert({
    user_id: params.previousWorkerId,
    type: 'non_amc_visit_reassigned',
    title: `Non-AMC Visit Reassigned: ${params.visitCode}`,
    body: `${params.customerName} (${params.visitCode}) has been reassigned to another technician.`,
    link: '/worker',
  })
}

export const NON_AMC_VISIT_TYPES: { value: NonAmcVisitType; label: string }[] = [
  { value: 'emergency_breakdown', label: 'Emergency Breakdown' },
  { value: 'generator_inspection', label: 'Generator Inspection' },
  { value: 'repair_visit', label: 'Repair Visit' },
  { value: 'other', label: 'Other' },
]

export const NON_AMC_STATUS_LIST: NonAmcVisitStatus[] = [
  'scheduled',
  'assigned',
  'in_progress',
  'report_submitted',
  'under_admin_review',
  'completed',
  'cancelled',
]

export const NON_AMC_PRIORITY_RANK: Record<NonAmcVisitPriority, number> = {
  urgent: 0,
  high: 1,
  normal: 2,
}

export function formatNonAmcVisitType(type: NonAmcVisitType | string | null | undefined): string {
  const match = NON_AMC_VISIT_TYPES.find((t) => t.value === type)
  if (match) return match.label
  if (!type) return '—'
  return type
    .split('_')
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(' ')
}

export function formatNonAmcPriorityLabel(priority: NonAmcVisitPriority | string | null | undefined): string {
  if (priority === 'urgent') return 'URGENT — NON-AMC PRIORITY'
  if (priority === 'high') return 'HIGH PRIORITY'
  return 'NORMAL'
}

export const ACTIVE_NON_AMC_STATUSES: readonly NonAmcVisitStatus[] = [
  'scheduled',
  'assigned',
  'in_progress',
  'report_submitted',
  'under_admin_review',
]

export function isAmcBreakdownVisit(
  visit: Pick<NonAmcVisit, 'contract_id'> | null | undefined
): boolean {
  return Boolean(visit?.contract_id)
}

export function isActiveNonAmcVisit(visit: Pick<NonAmcVisit, 'status'>): boolean {
  const normalized = String(visit.status ?? '')
    .trim()
    .toLowerCase()
  if (!normalized) return false
  return normalized !== 'completed' && normalized !== 'cancelled'
}

export function sortNonAmcVisitsByUrgency<
  T extends Pick<NonAmcVisit, 'priority' | 'scheduled_date' | 'scheduled_time' | 'created_at'>
>(list: T[]): T[] {
  return [...list].sort((a, b) => {
    const pDiff =
      (NON_AMC_PRIORITY_RANK[a.priority] ?? 9) - (NON_AMC_PRIORITY_RANK[b.priority] ?? 9)
    if (pDiff !== 0) return pDiff
    const dDiff = (a.scheduled_date ?? '').localeCompare(b.scheduled_date ?? '')
    if (dDiff !== 0) return dDiff
    const tDiff = (a.scheduled_time ?? '23:59').localeCompare(b.scheduled_time ?? '23:59')
    if (tDiff !== 0) return tDiff
    return (a.created_at ?? '').localeCompare(b.created_at ?? '')
  })
}

export function formatTimePending(
  createdAtIso: string,
  scheduledDate: string,
  status?: NonAmcVisitStatus
): string {
  if (status === 'report_submitted' || status === 'under_admin_review') {
    return 'FSR Submitted · Awaiting Admin Approval'
  }
  if (status === 'completed') {
    return 'Completed'
  }
  if (status === 'cancelled') {
    return 'Cancelled'
  }
  const prefix = status === 'in_progress' ? 'in progress' : 'pending'
  const now = Date.now()
  const createdMs = Date.parse(createdAtIso)
  if (!Number.isNaN(createdMs)) {
    const diffMins = Math.max(0, Math.floor((now - createdMs) / 60000))
    if (diffMins < 60) return `${diffMins}m ${prefix}`
    const diffHours = Math.floor(diffMins / 60)
    if (diffHours < 24) return `${diffHours}h ${prefix}`
    const diffDays = Math.floor(diffHours / 24)
    return `${diffDays}d ${prefix}`
  }
  return `Scheduled ${formatIndianDate(scheduledDate)}`
}

export function isMissingNonAmcTableError(
  error: { code?: string; message?: string } | null | undefined
): boolean {
  if (!error) return false
  const msg = (error.message ?? '').toLowerCase()
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    msg.includes('non_amc_visits') && (msg.includes('does not exist') || msg.includes('schema cache'))
  )
}

/**
 * Deduplicated notification to an assigned worker for an urgent Non-AMC Visit.
 * Checks existing notifications for the same (user_id, type, link) to avoid duplicates on edits.
 */
export async function createWorkerNonAmcVisitNotification(params: {
  workerId: string
  visitId: string
  visitCode: string
  customerName: string
  complaint?: string | null
  scheduledDate: string
  scheduledTime?: string | null
  kind: 'assigned' | 'reassigned'
  isAmcBreakdown?: boolean
}): Promise<void> {
  const type =
    params.kind === 'reassigned' ? 'non_amc_visit_reassigned' : 'non_amc_visit_assigned'
  const link = `/worker/non-amc-visits/${params.visitId}`

  const { data: existing } = await supabase
    .from('notifications')
    .select('id')
    .eq('user_id', params.workerId)
    .eq('type', type)
    .eq('link', link)
    .limit(1)

  if (existing && existing.length > 0) return

  const timeSuffix = params.scheduledTime ? ` at ${params.scheduledTime}` : ''
  const rawComplaint = (params.complaint ?? '').trim()
  const complaintPreview = rawComplaint
    ? rawComplaint.length > 100
      ? `${rawComplaint.slice(0, 97)}...`
      : rawComplaint
    : 'Emergency breakdown attendance required'

  const isBreakdown =
    params.isAmcBreakdown || params.visitCode.toUpperCase().startsWith('BD-AMC-')

  await supabase.from('notifications').insert({
    user_id: params.workerId,
    type,
    title: isBreakdown
      ? `URGENT AMC Breakdown Assigned: ${params.customerName}`
      : `URGENT Non-AMC Visit Assigned: ${params.customerName}`,
    body: `${params.visitCode} · ${complaintPreview} · Scheduled: ${formatIndianDate(params.scheduledDate)}${timeSuffix}.`,
    link,
  })
}

/**
 * Invokes the scoped SECURITY DEFINER RPC so a worker submitting a Non-AMC FSR
 * safely notifies all active Admins without opening raw `notifications` INSERT to workers.
 */
export async function notifyAdminsNonAmcFsrSubmitted(nonAmcVisitId: string): Promise<void> {
  await supabase.rpc('notify_admins_non_amc_fsr', {
    p_non_amc_visit_id: nonAmcVisitId,
  })
}

function getNowISTDateTimeLabel(): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(new Date())
  } catch {
    return new Date().toISOString().slice(0, 16).replace('T', ' ')
  }
}

function getTodayISTDisplay(): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(new Date())
  } catch {
    return new Date().toISOString().slice(0, 10)
  }
}

/**
 * Builds the exact same DG Preventive Maintenance Check Sheet / FSR payload
 * populated with Non-AMC Visit customer, generator, complaint, and FSR number.
 */
export function buildInitialNonAmcDgPmCheckSheet(params: {
  visit: NonAmcVisit
  customer: Customer | null
  generator: Generator | null
  workerProfile: Profile | null
  fsrNo?: string | null
}): DgPmCheckSheetData {
  const { visit, customer, generator, workerProfile, fsrNo } = params

  const addressParts = [
    visit.site_address,
    customer?.site_location,
    customer?.address,
    customer?.state,
    customer?.pincode,
  ]
    .map((s) => (s ?? '').trim())
    .filter(Boolean)
  const uniqueAddress = Array.from(new Set(addressParts)).join(', ')

  const kvaLabel =
    generator?.kva !== null && generator?.kva !== undefined ? `${generator.kva} KVA` : ''
  const gensetSrKva = [generator?.serial_number, kvaLabel].filter(Boolean).join(' / ')

  const emptyReadings: Record<number, { noLoad: string; onLoad: string }> = {}
  for (const p of DG_PM_PERFORMANCE_ITEMS) {
    if (p.kind === 'dual_reading') {
      emptyReadings[p.no] = { noLoad: '', onLoad: '' }
    }
  }

  return {
    format: DG_PM_FORMAT_VERSION,
    sheetStatus: 'draft',
    visitId: visit.id,
    reportDate: getTodayISTDisplay(),
    header: {
      customerName: customer?.name ?? '',
      siteAddress: uniqueAddress,
      siteId: customer?.customer_code ?? '',
      phone: customer?.phone ?? '',
      engineSrNo: generator?.serial_number ?? '',
      engineModel: generator?.model ?? '',
      altMakeSerialNo: '',
      panelAmfManual: '',
      lastPmHoursDate: 'Non-AMC Service Visit',
      reportNumber: fsrNo || visit.visit_code,
      dateTimeAttended: getNowISTDateTimeLabel(),
      complaintRequestNo: `${visit.visit_code} — ${formatNonAmcVisitType(visit.visit_type)}`,
      oemName: generator?.manufacturer ?? '',
      alternatorFrameSize: '',
      gensetSrNoKvaPh: gensetSrKva,
      gensetRunningHours: '',
      piuRunningHours: '',
      amfPanelPiuMake: '',
      checkEarthing: '',
    },
    items: {},
    performance: {
      readings: emptyReadings,
      solenoidHoldTime: '',
      solenoidStatus: '',
      batteryBackupTime: '',
    },
    recommendedParts: [],
    recommendationNotes: visit.complaint_description
      ? `Reported Complaint: ${visit.complaint_description}`
      : '',
    technicianName: workerProfile?.full_name ?? '',
    technicianMobile: workerProfile?.phone ?? '',
    technicianSignatureDataUrl: '',
    customerRemarks: '',
    customerRepName: customer?.contact_person ?? '',
    customerRepDesignation: '',
    customerRepMobile: customer?.phone ?? '',
    customerSignatureDataUrl: '',
    updatedAt: new Date().toISOString(),
  }
}
