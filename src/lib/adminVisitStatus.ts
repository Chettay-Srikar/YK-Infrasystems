import { supabase } from './supabase'
import type { VisitView } from '../types/database'

export const NOT_COMPLETED_PREFIX = 'Not Completed: '

export const NOT_COMPLETED_REASON_OPTIONS = [
  'Generator not available',
  'Customer unavailable',
  'Site inaccessible',
  'Service postponed',
  'Other',
] as const

export type NotCompletedReasonOption = (typeof NOT_COMPLETED_REASON_OPTIONS)[number]

/**
 * Returns true when an Admin has explicitly marked a scheduled visit as "Not Completed"
 * (stored safely on the existing `visits.status = 'pending'` + `pending_reason` columns).
 */
export function isNotCompletedVisit(
  visit: Pick<VisitView, 'status' | 'pending_reason'> | null | undefined
): boolean {
  if (!visit) return false
  return (
    visit.status === 'pending' &&
    typeof visit.pending_reason === 'string' &&
    visit.pending_reason.startsWith(NOT_COMPLETED_PREFIX)
  )
}

/**
 * Extracts the human-readable reason text without the internal "Not Completed: " prefix.
 */
export function extractNotCompletedReason(pendingReason: string | null | undefined): string {
  if (!pendingReason) return ''
  if (pendingReason.startsWith(NOT_COMPLETED_PREFIX)) {
    return pendingReason.slice(NOT_COMPLETED_PREFIX.length).trim()
  }
  return pendingReason.trim()
}

export interface AdminVisitActionResult {
  ok: boolean
  message: string
}

/**
 * Admin-only manual completion of a scheduled AMC visit.
 * - Sets `visits.status = 'completed'`, `completed_at = now`, `pending_reason = null`.
 * - Optionally saves Admin completion remarks into `visit_reports.remarks` without
 *   duplicating visits or requiring any schema migration.
 */
export async function adminMarkVisitCompleted(params: {
  visit: Pick<VisitView, 'id' | 'visit_no' | 'worker_id' | 'status'>
  adminUserId: string | null | undefined
  isAdmin: boolean
  remarks?: string
}): Promise<AdminVisitActionResult> {
  const { visit, adminUserId, isAdmin, remarks } = params

  if (!isAdmin) {
    return {
      ok: false,
      message: 'Only administrators can manually mark visits as completed.',
    }
  }

  if (visit.status === 'completed') {
    return {
      ok: false,
      message: `Visit #${visit.visit_no} is already marked as completed.`,
    }
  }

  const nowIso = new Date().toISOString()

  const { error: visitError } = await supabase
    .from('visits')
    .update({
      status: 'completed',
      completed_at: nowIso,
      pending_reason: null,
    })
    .eq('id', visit.id)

  if (visitError) {
    return {
      ok: false,
      message:
        visitError.code === '42501'
          ? 'You do not have permission to update this visit status.'
          : visitError.message || 'Failed to mark visit as completed.',
    }
  }

  const trimmedRemarks = (remarks ?? '').trim()
  if (trimmedRemarks) {
    const { data: existingReport, error: lookupErr } = await supabase
      .from('visit_reports')
      .select('id, remarks')
      .eq('visit_id', visit.id)
      .maybeSingle()

    if (!lookupErr && existingReport) {
      await supabase
        .from('visit_reports')
        .update({ remarks: trimmedRemarks })
        .eq('id', (existingReport as { id: string }).id)
    } else if (!lookupErr) {
      const reporterId = visit.worker_id || adminUserId
      if (reporterId) {
        await supabase.from('visit_reports').insert({
          visit_id: visit.id,
          worker_id: reporterId,
          remarks: trimmedRemarks,
          activities: ['Marked completed manually by Admin (offline/paper report)'],
        })
      }
    }
  }

  return {
    ok: true,
    message: `Visit #${visit.visit_no} marked as Completed.`,
  }
}

/**
 * Admin-only action to mark a scheduled AMC visit as "Not Completed" with a required reason.
 * - Preserves `visits.status = 'pending'` (satisfies DB enum & CHECK constraint; never auto-completes).
 * - Stores `pending_reason = 'Not Completed: <reason>'` and keeps `completed_at = null`.
 */
export async function adminMarkVisitNotCompleted(params: {
  visit: Pick<VisitView, 'id' | 'visit_no' | 'status'>
  isAdmin: boolean
  reason: string
}): Promise<AdminVisitActionResult> {
  const { visit, isAdmin, reason } = params

  if (!isAdmin) {
    return {
      ok: false,
      message: 'Only administrators can manually update visit status.',
    }
  }

  const trimmedReason = reason.trim()
  if (!trimmedReason) {
    return {
      ok: false,
      message: 'Please provide a reason for marking this visit as Not Completed.',
    }
  }

  const storedReason = trimmedReason.startsWith(NOT_COMPLETED_PREFIX)
    ? trimmedReason
    : `${NOT_COMPLETED_PREFIX}${trimmedReason}`

  const { error: visitError } = await supabase
    .from('visits')
    .update({
      status: 'pending',
      pending_reason: storedReason,
      completed_at: null,
    })
    .eq('id', visit.id)

  if (visitError) {
    return {
      ok: false,
      message:
        visitError.code === '42501'
          ? 'You do not have permission to update this visit status.'
          : visitError.message || 'Failed to mark visit as Not Completed.',
    }
  }

  return {
    ok: true,
    message: `Visit #${visit.visit_no} marked as Not Completed.`,
  }
}
