import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { supabase } from '../../lib/supabase'
import { formatIndianDate, formatTimestampIST } from '../../lib/date'
import {
  buildInitialNonAmcDgPmCheckSheet,
  emitNonAmcVisitsUpdated,
  formatNonAmcPriorityLabel,
  formatNonAmcVisitType,
  notifyAdminsNonAmcFsrSubmitted,
} from '../../lib/nonAmcVisits'
import {
  clearLocalDgPmDraft,
  countCompletedChecklistItems,
  loadLocalDgPmDraft,
  parseDgPmCheckSheet,
  saveLocalDgPmDraft,
  type DgPmCheckSheetData,
} from '../../lib/dgPmCheckSheet'
import {
  buildBreakdownFsrSummaryRemarks,
  buildInitialAmcBreakdownFsr,
  clearLocalBreakdownFsrDraft,
  hasBreakdownFsrContent,
  loadLocalBreakdownFsrDraft,
  parseAmcBreakdownFsr,
  saveLocalBreakdownFsrDraft,
  type AmcBreakdownFsrData,
} from '../../lib/amcBreakdownFsr'
import { StatusBadge } from '../../components/StatusBadge'
import { DgPmCheckSheetForm } from '../../components/DgPmCheckSheetForm'
import { AmcBreakdownFsrForm } from '../../components/AmcBreakdownFsrForm'
import type {
  AmcContractView,
  CompanySettings,
  Customer,
  Generator,
  NonAmcVisit,
  NonAmcVisitReport,
} from '../../types/database'

export function WorkerNonAmcVisitDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { user, profile } = useAuth()

  const [visit, setVisit] = useState<NonAmcVisit | null>(null)
  const [contract, setContract] = useState<Pick<AmcContractView, 'id' | 'contract_no'> | null>(null)
  const [company, setCompany] = useState<CompanySettings | null>(null)
  const [customer, setCustomer] = useState<Customer | null>(null)
  const [generator, setGenerator] = useState<Generator | null>(null)
  const [report, setReport] = useState<NonAmcVisitReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [starting, setStarting] = useState(false)
  const [confirmStartOpen, setConfirmStartOpen] = useState(false)
  const [actionSuccess, setActionSuccess] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const [checkSheet, setCheckSheet] = useState<DgPmCheckSheetData | null>(null)
  const [breakdownFsr, setBreakdownFsr] = useState<AmcBreakdownFsrData | null>(null)
  const [savingDraft, setSavingDraft] = useState(false)
  const [draftMessage, setDraftMessage] = useState<string | null>(null)
  const [reportFormError, setReportFormError] = useState<string | null>(null)
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const draftStorageId = id ? `non_amc_${id}` : ''

  const fetchDetails = useCallback(async () => {
    if (!id || !user?.id) {
      setError('Invalid Non-AMC visit ID.')
      setLoading(false)
      return
    }

    setLoading(true)
    setError(null)

    const { data: visitData, error: visitErr } = await supabase
      .from('non_amc_visits')
      .select('*')
      .eq('id', id)
      .eq('assigned_worker_id', user.id)
      .maybeSingle()

    if (visitErr) {
      setError(visitErr.message)
      setVisit(null)
      setLoading(false)
      return
    }

    if (!visitData) {
      setError('Non-AMC visit not found or not assigned to your account.')
      setVisit(null)
      setLoading(false)
      return
    }

    const v = visitData as NonAmcVisit
    setVisit(v)

    const [custRes, genRes, reportRes, contractRes, companyRes] = await Promise.all([
      supabase
        .from('customers')
        .select(
          'id, customer_code, name, contact_person, phone, email, address, state, pincode, gst_no, site_location'
        )
        .eq('id', v.customer_id)
        .maybeSingle(),
      v.generator_id
        ? supabase
            .from('generators')
            .select('id, customer_id, manufacturer, model, kva, serial_number, installation_date')
            .eq('id', v.generator_id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      supabase
        .from('non_amc_visit_reports')
        .select('*')
        .eq('non_amc_visit_id', v.id)
        .maybeSingle(),
      v.contract_id
        ? supabase.from('v_contracts').select('id, contract_no').eq('id', v.contract_id).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      supabase.from('company_settings').select('*').eq('id', 1).maybeSingle(),
    ])

    const loadedCustomer = (custRes.data as Customer | null) ?? null
    const loadedGenerator = (genRes.data as Generator | null) ?? null
    const loadedReport = (reportRes.data as NonAmcVisitReport | null) ?? null
    const loadedContract =
      (contractRes.data as Pick<AmcContractView, 'id' | 'contract_no'> | null) ?? null

    setCustomer(loadedCustomer)
    setGenerator(loadedGenerator)
    setReport(loadedReport)
    setContract(loadedContract)
    setCompany((companyRes.data as CompanySettings | null) ?? null)

    if (v.contract_id) {
      setCheckSheet(null)
      const dbBreakdown = loadedReport ? parseAmcBreakdownFsr(loadedReport.activities) : null
      if (dbBreakdown) {
        setBreakdownFsr({
          ...dbBreakdown,
          reportNumber: loadedReport?.fsr_no || dbBreakdown.reportNumber,
        })
      } else {
        const localDraft = loadLocalBreakdownFsrDraft(v.id)
        if (localDraft) {
          setBreakdownFsr(localDraft)
        } else {
          setBreakdownFsr(
            buildInitialAmcBreakdownFsr({
              visit: v,
              contract: loadedContract,
              customer: loadedCustomer,
              generator: loadedGenerator,
              workerProfile: profile,
              fsrNo: loadedReport?.fsr_no,
            })
          )
        }
      }
    } else {
      setBreakdownFsr(null)
      const dbSheet = loadedReport ? parseDgPmCheckSheet(loadedReport.activities) : null
      if (dbSheet) {
        setCheckSheet({
          ...dbSheet,
          header: {
            ...dbSheet.header,
            reportNumber: loadedReport?.fsr_no || dbSheet.header.reportNumber,
          },
        })
      } else {
        const localDraft = loadLocalDgPmDraft(`non_amc_${v.id}`)
        if (localDraft) {
          setCheckSheet(localDraft)
        } else {
          setCheckSheet(
            buildInitialNonAmcDgPmCheckSheet({
              visit: v,
              customer: loadedCustomer,
              generator: loadedGenerator,
              workerProfile: profile,
              fsrNo: loadedReport?.fsr_no,
            })
          )
        }
      }
    }

    setLoading(false)
  }, [id, user?.id, profile])

  useEffect(() => {
    void fetchDetails()
  }, [fetchDetails])

  function buildSummaryRemarks(sheet: DgPmCheckSheetData): string {
    const parts: string[] = []
    if (sheet.customerRemarks.trim()) {
      parts.push(`Customer Remarks: ${sheet.customerRemarks.trim()}`)
    }
    if (sheet.recommendationNotes.trim()) {
      parts.push(`Technician Notes: ${sheet.recommendationNotes.trim()}`)
    }
    if (sheet.recommendedParts.length > 0) {
      const names = sheet.recommendedParts
        .map((p) => p.partName.trim())
        .filter(Boolean)
        .join(', ')
      if (names) parts.push(`Suggested Parts: ${names}`)
    }
    return parts.length > 0 ? parts.join(' | ') : 'Non-AMC FSR / DG Check Sheet submitted.'
  }

  async function handleStartVisit() {
    if (!visit || !user?.id || starting) return
    setStarting(true)
    setActionError(null)
    setActionSuccess(null)

    const { data, error: updErr } = await supabase
      .from('non_amc_visits')
      .update({
        status: 'in_progress',
        started_at: visit.started_at ?? new Date().toISOString(),
      })
      .eq('id', visit.id)
      .eq('assigned_worker_id', user.id)
      .select('id')

    setStarting(false)
    setConfirmStartOpen(false)

    if (updErr || !data || data.length === 0) {
      setActionError(updErr?.message || 'Unable to start this Non-AMC visit.')
      return
    }

    setActionSuccess(
      'Visit started! Complete the DG Preventive Maintenance Check Sheet / FSR below and submit for Admin review.'
    )
    emitNonAmcVisitsUpdated()
    void fetchDetails()
  }

  async function handleSaveDraft() {
    if (!visit || !user?.id || savingDraft) return
    if (visit.contract_id) {
      if (!breakdownFsr) return
      setSavingDraft(true)
      setDraftMessage(null)
      setReportFormError(null)

      const draftPayload: AmcBreakdownFsrData = {
        ...breakdownFsr,
        sheetStatus: 'draft',
        updatedAt: new Date().toISOString(),
      }
      saveLocalBreakdownFsrDraft(visit.id, draftPayload)
      setBreakdownFsr(draftPayload)

      const summaryRemarks = buildBreakdownFsrSummaryRemarks(draftPayload)

      const dbPayload = {
        non_amc_visit_id: visit.id,
        worker_id: user.id,
        remarks: summaryRemarks,
        activities: draftPayload,
        customer_ack_name: draftPayload.customerRepName.trim() || null,
      }

      if (report) {
        const { error: updErr } = await supabase
          .from('non_amc_visit_reports')
          .update({
            remarks: dbPayload.remarks,
            activities: dbPayload.activities,
            customer_ack_name: dbPayload.customer_ack_name,
          })
          .eq('id', report.id)
        if (!updErr) setReport({ ...report, ...dbPayload })
      } else {
        const { data: inserted, error: insErr } = await supabase
          .from('non_amc_visit_reports')
          .insert(dbPayload)
          .select('*')
          .maybeSingle()
        if (!insErr && inserted) setReport(inserted as NonAmcVisitReport)
      }

      setSavingDraft(false)
      setDraftMessage('Breakdown FSR draft saved! You can safely resume later.')
      return
    }

    if (!checkSheet) return
    setSavingDraft(true)
    setDraftMessage(null)
    setReportFormError(null)

    const draftPayload: DgPmCheckSheetData = {
      ...checkSheet,
      sheetStatus: 'draft',
      updatedAt: new Date().toISOString(),
    }

    saveLocalDgPmDraft(draftStorageId, draftPayload)
    setCheckSheet(draftPayload)

    const dbPayload = {
      non_amc_visit_id: visit.id,
      worker_id: user.id,
      remarks: buildSummaryRemarks(draftPayload),
      activities: draftPayload,
      customer_ack_name: draftPayload.customerRepName.trim() || null,
    }

    if (report) {
      const { error: updErr } = await supabase
        .from('non_amc_visit_reports')
        .update({
          remarks: dbPayload.remarks,
          activities: dbPayload.activities,
          customer_ack_name: dbPayload.customer_ack_name,
        })
        .eq('id', report.id)
      if (!updErr) {
        setReport({ ...report, ...dbPayload })
      }
    } else {
      const { data: inserted, error: insErr } = await supabase
        .from('non_amc_visit_reports')
        .insert(dbPayload)
        .select('*')
        .maybeSingle()
      if (!insErr && inserted) {
        setReport(inserted as NonAmcVisitReport)
      }
    }

    setSavingDraft(false)
    setDraftMessage('Draft saved! You can safely resume this check sheet later.')
  }

  function handleValidateBeforeSubmit() {
    setReportFormError(null)
    setDraftMessage(null)
    if (visit?.contract_id) {
      if (!breakdownFsr) return
      if (!hasBreakdownFsrContent(breakdownFsr)) {
        setReportFormError(
          'Please enter observations, analysis/work done, performance parameters, or remarks before submitting the Field Service Job Card.'
        )
        return
      }
      setConfirmSubmitOpen(true)
      return
    }

    if (!checkSheet) return

    const { answered } = countCompletedChecklistItems(checkSheet)
    const hasNotes =
      Boolean(checkSheet.customerRemarks.trim()) ||
      Boolean(checkSheet.recommendationNotes.trim()) ||
      checkSheet.recommendedParts.length > 0

    if (answered === 0 && !hasNotes) {
      setReportFormError(
        'Please complete at least one checklist item or enter remarks before submitting the FSR.'
      )
      return
    }

    setConfirmSubmitOpen(true)
  }

  async function handleSubmitFsr() {
    if (!visit || !user?.id || submitting) return
    if (visit.contract_id) {
      if (!breakdownFsr) return
      setSubmitting(true)
      setActionError(null)
      setActionSuccess(null)

      const submittedPayload: AmcBreakdownFsrData = {
        ...breakdownFsr,
        sheetStatus: 'submitted',
        updatedAt: new Date().toISOString(),
      }
      const summaryRemarks = buildBreakdownFsrSummaryRemarks(submittedPayload)

      const dbPayload = {
        non_amc_visit_id: visit.id,
        worker_id: user.id,
        remarks: summaryRemarks,
        activities: submittedPayload,
        customer_ack_name: submittedPayload.customerRepName.trim() || null,
      }

      let reportErr: { message?: string } | null = null
      let savedReport: NonAmcVisitReport | null = report

      if (report) {
        const { data: updData, error: updErr } = await supabase
          .from('non_amc_visit_reports')
          .update({
            remarks: dbPayload.remarks,
            activities: dbPayload.activities,
            customer_ack_name: dbPayload.customer_ack_name,
            submitted_at: new Date().toISOString(),
          })
          .eq('id', report.id)
          .select('*')
          .maybeSingle()
        reportErr = updErr
        if (updData) savedReport = updData as NonAmcVisitReport
      } else {
        const { data: insData, error: insErr } = await supabase
          .from('non_amc_visit_reports')
          .insert(dbPayload)
          .select('*')
          .maybeSingle()
        reportErr = insErr
        if (insData) savedReport = insData as NonAmcVisitReport
      }

      if (reportErr) {
        setSubmitting(false)
        setConfirmSubmitOpen(false)
        setActionError(reportErr.message || 'Failed to submit Breakdown FSR.')
        return
      }

      const { error: statusErr } = await supabase
        .from('non_amc_visits')
        .update({ status: 'report_submitted' })
        .eq('id', visit.id)
        .eq('assigned_worker_id', user.id)

      if (statusErr) {
        setSubmitting(false)
        setConfirmSubmitOpen(false)
        setActionError(statusErr.message || 'Report saved, but failed to update visit status.')
        return
      }

      clearLocalBreakdownFsrDraft(visit.id)
      await notifyAdminsNonAmcFsrSubmitted(visit.id)
      emitNonAmcVisitsUpdated()

      setSubmitting(false)
      setConfirmSubmitOpen(false)
      setReport(savedReport)
      setBreakdownFsr({
        ...submittedPayload,
        reportNumber: savedReport?.fsr_no || submittedPayload.reportNumber,
      })
      setActionSuccess(
        `Breakdown FSR ${savedReport?.fsr_no ? `(${savedReport.fsr_no}) ` : ''}submitted! Admin has been notified for review and completion.`
      )
      void fetchDetails()
      return
    }

    if (!checkSheet) return
    setSubmitting(true)
    setActionError(null)
    setActionSuccess(null)

    const submittedSheet: DgPmCheckSheetData = {
      ...checkSheet,
      sheetStatus: 'submitted',
      updatedAt: new Date().toISOString(),
    }

    const dbPayload = {
      non_amc_visit_id: visit.id,
      worker_id: user.id,
      remarks: buildSummaryRemarks(submittedSheet),
      activities: submittedSheet,
      customer_ack_name: submittedSheet.customerRepName.trim() || null,
    }

    let reportErr: { message?: string } | null = null
    let savedReport: NonAmcVisitReport | null = report

    if (report) {
      const { data: updData, error: updErr } = await supabase
        .from('non_amc_visit_reports')
        .update({
          remarks: dbPayload.remarks,
          activities: dbPayload.activities,
          customer_ack_name: dbPayload.customer_ack_name,
          submitted_at: new Date().toISOString(),
        })
        .eq('id', report.id)
        .select('*')
        .maybeSingle()
      reportErr = updErr
      if (updData) savedReport = updData as NonAmcVisitReport
    } else {
      const { data: insData, error: insErr } = await supabase
        .from('non_amc_visit_reports')
        .insert(dbPayload)
        .select('*')
        .maybeSingle()
      reportErr = insErr
      if (insData) savedReport = insData as NonAmcVisitReport
    }

    if (reportErr) {
      setSubmitting(false)
      setConfirmSubmitOpen(false)
      setActionError(reportErr.message || 'Failed to submit FSR / Check Sheet.')
      return
    }

    // Move visit status to Report Submitted (Admin reviews & marks Completed)
    const { error: statusErr } = await supabase
      .from('non_amc_visits')
      .update({ status: 'report_submitted' })
      .eq('id', visit.id)
      .eq('assigned_worker_id', user.id)

    clearLocalDgPmDraft(draftStorageId)

    // Notify active Admins via scoped RPC
    await notifyAdminsNonAmcFsrSubmitted(visit.id)

    setSubmitting(false)
    setConfirmSubmitOpen(false)

    if (statusErr) {
      setActionError(
        `FSR ${savedReport?.fsr_no ?? ''} saved, but updating visit status failed: ${statusErr.message}`
      )
      void fetchDetails()
      return
    }

    setActionSuccess(
      `FSR ${savedReport?.fsr_no ?? ''} submitted successfully! Admin has been notified for review.`
    )
    emitNonAmcVisitsUpdated()
    void fetchDetails()
  }

  if (loading) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
        <p className="text-sm text-slate-600">Loading urgent Non-AMC visit...</p>
      </div>
    )
  }

  if (error || !visit) {
    return (
      <div className="space-y-4">
        <Link to="/worker" className="text-sm font-medium text-slate-600 hover:text-slate-900">
          ← Back to Worker Dashboard
        </Link>
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error || 'Non-AMC visit not found.'}
        </div>
      </div>
    )
  }

  const canStart = visit.status === 'scheduled' || visit.status === 'assigned'
  const isInProgress = visit.status === 'in_progress'
  const existingParsedSheet = report ? parseDgPmCheckSheet(report.activities) : null
  const isAmcBreakdown = Boolean(visit.contract_id)
  const existingParsedBreakdown = report ? parseAmcBreakdownFsr(report.activities) : null
  const isSubmitted =
    visit.status === 'report_submitted' ||
    visit.status === 'under_admin_review' ||
    visit.status === 'completed' ||
    Boolean(existingParsedSheet && existingParsedSheet.sheetStatus === 'submitted') ||
    Boolean(existingParsedBreakdown && existingParsedBreakdown.sheetStatus === 'submitted')

  return (
    <div className="space-y-5">
      <div>
        <Link to="/worker" className="text-sm font-medium text-slate-600 hover:text-slate-900">
          ← Back to Worker Dashboard
        </Link>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-semibold text-slate-900">{visit.visit_code}</h2>
              {isAmcBreakdown && (
                <span className="inline-flex items-center rounded-md border border-orange-300 bg-orange-100 px-2 py-0.5 text-xs font-bold text-orange-900">
                  Emergency Breakdown
                </span>
              )}
              <span className="inline-flex items-center rounded-md border border-red-700 bg-red-600 px-2 py-0.5 text-xs font-bold text-white">
                {isAmcBreakdown ? 'URGENT — AMC BREAKDOWN' : formatNonAmcPriorityLabel(visit.priority)}
              </span>
            </div>
            <p className="text-sm text-slate-600">
              {isAmcBreakdown && contract ? `${contract.contract_no} · ` : ''}
              {formatNonAmcVisitType(visit.visit_type)} · Scheduled:{' '}
              {formatIndianDate(visit.scheduled_date)}
              {visit.scheduled_time ? ` at ${visit.scheduled_time}` : ''}
            </p>
          </div>
          <StatusBadge status={visit.status} />
        </div>
      </div>

      {actionSuccess && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {actionSuccess}
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {actionError}
        </div>
      )}

      {/* Urgent Complaint Highlight */}
      {(visit.complaint_description || visit.admin_remarks) && (
        <section className="rounded-lg border-2 border-red-200 bg-red-50/60 p-4 space-y-1.5">
          <p className="text-xs font-bold uppercase tracking-wide text-red-700">
            Reported Customer Complaint
          </p>
          <p className="text-sm font-medium text-slate-900 whitespace-pre-wrap">
            {visit.complaint_description || 'No detailed complaint description provided.'}
          </p>
          {visit.admin_remarks && (
            <p className="text-xs text-slate-700 pt-1">
              <strong>Admin Remarks:</strong> {visit.admin_remarks}
            </p>
          )}
        </section>
      )}

      {/* Start Visit Primary Action */}
      {canStart && (
        <section className="rounded-lg border border-slate-200 bg-white p-4">
          <button
            type="button"
            disabled={starting}
            onClick={() => setConfirmStartOpen(true)}
            className="w-full rounded-md bg-red-600 px-4 py-3.5 text-base font-semibold text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
          >
            Start Visit
          </button>
        </section>
      )}

      {/* Customer & Generator Details */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-2.5 text-sm">
          <h3 className="text-base font-semibold text-slate-900">Customer &amp; Site</h3>
          <div>
            <p className="text-xs text-slate-500">Customer Name</p>
            <p className="font-medium text-slate-900">{customer?.name || '—'}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Contact Person / Phone</p>
            <p className="text-slate-800">
              {customer?.contact_person ? `${customer.contact_person} · ` : ''}
              {customer?.phone ? (
                <a href={`tel:${customer.phone}`} className="underline font-medium text-slate-900">
                  {customer.phone}
                </a>
              ) : (
                '—'
              )}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Site Address</p>
            <p className="text-slate-800">
              {visit.site_address ||
                [customer?.site_location, customer?.address, customer?.state, customer?.pincode]
                  .filter(Boolean)
                  .join(', ') ||
                '—'}
            </p>
          </div>
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-2.5 text-sm">
          <h3 className="text-base font-semibold text-slate-900">Generator</h3>
          {generator ? (
            <>
              <div>
                <p className="text-xs text-slate-500">Make / Model</p>
                <p className="font-medium text-slate-900">
                  {[generator.manufacturer, generator.model].filter(Boolean).join(' ') || '—'}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Capacity (kVA)</p>
                <p className="text-slate-800">
                  {generator.kva !== null ? `${generator.kva} kVA` : '—'}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Serial Number</p>
                <p className="text-slate-800">{generator.serial_number || '—'}</p>
              </div>
            </>
          ) : (
            <p className="text-slate-500">No generator linked to this visit.</p>
          )}
          <div className="pt-1 border-t border-slate-100 text-xs text-slate-500">
            Started: {formatTimestampIST(visit.started_at)}
          </div>
        </section>
      </div>

      {/* Shared DG Preventive Maintenance Check Sheet / FSR */}
      <section className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              {isAmcBreakdown
                ? 'Breakdown FSR — Field Service Job Card'
                : 'Field Service Report (FSR) — DG Preventive Maintenance Check Sheet'}
            </h3>
            {report && (
              <p className="text-xs text-slate-500">
                FSR No: <strong>{report.fsr_no}</strong>
              </p>
            )}
          </div>
          {isSubmitted && report && (existingParsedSheet || existingParsedBreakdown) && (
            <Link
              to={`/worker/non-amc-visits/${visit.id}/pdf`}
              className="rounded-md bg-slate-900 px-3.5 py-1.5 text-xs sm:text-sm font-medium text-white hover:bg-slate-800"
            >
              Preview / Download FSR PDF
            </Link>
          )}
        </div>

        {isSubmitted && (existingParsedBreakdown || existingParsedSheet) ? (
          <div className="space-y-3">
            <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-900">
              FSR submitted on {formatTimestampIST(report?.submitted_at)}. Status:{' '}
              <strong>{visit.status.replace(/_/g, ' ')}</strong>.
            </div>
            {existingParsedBreakdown ? (
              <AmcBreakdownFsrForm
                value={existingParsedBreakdown}
                company={company}
                onChange={() => {}}
                readOnly
              />
            ) : existingParsedSheet ? (
              <DgPmCheckSheetForm value={existingParsedSheet} onChange={() => {}} readOnly />
            ) : null}
          </div>
        ) : !isInProgress ? (
          <div className="rounded-md border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
            Tap <strong>Start Visit</strong> above when you arrive on site to open the{' '}
            {isAmcBreakdown
              ? 'Breakdown FSR (Field Service Job Card).'
              : 'DG Preventive Maintenance Check Sheet / FSR.'}
          </div>
        ) : isAmcBreakdown && breakdownFsr ? (
          <AmcBreakdownFsrForm
            value={breakdownFsr}
            company={company}
            onChange={(next) => {
              setBreakdownFsr(next)
              setDraftMessage(null)
            }}
            onSaveDraft={() => void handleSaveDraft()}
            onRequestSubmit={handleValidateBeforeSubmit}
            savingDraft={savingDraft}
            submitting={submitting}
            draftStatusMessage={draftMessage}
            validationError={reportFormError}
          />
        ) : checkSheet ? (
          <div className="space-y-4">
            {draftMessage && (
              <div className="rounded-md border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs text-blue-900">
                {draftMessage}
              </div>
            )}
            {reportFormError && (
              <div
                role="alert"
                className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-700"
              >
                {reportFormError}
              </div>
            )}

            <DgPmCheckSheetForm
              value={checkSheet}
              onChange={(next) => {
                setCheckSheet(next)
                setDraftMessage(null)
              }}
              readOnly={submitting || savingDraft}
            />

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-3 pt-3 border-t border-slate-200">
              <button
                type="button"
                disabled={savingDraft || submitting}
                onClick={() => void handleSaveDraft()}
                className="rounded-md border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              >
                {savingDraft ? 'Saving Draft...' : 'Save Draft'}
              </button>
              <button
                type="button"
                disabled={submitting || savingDraft}
                onClick={handleValidateBeforeSubmit}
                className="rounded-md bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
              >
                Submit FSR / Check Sheet
              </button>
            </div>
          </div>
        ) : null}
      </section>

      {/* Start Visit Confirmation Modal */}
      {confirmStartOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-lg bg-white border border-slate-200 shadow-lg p-6 space-y-4">
            <h3 className="text-lg font-semibold text-slate-900">Start Urgent Non-AMC Visit?</h3>
            <p className="text-sm text-slate-600">
              Starting <strong>{visit.visit_code}</strong> will set the status to{' '}
              <strong>In Progress</strong> and open the DG Preventive Maintenance Check Sheet / FSR.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={starting}
                onClick={() => setConfirmStartOpen(false)}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={starting}
                onClick={() => void handleStartVisit()}
                className="rounded-md bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 cursor-pointer"
              >
                {starting ? 'Starting...' : 'Confirm Start Visit'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Submit FSR Confirmation Modal */}
      {confirmSubmitOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-lg bg-white border border-slate-200 shadow-lg p-6 space-y-4">
            <h3 className="text-lg font-semibold text-slate-900">Submit FSR / Check Sheet?</h3>
            <p className="text-sm text-slate-600">
              Submitting this check sheet will generate the official Non-AMC FSR, set the visit
              status to <strong>Report Submitted</strong>, and notify Admin for review.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmSubmitOpen(false)}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSubmitFsr()}
                className="rounded-md bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 cursor-pointer"
              >
                {submitting ? 'Submitting...' : 'Confirm & Submit FSR'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
