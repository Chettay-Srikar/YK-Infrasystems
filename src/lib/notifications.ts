import { supabase } from './supabase'
import { derivePaymentSummary, formatINR } from './currency'
import { daysSinceDate, formatIndianDate, getTodayIST, toISTDateString } from './date'
import type {
  AmcContractView,
  Customer,
  Payment,
  Profile,
  Quotation,
  RepairInvoice,
  VisitView,
} from '../types/database'

export type NotificationTone = 'warning' | 'info' | 'financial' | 'success'
export type NotificationCategory = 'amc' | 'visits' | 'financial' | 'quotations' | 'general'

export interface NotificationMeta {
  tone: NotificationTone
  category: NotificationCategory
  label: string
}

export function getNotificationMeta(type: string): NotificationMeta {
  const t = type.toLowerCase()
  if (t.startsWith('non_amc_')) {
    return { tone: 'warning', category: 'visits', label: 'Urgent Non-AMC' }
  }
  if (t.startsWith('amc_expir')) {
    return { tone: 'warning', category: 'amc', label: 'AMC Expiry' }
  }
  if (t.startsWith('amc_')) {
    return { tone: 'info', category: 'amc', label: 'AMC Contract' }
  }
  if (t.includes('overdue') || t.includes('unassigned')) {
    return { tone: 'warning', category: 'visits', label: 'Visit Alert' }
  }
  if (t.includes('completed')) {
    return { tone: 'success', category: 'visits', label: 'Visit Update' }
  }
  if (t.startsWith('visit_') || t.startsWith('worker_visit_')) {
    return { tone: 'info', category: 'visits', label: 'Service Visit' }
  }
  if (t.startsWith('invoice_') || t.startsWith('payment_')) {
    return { tone: 'financial', category: 'financial', label: 'Invoice / Payment' }
  }
  if (t.startsWith('quotation_')) {
    return { tone: 'info', category: 'quotations', label: 'Quotation' }
  }
  return { tone: 'info', category: 'general', label: 'Notification' }
}

