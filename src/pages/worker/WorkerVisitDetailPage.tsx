import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { supabase } from '../../lib/supabase'
import { formatTimestampIST } from '../../lib/date'
import type {
  AmcContractView,
  Customer,
  Generator,
  VisitReport,
  VisitView,
} from '../../types/database'
import { StatusBadge } from '../../components/StatusBadge'

const PENDING_SUGGESTIONS = [
  'Customer unavailable',
  'Generator inaccessible',
  'Parts required',
  'Technical issue',
  'Other',
]

function parseActivities(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
}

function formatWorkerError(error: { code?: string; message?: string }): string {
  if (error.code === '42501') {
    return 'You are not authorized to perform this action on this visit.'
  }
  if (error.code === '23505') {
    return 'A service report has already been submitted for this visit.'
  }
  if (error.code === '23514') {
    return 'A pending reason is required to mark a visit as pending.'
  }
  return error.message || 'Operation failed. Please try again.'
}

export function WorkerVisitDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { user } = useAuth()

  const [visit, setVisit] = useState<VisitView | null>(null)
  const [contract, setContract] = useState<AmcContractView | null>(null)
  const [customer, setCustomer] = useState<Customer | null>(null)
  const [generator, setGenerator] = useState<Generator | null>(null)
  const [report, setReport] = useState<VisitReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [actionError, setActionError] = useState<string | null>(null)
  const [actionSuccess, setActionSuccess] = useState<string | null>(null)

  // Start visit confirmation
  const [confirmStartOpen, setConfirmStartOpen] = useState(false)
  const [starting, setStarting] = useState(false)

  // Mark pending modal
  const [pendingModalOpen, setPendingModalOpen] = useState(false)
  const [pendingReason, setPendingReason] = useState('')
  const [pendingFormError, setPendingFormError] = useState<string | null>(null)
  const [markingPending, setMarkingPending] = useState(false)

  // Service report & complete workflow
  const [remarks, setRemarks] = useState('')
  const [activitiesText, setActivitiesText] = useState('')
  const [customerAckName, setCustomerAckName] = useState('')
  const [reportFormError, setReportFormError] = useState<string | null>(null)
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false)
  const [submittingReport, setSubmittingReport] = useState(false)

  // Standalone complete button (recovery when report already exists but visit not yet completed)
  const [confirmCompleteOnlyOpen, setConfirmCompleteOnlyOpen] = useState(false)
  const [completingOnly, setCompletingOnly] = useState(false)

  const fetchVisitDetails = useCallback(async () => {
    if (!id || !user?.id) {
      setError('Invalid visit ID.')
      setLoading(false)
      return
    }

    setLoading(true)
    setError(null)

    const { data: visitData, error: visitError } = await supabase
      .from('v_visits')
      .select('*')
      .eq('id', id)
      .eq('worker_id', user.id)
      .maybeSingle()

    if (visitError) {
      setError(visitError.message)
      setVisit(null)
      setLoading(false)
      return
    }

    if (!visitData) {
      setError('Visit not found or not assigned to your account.')
      setVisit(null)
      setLoading(false)
      return
    }

    const v = visitData as VisitView
    setVisit(v)

    const [contractRes, reportRes] = await Promise.all([
      supabase.from('v_contracts').select('*').eq('id', v.contract_id).maybeSingle(),
      supabase.from('visit_reports').select('*').eq('visit_id', v.id).maybeSingle(),
    ])

    if (contractRes.error || reportRes.error) {
      setError(
        contractRes.error?.message ||
          reportRes.error?.message ||
          'Failed to load related visit details.'
      )
      setLoading(false)
      return
    }

    const c = (contractRes.data as AmcContractView | null) ?? null
    setContract(c)
    setReport((reportRes.data as VisitReport | null) ?? null)

    if (c) {
      const [custRes, genRes] = await Promise.all([
        supabase
          .from('customers')
          .select(
            'id, customer_code, name, contact_person, phone, email, address, state, pincode, gst_no, site_location'
          )
          .eq('id', c.customer_id)
          .maybeSingle(),
        supabase
          .from('generators')
          .select('id, customer_id, manufacturer, model, kva, serial_number, installation_date')
          .eq('id', c.generator_id)
          .maybeSingle(),
      ])

      if (!custRes.error) setCustomer((custRes.data as Customer | null) ?? null)
      if (!genRes.error) setGenerator((genRes.data as Generator | null) ?? null)
    }

    setLoading(false)
  }, [id, user?.id])

  useEffect(() => {
    void fetchVisitDetails()
  }, [fetchVisitDetails])

  async function handleStartVisit() {
    if (!visit || !user?.id || starting) return
    if (visit.status === 'completed' || visit.status === 'in_progress') return

    setStarting(true)
    setActionError(null)
    setActionSuccess(null)

    const { data, error: updateError } = await supabase
      .from('visits')
      .update({
        status: 'in_progress',
        started_at: visit.started_at ?? new Date().toISOString(),
        pending_reason: null,
      })
      .eq('id', visit.id)
      .eq('worker_id', user.id)
      .select('id')

    setStarting(false)
    setConfirmStartOpen(false)

    if (updateError) {
      setActionError(formatWorkerError(updateError))
      return
    }

    if (!data || data.length === 0) {
      setActionError('Unable to update this visit. You may not be assigned to it.')
      return
    }

    setActionSuccess('Visit started. You can now submit the service report when finished.')
    void fetchVisitDetails()
  }

  async function handleMarkPending(e: FormEvent) {
    e.preventDefault()
    if (!visit || !user?.id || markingPending) return
    if (visit.status === 'completed') return

    const trimmed = pendingReason.trim()
    if (!trimmed) {
      setPendingFormError('Please enter a reason for marking this visit as pending.')
      return
    }

    setMarkingPending(true)
    setPendingFormError(null)
    setActionError(null)
    setActionSuccess(null)

    const { data, error: updateError } = await supabase
      .from('visits')
      .update({
        status: 'pending',
        pending_reason: trimmed,
      })
      .eq('id', visit.id)
      .eq('worker_id', user.id)
      .select('id')

    setMarkingPending(false)

    if (updateError) {
      setPendingFormError(formatWorkerError(updateError))
      return
    }

    if (!data || data.length === 0) {
      setPendingFormError('Unable to update this visit. You may not be assigned to it.')
      return
    }

    setPendingModalOpen(false)
    setPendingReason('')
    setActionSuccess('Visit marked as pending.')
    void fetchVisitDetails()
  }

  function handleValidateReportBeforeConfirm(e: FormEvent) {
    e.preventDefault()
    setReportFormError(null)

    const trimmedRemarks = remarks.trim()
    const activities = parseActivities(activitiesText)

    if (!trimmedRemarks && activities.length === 0) {
      setReportFormError('Please enter service remarks or at least one completed activity.')
      return
    }

    setConfirmSubmitOpen(true)
  }

  async function handleSubmitReportAndComplete() {
    if (!visit || !user?.id || submittingReport) return
    if (visit.status === 'completed' || report) return

    const trimmedRemarks = remarks.trim()
    const activities = parseActivities(activitiesText)
    const trimmedAck = customerAckName.trim()

    setSubmittingReport(true)
    setActionError(null)
    setActionSuccess(null)

    // Step 1: Insert the service report (UNIQUE per visit_id)
    const { error: insertError } = await supabase.from('visit_reports').insert({
      visit_id: visit.id,
      worker_id: user.id,
      remarks: trimmedRemarks || null,
      activities,
      customer_ack_name: trimmedAck || null,
    })

    if (insertError) {
      setSubmittingReport(false)
      setConfirmSubmitOpen(false)
      setActionError(formatWorkerError(insertError))
      return
    }

    // Step 2: Update the visit status to completed
    const { data: updatedVisit, error: completeError } = await supabase
      .from('visits')
      .update({
        status: 'completed',
        completed_at: new Date().toISOString(),
        pending_reason: null,
      })
      .eq('id', visit.id)
      .eq('worker_id', user.id)
      .select('id')

    setSubmittingReport(false)
    setConfirmSubmitOpen(false)

    if (completeError || !updatedVisit || updatedVisit.length === 0) {
      setActionError(
        'Your service report was saved, but marking the visit as completed failed. Please tap "Complete Visit" below to finish.'
      )
      void fetchVisitDetails()
      return
    }

    setRemarks('')
    setActivitiesText('')
    setCustomerAckName('')
    setActionSuccess('Service report submitted and visit marked as completed.')
    void fetchVisitDetails()
  }

  async function handleCompleteOnly() {
    if (!visit || !user?.id || !report || completingOnly) return
    if (visit.status === 'completed') return

    setCompletingOnly(true)
    setActionError(null)
    setActionSuccess(null)

    const { data, error: completeError } = await supabase
      .from('visits')
      .update({
        status: 'completed',
        completed_at: new Date().toISOString(),
        pending_reason: null,
      })
      .eq('id', visit.id)
      .eq('worker_id', user.id)
      .select('id')

    setCompletingOnly(false)
    setConfirmCompleteOnlyOpen(false)

    if (completeError) {
      setActionError(formatWorkerError(completeError))
      return
    }

    if (!data || data.length === 0) {
      setActionError('Unable to complete this visit. You may not be assigned to it.')
      return
    }

    setActionSuccess('Visit marked as completed.')
    void fetchVisitDetails()
  }

  if (loading) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
        <p className="text-sm text-slate-600">Loading visit details...</p>
      </div>
    )
  }

  if (error || !visit) {
    return (
      <div className="space-y-4">
        <Link to="/worker/visits" className="text-sm font-medium text-slate-600 hover:text-slate-900">
          ← Back to My Visits
        </Link>
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 flex items-center justify-between gap-4">
          <p className="text-sm text-red-700">{error || 'Visit not found.'}</p>
          <button
            type="button"
            onClick={() => void fetchVisitDetails()}
            className="rounded-md border border-red-300 bg-white px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      </div>
    )
  }

  const isCompleted = visit.status === 'completed'
  const isInProgress = visit.status === 'in_progress'
  const canStart = visit.status === 'scheduled' || visit.status === 'assigned' || visit.status === 'pending'
  const canMarkPending = !isCompleted

  const existingActivities =
    report && Array.isArray(report.activities)
      ? report.activities.map((item) =>
          typeof item === 'string' ? item : JSON.stringify(item)
        )
      : []

  return (
    <div className="space-y-5">
      <div>
        <Link to="/worker/visits" className="text-sm font-medium text-slate-600 hover:text-slate-900">
          ← Back to My Visits
        </Link>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xl font-semibold text-slate-900">
              {contract ? `${contract.contract_no} · Visit #${visit.visit_no}` : `Visit #${visit.visit_no}`}
            </h2>
            <p className="text-sm text-slate-600">Scheduled: {visit.scheduled_date}</p>
          </div>
          <StatusBadge status={visit.effective_status} />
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

      {visit.status === 'pending' && visit.pending_reason && (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span className="font-semibold">Pending Reason: </span>
          {visit.pending_reason}
        </div>
      )}

      {/* Primary Mobile Action Buttons */}
      {!isCompleted && (
        <section className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
            Visit Actions
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {canStart && (
              <button
                type="button"
                disabled={starting}
                onClick={() => {
                  setActionError(null)
                  setActionSuccess(null)
                  setConfirmStartOpen(true)
                }}
                className="w-full rounded-md bg-slate-900 px-4 py-3.5 text-base font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                {visit.status === 'pending' ? 'Resume / Start Visit' : 'Start Visit'}
              </button>
            )}

            {canMarkPending && (
              <button
                type="button"
                disabled={markingPending}
                onClick={() => {
                  setPendingFormError(null)
                  setPendingReason(visit.pending_reason ?? '')
                  setPendingModalOpen(true)
                }}
                className="w-full rounded-md border border-amber-400 bg-amber-50 px-4 py-3.5 text-base font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50 cursor-pointer"
              >
                Mark as Pending
              </button>
            )}
          </div>
        </section>
      )}

      {/* Customer Details */}
      <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-3">
        <h3 className="text-base font-semibold text-slate-900">Customer & Site</h3>
        {customer ? (
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Customer Name
              </dt>
              <dd className="mt-0.5 font-medium text-slate-900">{customer.name}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Contact Person
              </dt>
              <dd className="mt-0.5 text-slate-800">{customer.contact_person || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Phone</dt>
              <dd className="mt-0.5 text-slate-800">
                {customer.phone ? (
                  <a href={`tel:${customer.phone}`} className="underline text-slate-900 font-medium">
                    {customer.phone}
                  </a>
                ) : (
                  '—'
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Site Location
              </dt>
              <dd className="mt-0.5 text-slate-800">{customer.site_location || '—'}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Address</dt>
              <dd className="mt-0.5 text-slate-800">
                {[customer.address, customer.state, customer.pincode].filter(Boolean).join(', ') ||
                  '—'}
              </dd>
            </div>
          </dl>
        ) : (
          <p className="text-sm text-slate-500">Customer details unavailable.</p>
        )}
      </section>

      {/* Generator & Contract */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="text-base font-semibold text-slate-900">Generator</h3>
          {generator ? (
            <dl className="space-y-2 text-sm">
              <div>
                <dt className="text-xs text-slate-500">Manufacturer</dt>
                <dd className="font-medium text-slate-900">{generator.manufacturer || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Model</dt>
                <dd className="text-slate-800">{generator.model || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Capacity (kVA)</dt>
                <dd className="text-slate-800">
                  {generator.kva !== null && generator.kva !== undefined ? `${generator.kva} kVA` : '—'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Serial Number</dt>
                <dd className="text-slate-800">{generator.serial_number || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Installation Date</dt>
                <dd className="text-slate-800">{generator.installation_date || '—'}</dd>
              </div>
            </dl>
          ) : (
            <p className="text-sm text-slate-500">Generator details unavailable.</p>
          )}
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="text-base font-semibold text-slate-900">AMC Contract & Timing</h3>
          <dl className="space-y-2 text-sm">
            <div>
              <dt className="text-xs text-slate-500">Contract Number</dt>
              <dd className="font-medium text-slate-900">{contract?.contract_no || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Contract Period</dt>
              <dd className="text-slate-800">
                {contract ? `${contract.start_date} to ${contract.end_date}` : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Contract Visits</dt>
              <dd className="text-slate-800">{contract?.visits_count ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Started At</dt>
              <dd className="text-slate-800">{formatTimestampIST(visit.started_at)}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Completed At</dt>
              <dd className="text-slate-800">{formatTimestampIST(visit.completed_at)}</dd>
            </div>
          </dl>
        </section>
      </div>

      {/* Service Report Section */}
      <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
        <h3 className="text-base font-semibold text-slate-900">Service Report</h3>

        {report ? (
          <div className="space-y-4 text-sm">
            <div className="rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-600">
              Service report submitted on {formatTimestampIST(report.submitted_at)}. Duplicate
              reports are not allowed.
            </div>

            <div>
              <h4 className="text-xs font-medium uppercase tracking-wide text-slate-500 mb-1">
                Remarks / Observations
              </h4>
              <p className="text-slate-800 whitespace-pre-wrap">{report.remarks || '—'}</p>
            </div>

            {existingActivities.length > 0 && (
              <div>
                <h4 className="text-xs font-medium uppercase tracking-wide text-slate-500 mb-1">
                  Activities Performed
                </h4>
                <ul className="list-disc pl-5 space-y-1 text-slate-800">
                  {existingActivities.map((act, idx) => (
                    <li key={idx}>{act}</li>
                  ))}
                </ul>
              </div>
            )}

            <div>
              <h4 className="text-xs font-medium uppercase tracking-wide text-slate-500 mb-1">
                Customer Acknowledgement Name
              </h4>
              <p className="text-slate-800">{report.customer_ack_name || '—'}</p>
            </div>

            {!isCompleted && (
              <div className="pt-3 border-t border-slate-200">
                <button
                  type="button"
                  disabled={completingOnly}
                  onClick={() => setConfirmCompleteOnlyOpen(true)}
                  className="w-full sm:w-auto rounded-md bg-emerald-700 px-5 py-3 text-base font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                >
                  {completingOnly ? 'Completing...' : 'Complete Visit'}
                </button>
              </div>
            )}
          </div>
        ) : isCompleted ? (
          <p className="text-sm text-slate-500">
            This visit is marked completed. No service report was recorded.
          </p>
        ) : !isInProgress ? (
          <p className="text-sm text-slate-600">
            Start this visit first to fill out the service report and complete the visit.
          </p>
        ) : (
          <form onSubmit={handleValidateReportBeforeConfirm} className="space-y-4">
            {reportFormError && (
              <div
                role="alert"
                className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
              >
                {reportFormError}
              </div>
            )}

            <div>
              <label htmlFor="remarks" className="block text-sm font-medium text-slate-700 mb-1">
                Service Remarks / Observations <span className="text-red-600">*</span>
              </label>
              <textarea
                id="remarks"
                rows={4}
                required
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                disabled={submittingReport}
                placeholder="Describe inspection findings, work performed, issues found, or recommendations..."
                className="w-full rounded-md border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              />
            </div>

            <div>
              <label htmlFor="activities" className="block text-sm font-medium text-slate-700 mb-1">
                Maintenance Activities Performed (one per line)
              </label>
              <textarea
                id="activities"
                rows={4}
                value={activitiesText}
                onChange={(e) => setActivitiesText(e.target.value)}
                disabled={submittingReport}
                placeholder={'Checked engine oil level\nInspected battery voltage and terminals\nChecked coolant level and belts'}
                className="w-full rounded-md border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="customer_ack_name"
                className="block text-sm font-medium text-slate-700 mb-1"
              >
                Customer Acknowledgement Name
              </label>
              <input
                id="customer_ack_name"
                type="text"
                value={customerAckName}
                onChange={(e) => setCustomerAckName(e.target.value)}
                disabled={submittingReport}
                placeholder="Name of customer representative on site"
                className="w-full rounded-md border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              />
            </div>

            <button
              type="submit"
              disabled={submittingReport}
              className="w-full rounded-md bg-emerald-700 px-4 py-3.5 text-base font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
            >
              {submittingReport ? 'Submitting...' : 'Submit Report & Complete Visit'}
            </button>
          </form>
        )}
      </section>

      {/* Start Visit Confirmation Modal */}
      {confirmStartOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-lg bg-white border border-slate-200 shadow-lg p-6 space-y-4">
            <h3 className="text-lg font-semibold text-slate-900">Start Maintenance Visit</h3>
            <p className="text-sm text-slate-600">
              Start <span className="font-medium text-slate-900">Visit #{visit.visit_no}</span> for{' '}
              <span className="font-medium text-slate-900">{customer?.name || 'this customer'}</span>?
              This will set the status to <span className="font-medium">In Progress</span> and record
              your start time.
            </p>
            <div className="flex flex-col-reverse sm:flex-row justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={starting}
                onClick={() => setConfirmStartOpen(false)}
                className="w-full sm:w-auto rounded-md border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={starting}
                onClick={() => void handleStartVisit()}
                className="w-full sm:w-auto rounded-md bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                {starting ? 'Starting...' : 'Confirm Start'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mark Visit Pending Modal */}
      {pendingModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-lg bg-white border border-slate-200 shadow-lg p-6 space-y-4">
            <h3 className="text-lg font-semibold text-slate-900">Mark Visit as Pending</h3>
            <p className="text-sm text-slate-600">
              Provide a reason why this visit cannot be completed now.
            </p>

            <div className="flex flex-wrap gap-1.5">
              {PENDING_SUGGESTIONS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => {
                    setPendingReason(suggestion === 'Other' ? '' : suggestion)
                    setPendingFormError(null)
                  }}
                  className="rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  {suggestion}
                </button>
              ))}
            </div>

            <form onSubmit={handleMarkPending} className="space-y-4">
              {pendingFormError && (
                <div
                  role="alert"
                  className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
                >
                  {pendingFormError}
                </div>
              )}

              <div>
                <label
                  htmlFor="pending_reason"
                  className="block text-sm font-medium text-slate-700 mb-1"
                >
                  Pending Reason <span className="text-red-600">*</span>
                </label>
                <textarea
                  id="pending_reason"
                  rows={3}
                  required
                  value={pendingReason}
                  onChange={(e) => setPendingReason(e.target.value)}
                  disabled={markingPending}
                  placeholder="Enter reason..."
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row justify-end gap-2.5">
                <button
                  type="button"
                  disabled={markingPending}
                  onClick={() => setPendingModalOpen(false)}
                  className="w-full sm:w-auto rounded-md border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={markingPending}
                  className="w-full sm:w-auto rounded-md bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-50 cursor-pointer"
                >
                  {markingPending ? 'Saving...' : 'Confirm Pending'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Submit Report & Complete Confirmation Modal */}
      {confirmSubmitOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-lg bg-white border border-slate-200 shadow-lg p-6 space-y-4">
            <h3 className="text-lg font-semibold text-slate-900">Submit Report & Complete Visit</h3>
            <p className="text-sm text-slate-600">
              This will save your service report and mark{' '}
              <span className="font-medium text-slate-900">Visit #{visit.visit_no}</span> as{' '}
              <span className="font-medium text-emerald-700">Completed</span>. Only one service
              report can be submitted per visit.
            </p>
            <div className="flex flex-col-reverse sm:flex-row justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={submittingReport}
                onClick={() => setConfirmSubmitOpen(false)}
                className="w-full sm:w-auto rounded-md border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submittingReport}
                onClick={() => void handleSubmitReportAndComplete()}
                className="w-full sm:w-auto rounded-md bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
              >
                {submittingReport ? 'Submitting...' : 'Confirm & Complete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Complete Visit Only Confirmation Modal (when report already exists) */}
      {confirmCompleteOnlyOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-lg bg-white border border-slate-200 shadow-lg p-6 space-y-4">
            <h3 className="text-lg font-semibold text-slate-900">Complete Visit</h3>
            <p className="text-sm text-slate-600">
              Mark <span className="font-medium text-slate-900">Visit #{visit.visit_no}</span> as{' '}
              <span className="font-medium text-emerald-700">Completed</span> using the submitted
              service report?
            </p>
            <div className="flex flex-col-reverse sm:flex-row justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={completingOnly}
                onClick={() => setConfirmCompleteOnlyOpen(false)}
                className="w-full sm:w-auto rounded-md border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={completingOnly}
                onClick={() => void handleCompleteOnly()}
                className="w-full sm:w-auto rounded-md bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
              >
                {completingOnly ? 'Completing...' : 'Confirm Complete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