function addDaysIST(yyyyMmDd: string, days: number): string {
  const ms = Date.parse(`${yyyyMmDd}T00:00:00Z`) + days * 24 * 60 * 60 * 1000
  const d = new Date(ms)
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(
    d.getUTCDate()
  ).padStart(2, '0')}`
}

interface CandidateNotification {
  user_id: string
  type: string
  title: string
  body: string
  link: string
}

export interface NotificationSyncResult {
  createdCount: number
  skippedCount: number
  error: string | null
}

/**
 * Idempotent reminder sync engine for Admins (extensible to a scheduled Edge Function / pg_cron).
 * Uses (user_id, type, link) deduplication against existing notifications rows so repeated runs
 * never create duplicate notifications.
 */
export async function syncSystemNotifications(): Promise<NotificationSyncResult> {
  const todayIST = getTodayIST()
  const tomorrowIST = addDaysIST(todayIST, 1)

  const [
    profilesRes,
    customersRes,
    contractsRes,
    visitsRes,
    invoicesRes,
    paymentsRes,
    quotationsRes,
    existingNotifsRes,
  ] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, full_name, role, is_active')
      .eq('is_active', true),
    supabase.from('customers').select('id, name'),
    supabase
      .from('v_contracts')
      .select('id, contract_no, customer_id, start_date, end_date, status, effective_status'),
    supabase
      .from('v_visits')
      .select('id, contract_id, visit_no, scheduled_date, worker_id, status, effective_status'),
    supabase
      .from('repair_invoices')
      .select('id, invoice_no, status, customer_id, total, approved_at, created_at')
      .eq('status', 'approved'),
    supabase.from('payments').select('invoice_id, amount').not('invoice_id', 'is', null),
    supabase
      .from('quotations')
      .select('id, quotation_no, version, status, customer_id, quote_date')
      .in('status', ['draft', 'sent']),
    supabase.from('notifications').select('user_id, type, link'),
  ])

  const firstError =
    profilesRes.error ||
    customersRes.error ||
    contractsRes.error ||
    visitsRes.error ||
    invoicesRes.error ||
    paymentsRes.error ||
    quotationsRes.error ||
    existingNotifsRes.error

  if (firstError) {
    return { createdCount: 0, skippedCount: 0, error: firstError.message }
  }

  const activeProfiles = (profilesRes.data ?? []) as Profile[]
  const activeAdmins = activeProfiles.filter((p) => p.role === 'admin')
  const activeWorkerIds = new Set(
    activeProfiles.filter((p) => p.role === 'worker').map((p) => p.id)
  )

  const customerMap = new Map<string, string>()
  for (const c of (customersRes.data ?? []) as Pick<Customer, 'id' | 'name'>[]) {
    customerMap.set(c.id, c.name)
  }

  const contracts = (contractsRes.data ?? []) as AmcContractView[]
  const contractMap = new Map<string, AmcContractView>()
  for (const c of contracts) contractMap.set(c.id, c)

  const visits = (visitsRes.data ?? []) as VisitView[]
  const approvedInvoices = (invoicesRes.data ?? []) as RepairInvoice[]
  const quotations = (quotationsRes.data ?? []) as Quotation[]

  const paymentsByInvoice = new Map<string, { amount: number }[]>()
  for (const p of (paymentsRes.data ?? []) as Pick<Payment, 'invoice_id' | 'amount'>[]) {
    if (!p.invoice_id) continue
    const list = paymentsByInvoice.get(p.invoice_id) ?? []
    list.push({ amount: p.amount })
    paymentsByInvoice.set(p.invoice_id, list)
  }

  const existingKeys = new Set<string>()
  for (const n of (existingNotifsRes.data ?? []) as {
    user_id: string
    type: string
    link: string | null
  }[]) {
    existingKeys.add(`${n.user_id}::${n.type}::${n.link ?? ''}`)
  }

  const candidates: CandidateNotification[] = []

  const pushForAdmins = (type: string, title: string, body: string, link: string) => {
    for (const admin of activeAdmins) {
      candidates.push({ user_id: admin.id, type, title, body, link })
    }
  }

  // 1. AMC Contracts reminders (Admin only)
  for (const c of contracts) {
    if (c.status === 'cancelled' || c.status === 'renewed') continue
    const custName = customerMap.get(c.customer_id) || 'Customer'
    const link = `/admin/contracts/${c.id}`
    const daysToEnd = daysSinceDate(todayIST, c.end_date)
    const daysToStart = daysSinceDate(todayIST, c.start_date)

    if (c.effective_status === 'expired' || daysToEnd < 0) {
      pushForAdmins(
        'amc_expired',
        `AMC Expired: ${c.contract_no}`,
        `${custName}'s AMC contract expired on ${formatIndianDate(c.end_date)}.`,
        link
      )
    } else if (daysToEnd === 1) {
      pushForAdmins(
        'amc_expiring_tomorrow',
        `AMC Expiring Tomorrow: ${c.contract_no}`,
        `${custName}'s AMC contract expires tomorrow (${formatIndianDate(c.end_date)}).`,
        link
      )
    } else if (daysToEnd >= 0 && daysToEnd <= 7) {
      pushForAdmins(
        'amc_expiring_7d',
        `AMC Expiring Within 7 Days: ${c.contract_no}`,
        `${custName}'s AMC contract ends on ${formatIndianDate(c.end_date)} (${daysToEnd}d left).`,
        link
      )
    } else if (daysToEnd > 7 && daysToEnd <= 30) {
      pushForAdmins(
        'amc_expiring_30d',
        `AMC Expiring Within 30 Days: ${c.contract_no}`,
        `${custName}'s AMC contract ends on ${formatIndianDate(c.end_date)} (${daysToEnd}d left).`,
        link
      )
    }

    if (daysToStart > 0 && daysToStart <= 7) {
      pushForAdmins(
        'amc_starting_soon',
        `Upcoming AMC Start: ${c.contract_no}`,
        `${custName}'s AMC contract starts on ${formatIndianDate(c.start_date)}.`,
        link
      )
    }
  }

  // 2. Service Visits reminders (Admin + scoped Worker reminders)
  for (const v of visits) {
    if (v.effective_status === 'completed') continue
    const contract = contractMap.get(v.contract_id)
    const custName = contract ? customerMap.get(contract.customer_id) || 'Customer' : 'Customer'
    const contractNo = contract?.contract_no || 'AMC'
    const adminLink = `/admin/visits/${v.id}`
    const workerLink = `/worker/visits/${v.id}`

    if (v.effective_status === 'overdue') {
      pushForAdmins(
        'visit_overdue',
        `Overdue Visit: ${contractNo} · Visit #${v.visit_no}`,
        `${custName} visit scheduled for ${formatIndianDate(v.scheduled_date)} is overdue.`,
        adminLink
      )
    } else if (v.scheduled_date === todayIST) {
      pushForAdmins(
        `visit_today_${todayIST}`,
        `Visit Scheduled Today: ${contractNo} · Visit #${v.visit_no}`,
        `Scheduled today (${formatIndianDate(v.scheduled_date)}) for ${custName}.`,
        adminLink
      )
      if (v.worker_id && activeWorkerIds.has(v.worker_id)) {
        candidates.push({
          user_id: v.worker_id,
          type: `worker_visit_today_${todayIST}`,
          title: `Today's Visit: ${custName}`,
          body: `${contractNo} · Visit #${v.visit_no} is scheduled for today (${formatIndianDate(v.scheduled_date)}).`,
          link: workerLink,
        })
      }
    } else if (v.scheduled_date === tomorrowIST) {
      pushForAdmins(
        `visit_tomorrow_${tomorrowIST}`,
        `Visit Scheduled Tomorrow: ${contractNo} · Visit #${v.visit_no}`,
        `Upcoming visit tomorrow (${formatIndianDate(v.scheduled_date)}) for ${custName}.`,
        adminLink
      )
      if (v.worker_id && activeWorkerIds.has(v.worker_id)) {
        candidates.push({
          user_id: v.worker_id,
          type: `worker_visit_upcoming_${tomorrowIST}`,
          title: `Upcoming Visit Tomorrow: ${custName}`,
          body: `${contractNo} · Visit #${v.visit_no} is scheduled for tomorrow (${formatIndianDate(v.scheduled_date)}).`,
          link: workerLink,
        })
      }
    }

    if (!v.worker_id) {
      pushForAdmins(
        'visit_unassigned',
        `Unassigned Visit: ${contractNo} · Visit #${v.visit_no}`,
        `${custName} visit on ${formatIndianDate(v.scheduled_date)} has no assigned worker.`,
        adminLink
      )
    }
  }

  // 3. Approved Repair Invoices & Receivables Aging (Admin only — exact shared payment logic)
  for (const inv of approvedInvoices) {
    const { amountPaid, balanceDue, paymentStatus } = derivePaymentSummary(
      inv.total,
      paymentsByInvoice.get(inv.id) ?? []
    )
    if (balanceDue <= 0) continue

    const custName = customerMap.get(inv.customer_id) || 'Customer'
    const invLabel = inv.invoice_no || 'Repair Invoice'
    const invDate = toISTDateString(inv.approved_at || inv.created_at)
    const ageDays = daysSinceDate(invDate, todayIST)
    const link = `/admin/repair-invoices/${inv.id}`

    if (ageDays >= 90) {
      pushForAdmins(
        'invoice_aging_90d',
        `90+ Days Overdue Invoice: ${invLabel}`,
        `${custName} has ₹${formatINR(balanceDue)} unpaid after ${ageDays} days.`,
        link
      )
    } else if (ageDays >= 60) {
      pushForAdmins(
        'invoice_aging_60d',
        `60+ Days Outstanding Invoice: ${invLabel}`,
        `${custName} has ₹${formatINR(balanceDue)} unpaid after ${ageDays} days.`,
        link
      )
    } else if (ageDays >= 30) {
      pushForAdmins(
        'invoice_aging_30d',
        `30+ Days Outstanding Invoice: ${invLabel}`,
        `${custName} has ₹${formatINR(balanceDue)} unpaid after ${ageDays} days.`,
        link
      )
    }

    if (paymentStatus === 'unpaid') {
      pushForAdmins(
        'invoice_unpaid',
        `Unpaid Approved Invoice: ${invLabel}`,
        `${custName} invoice total ₹${formatINR(inv.total)} has no payments recorded.`,
        link
      )
    } else if (paymentStatus === 'partially_paid') {
      pushForAdmins(
        'invoice_partially_paid',
        `Partially Paid Invoice: ${invLabel}`,
        `${custName} paid ₹${formatINR(amountPaid)}; balance due ₹${formatINR(balanceDue)}.`,
        link
      )
    }
  }

  // 4. Quotations reminders (Admin only — no invented expiry date)
  for (const q of quotations) {
    const custName = customerMap.get(q.customer_id) || 'Customer'
    const link = `/admin/quotations/${q.id}`
    const ageDays = daysSinceDate(q.quote_date, todayIST)

    if (q.status === 'sent') {
      pushForAdmins(
        'quotation_sent_pending',
        `Quotation Awaiting Approval: ${q.quotation_no}`,
        `Sent to ${custName} on ${formatIndianDate(q.quote_date)} (v${q.version}).`,
        link
      )
    } else if (q.status === 'draft' && ageDays >= 3) {
      pushForAdmins(
        'quotation_draft',
        `Draft Quotation Pending: ${q.quotation_no}`,
        `Draft for ${custName} dated ${formatIndianDate(q.quote_date)} has not been sent yet.`,
        link
      )
    }
  }

  const toInsert: CandidateNotification[] = []
  let skippedCount = 0

  for (const item of candidates) {
    const key = `${item.user_id}::${item.type}::${item.link}`
    if (existingKeys.has(key)) {
      skippedCount += 1
    } else {
      existingKeys.add(key)
      toInsert.push(item)
    }
  }

  if (toInsert.length > 0) {
    const { error: insertError } = await supabase.from('notifications').insert(toInsert)
    if (insertError) {
      return { createdCount: 0, skippedCount, error: insertError.message }
    }
  }

  return {
    createdCount: toInsert.length,
    skippedCount,
    error: null,
  }
}

/**
 * Helper for admin visit assignment/reassignment workflow to notify the worker cleanly.
 * Worker-scoped only — contains zero financial or admin-only information.
 */
export async function createWorkerVisitNotification(params: {
  workerId: string
  type: 'visit_assigned' | 'visit_reassigned' | 'visit_updated'
  title: string
  body: string
  visitId: string
}): Promise<void> {
  await supabase.from('notifications').insert({
    user_id: params.workerId,
    type: params.type,
    title: params.title,
    body: params.body,
    link: `/worker/visits/${params.visitId}`,
  })
}
