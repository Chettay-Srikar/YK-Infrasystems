import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { formatIndianDate, formatTimestampIST } from '../../lib/date'
import {
  emitNonAmcVisitsUpdated,
  formatNonAmcPriorityLabel,
  formatNonAmcVisitType,
  formatWorkerDisplayName,
  subscribeNonAmcVisitsUpdated,
} from '../../lib/nonAmcVisits'
import { parseDgPmCheckSheet } from '../../lib/dgPmCheckSheet'
import { parseAmcBreakdownFsr } from '../../lib/amcBreakdownFsr'
import { StatusBadge } from '../../components/StatusBadge'
import { DgPmCheckSheetForm } from '../../components/DgPmCheckSheetForm'
import { AmcBreakdownFsrForm } from '../../components/AmcBreakdownFsrForm'
import { NonAmcVisitFormModal } from '../../components/NonAmcVisitFormModal'
import { ReassignNonAmcWorkerModal } from '../../components/ReassignNonAmcWorkerModal'
import { useNotifications } from '../../context/NotificationContext'
import { useToast } from '../../context/ToastContext'
import type {
  AmcContractView,
  CompanySettings,
  Customer,
  Generator,
  NonAmcVisit,
  NonAmcVisitReport,
  NonAmcVisitStatus,
  Profile,
  Quotation,
  RepairInvoice,
} from '../../types/database'

export function NonAmcVisitDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { showToast } = useToast()
  const { refresh: refreshNotifications } = useNotifications()

  const [visit, setVisit] = useState<NonAmcVisit | null>(null)
  const [contract, setContract] = useState<Pick<AmcContractView, 'id' | 'contract_no' | 'effective_status'> | null>(null)
  const [company, setCompany] = useState<CompanySettings | null>(null)
  const [customer, setCustomer] = useState<Customer | null>(null)
  const [generator, setGenerator] = useState<Generator | null>(null)
  const [worker, setWorker] = useState<Profile | null>(null)
  const [report, setReport] = useState<NonAmcVisitReport | null>(null)
  const [quotation, setQuotation] = useState<Quotation | null>(null)
  const [invoice, setInvoice] = useState<RepairInvoice | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [editOpen, setEditOpen] = useState(false)
  const [reassignOpen, setReassignOpen] = useState(false)
  const [confirmAction, setConfirmAction] = useState<'complete' | 'cancel' | null>(null)
  const [updatingStatus, setUpdatingStatus] = useState(false)

  const fetchDetails = useCallback(async () => {
    if (!id) {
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
      .maybeSingle()

    if (visitErr) {
      setError(visitErr.message)
      setVisit(null)
      setLoading(false)
      return
    }

    if (!visitData) {
      setError('Non-AMC visit not found.')
      setVisit(null)
      setLoading(false)
      return
    }

    const v = visitData as NonAmcVisit
    setVisit(v)

    const [custRes, genRes, workerRes, reportRes, quoteRes, invRes, contractRes, companyRes] = await Promise.all([
      supabase.from('customers').select('*').eq('id', v.customer_id).maybeSingle(),
      v.generator_id
        ? supabase.from('generators').select('*').eq('id', v.generator_id).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      v.assigned_worker_id
        ? supabase
          .from('profiles')
          .select('id, full_name, phone, role, is_active')
          .eq('id', v.assigned_worker_id)
          .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      supabase
        .from('non_amc_visit_reports')
        .select('*')
        .eq('non_amc_visit_id', v.id)
        .maybeSingle(),
      v.quotation_id
        ? supabase
          .from('quotations')
          .select('id, quotation_no, version, status, total')
          .eq('id', v.quotation_id)
          .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      v.invoice_id
        ? supabase
          .from('repair_invoices')
          .select('id, invoice_no, status, total')
          .eq('id', v.invoice_id)
          .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      v.contract_id
        ? supabase
          .from('v_contracts')
          .select('id, contract_no, effective_status')
          .eq('id', v.contract_id)
          .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      supabase.from('company_settings').select('*').eq('id', 1).maybeSingle(),
    ])

    setCustomer((custRes.data as Customer | null) ?? null)
    setGenerator((genRes.data as Generator | null) ?? null)
    setWorker((workerRes.data as Profile | null) ?? null)
    setReport((reportRes.data as NonAmcVisitReport | null) ?? null)
    setQuotation((quoteRes.data as Quotation | null) ?? null)
    setInvoice((invRes.data as RepairInvoice | null) ?? null)
    setContract(
      (contractRes.data as Pick<AmcContractView, 'id' | 'contract_no' | 'effective_status'> | null) ??
        null
    )
    setCompany((companyRes.data as CompanySettings | null) ?? null)
    setLoading(false)
  }, [id])

  useEffect(() => {
    void fetchDetails()
  }, [fetchDetails])

  useEffect(() => {
    return subscribeNonAmcVisitsUpdated(() => {
      void fetchDetails()
    })
  }, [fetchDetails])

  async function updateVisitStatus(nextStatus: NonAmcVisitStatus) {
    if (!visit || updatingStatus) return
    setUpdatingStatus(true)

    const patch: Record<string, unknown> = { status: nextStatus }
    if (nextStatus === 'completed') {
      patch.completed_at = new Date().toISOString()
    }

    const { data: updated, error: updErr } = await supabase
      .from('non_amc_visits')
      .update(patch)
      .eq('id', visit.id)
      .select('id, status, completed_at')
      .single()

    setUpdatingStatus(false)
    setConfirmAction(null)

    if (updErr || !updated) {
      showToast(updErr?.message || 'Failed to update visit status.', 'error')
      return
    }

    const persisted = updated as Pick<NonAmcVisit, 'id' | 'status' | 'completed_at'>
    setVisit((prev) =>
      prev
        ? { ...prev, status: persisted.status, completed_at: persisted.completed_at }
        : prev
    )

    emitNonAmcVisitsUpdated()
    void refreshNotifications()

    showToast(
      nextStatus === 'completed'
        ? `Non-AMC Visit ${visit.visit_code} approved and marked Completed.`
        : nextStatus === 'under_admin_review'
          ? `Non-AMC Visit ${visit.visit_code} moved to Under Admin Review.`
          : `Non-AMC Visit ${visit.visit_code} cancelled.`,
      'success'
    )
    void fetchDetails()
  }

  if (loading) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
        <p className="text-sm text-slate-600">Loading Non-AMC visit details...</p>
      </div>
    )
  }

  if (error || !visit) {
    return (
      <div className="space-y-4">
        <Link to="/admin/non-amc-visits" className="text-sm text-slate-600 hover:text-slate-900">
          ← Back to Non-AMC Visits
        </Link>
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error || 'Non-AMC visit not found.'}
        </div>
      </div>
    )
  }

  const isAmcBreakdown = Boolean(visit.contract_id)
  const parsedBreakdownFsr = report ? parseAmcBreakdownFsr(report.activities) : null
  const parsedCheckSheet = report && !parsedBreakdownFsr ? parseDgPmCheckSheet(report.activities) : null
  const isLocked = visit.status === 'completed' || visit.status === 'cancelled'
  const customerAddress = customer
    ? [customer.address, customer.state, customer.pincode].filter(Boolean).join(', ')
    : ''

  return (
    <div className="space-y-6">
      <div>
        <Link
          to={isAmcBreakdown ? '/admin/visits' : '/admin/non-amc-visits'}
          className="text-sm text-slate-600 hover:text-slate-900"
        >
          ← Back to {isAmcBreakdown ? 'AMC Visits' : 'Non-AMC Visits'}
        </Link>
        <div className="mt-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-xl font-semibold text-slate-900">{visit.visit_code}</h2>
            {isAmcBreakdown && (
              <span className="inline-flex items-center rounded-md border border-orange-300 bg-orange-100 px-2 py-0.5 text-xs font-bold text-orange-900">
                Emergency Breakdown
              </span>
            )}
            <span className="inline-flex items-center rounded-md border border-red-700 bg-red-600 px-2 py-0.5 text-xs font-bold text-white">
              {isAmcBreakdown ? 'URGENT — AMC BREAKDOWN' : formatNonAmcPriorityLabel(visit.priority)}
            </span>
            <StatusBadge status={visit.status} />
            {contract && (
              <Link
                to={`/admin/contracts/${contract.id}`}
                className="text-xs font-semibold text-[#02379F] hover:underline"
              >
                Contract: {contract.contract_no}
              </Link>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {visit.status === 'report_submitted' && (
              <button
                type="button"
                disabled={updatingStatus}
                onClick={() => void updateVisitStatus('under_admin_review')}
                className="rounded-md border border-cyan-300 bg-cyan-50 px-3.5 py-2 text-sm font-medium text-cyan-900 hover:bg-cyan-100 cursor-pointer"
              >
                Mark Under Review
              </button>
            )}
            {!isLocked && (
              <>
                <button
                  type="button"
                  disabled={updatingStatus}
                  onClick={() => setConfirmAction('complete')}
                  className="rounded-md bg-emerald-700 px-3.5 py-2 text-sm font-semibold text-white hover:bg-emerald-800 cursor-pointer"
                >
                  Approve &amp; Complete Visit
                </button>
                <button
                  type="button"
                  disabled={updatingStatus}
                  onClick={() => setReassignOpen(true)}
                  className="rounded-md border border-[#02379F] bg-blue-50 px-3.5 py-2 text-sm font-semibold text-[#02379F] hover:bg-blue-100 cursor-pointer"
                >
                  Reassign Worker
                </button>
                <button
                  type="button"
                  disabled={updatingStatus}
                  onClick={() => setEditOpen(true)}
                  className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Edit Visit
                </button>
                <button
                  type="button"
                  disabled={updatingStatus}
                  onClick={() => setConfirmAction('cancel')}
                  className="rounded-md border border-red-300 bg-white px-3.5 py-2 text-sm font-medium text-red-700 hover:bg-red-50 cursor-pointer"
                >
                  Cancel Visit
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Complete Visit Details */}
      <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
        <h3 className="text-base font-semibold text-slate-900">Non-AMC Visit Details</h3>
        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Visit Number
            </dt>
            <dd className="mt-1 font-semibold text-slate-900">{visit.visit_code}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Visit Type</dt>
            <dd className="mt-1 text-slate-900">{formatNonAmcVisitType(visit.visit_type)}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Scheduled Date &amp; Time
            </dt>
            <dd className="mt-1 text-slate-900">
              {formatIndianDate(visit.scheduled_date)}
              {visit.scheduled_time ? ` · ${visit.scheduled_time}` : ''}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Assigned Worker
            </dt>
            <dd className="mt-1 text-slate-900">
              {worker ? (
                <Link to={`/admin/workers/${worker.id}`} className="font-medium underline">
                  {formatWorkerDisplayName(worker)}
                </Link>
              ) : (
                <span className="text-amber-700 font-medium">Unassigned</span>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Workflow Status
            </dt>
            <dd className="mt-1">
              <StatusBadge status={visit.status} />
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Priority</dt>
            <dd className="mt-1 font-semibold text-red-700">
              {isAmcBreakdown
                ? visit.priority === 'urgent'
                  ? 'URGENT — AMC-BREAKDOWN'
                  : `${visit.priority.toUpperCase()} — AMC-BREAKDOWN`
                : formatNonAmcPriorityLabel(visit.priority)}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Actual Start Time
            </dt>
            <dd className="mt-1 text-slate-900">{formatTimestampIST(visit.started_at)}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Actual Completion Time
            </dt>
            <dd className="mt-1 text-slate-900">{formatTimestampIST(visit.completed_at)}</dd>
          </div>
          <div className="sm:col-span-2 lg:col-span-4">
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Complaint Description
            </dt>
            <dd className="mt-1 text-slate-900 whitespace-pre-wrap">
              {visit.complaint_description || '—'}
            </dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Site Address
            </dt>
            <dd className="mt-1 text-slate-900">{visit.site_address || '—'}</dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Admin Remarks
            </dt>
            <dd className="mt-1 text-slate-900">{visit.admin_remarks || '—'}</dd>
          </div>
        </dl>
      </section>

      {/* Customer, Generator & Optional Links */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="rounded-lg border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-base font-semibold text-slate-900">Customer Details</h3>
            {customer && (
              <Link
                to={`/admin/customers/${customer.id}`}
                className="text-xs font-medium text-slate-700 underline"
              >
                View Profile
              </Link>
            )}
          </div>
          {customer ? (
            <dl className="space-y-2 text-sm">
              <div>
                <dt className="text-xs text-slate-500">Customer Name</dt>
                <dd className="font-medium text-slate-900">{customer.name}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Contact Person</dt>
                <dd className="text-slate-800">{customer.contact_person || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Phone</dt>
                <dd className="text-slate-800">{customer.phone || '—'}</dd>
              </div>
              {customer.email && (
                <div>
                  <dt className="text-xs text-slate-500">Email</dt>
                  <dd className="text-slate-800">{customer.email}</dd>
                </div>
              )}
              <div>
                <dt className="text-xs text-slate-500">Customer Address</dt>
                <dd className="text-slate-800">{customerAddress || '—'}</dd>
              </div>
            </dl>
          ) : (
            <p className="text-sm text-slate-500">Customer unavailable.</p>
          )}
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-6">
          <h3 className="text-base font-semibold text-slate-900 mb-3">Generator Details</h3>
          {generator ? (
            <dl className="space-y-2 text-sm">
              <div>
                <dt className="text-xs text-slate-500">Make / Model</dt>
                <dd className="font-medium text-slate-900">
                  {[generator.manufacturer, generator.model].filter(Boolean).join(' ') || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Capacity (kVA)</dt>
                <dd className="text-slate-800">
                  {generator.kva !== null ? `${generator.kva} kVA` : '—'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Serial Number</dt>
                <dd className="text-slate-800">{generator.serial_number || '—'}</dd>
              </div>
            </dl>
          ) : (
            <p className="text-sm text-slate-500">No generator selected for this visit.</p>
          )}
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-6">
          <h3 className="text-base font-semibold text-slate-900 mb-3">Optional References</h3>
          <dl className="space-y-2 text-sm">
            <div>
              <dt className="text-xs text-slate-500">Linked Quotation</dt>
              <dd className="text-slate-800">
                {quotation ? (
                  <Link
                    to={`/admin/quotations/${quotation.id}`}
                    className="font-medium text-[#02379F] hover:underline"
                  >
                    {quotation.quotation_no} (v{quotation.version})
                  </Link>
                ) : (
                  'None'
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Linked Repair Invoice</dt>
              <dd className="text-slate-800">
                {invoice ? (
                  <Link
                    to={`/admin/repair-invoices/${invoice.id}`}
                    className="font-medium text-[#02379F] hover:underline"
                  >
                    {invoice.invoice_no || 'Draft Invoice'}
                  </Link>
                ) : (
                  'None'
                )}
              </dd>
            </div>
          </dl>
        </section>
      </div>

      {/* Submitted FSR / Check Sheet */}
      <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              {isAmcBreakdown
                ? 'Breakdown Field Service Report (Field Service Job Card)'
                : 'Field Service Report (FSR) / DG PM Check Sheet'}
            </h3>
            {report && (
              <p className="text-xs text-slate-500">
                FSR Number: <strong className="text-slate-900">{report.fsr_no}</strong> · Submitted{' '}
                {formatTimestampIST(report.submitted_at)}
              </p>
            )}
          </div>
          {report && (parsedCheckSheet || parsedBreakdownFsr) && (
            <Link
              to={`/admin/non-amc-visits/${visit.id}/pdf`}
              className="rounded-md bg-slate-900 px-3.5 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
            >
              {parsedBreakdownFsr ? 'Preview / Download Breakdown FSR PDF' : 'Preview / Download FSR PDF'}
            </Link>
          )}
        </div>

        {!report ? (
          <p className="text-sm text-slate-500">
            No FSR / Check Sheet has been submitted by the technician yet.
          </p>
        ) : (
          <div className="space-y-4">
            <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 rounded-md border border-slate-200 bg-slate-50 p-3.5 text-sm">
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  FSR Number
                </dt>
                <dd className="mt-1 font-semibold text-slate-900">{report.fsr_no}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Customer Acknowledgement
                </dt>
                <dd className="mt-1 text-slate-900">
                  {parsedBreakdownFsr?.customerRepName ||
                    parsedCheckSheet?.customerRepName ||
                    report.customer_ack_name ||
                    '—'}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Technician Remarks
                </dt>
                <dd className="mt-1 text-slate-900 whitespace-pre-wrap">
                  {report.remarks || '—'}
                </dd>
              </div>
            </dl>

            {parsedBreakdownFsr ? (
              <AmcBreakdownFsrForm
                value={parsedBreakdownFsr}
                company={company}
                onChange={() => {}}
                readOnly
              />
            ) : parsedCheckSheet ? (
              <DgPmCheckSheetForm value={parsedCheckSheet} onChange={() => {}} readOnly />
            ) : null}
          </div>
        )}
      </section>

      {editOpen && (
        <NonAmcVisitFormModal
          visit={visit}
          onClose={() => setEditOpen(false)}
          onSaved={(_saved, message) => {
            setEditOpen(false)
            emitNonAmcVisitsUpdated()
            showToast(message, 'success')
            void fetchDetails()
          }}
        />
      )}

      <ReassignNonAmcWorkerModal
        open={reassignOpen}
        visit={visit}
        customerName={customer?.name || 'Customer'}
        onCancel={() => setReassignOpen(false)}
        onReassigned={(workerName) => {
          setReassignOpen(false)
          showToast(`Non-AMC Visit ${visit.visit_code} reassigned to ${workerName}.`, 'success')
          void fetchDetails()
        }}
      />

      {confirmAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white shadow-lg p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">
              {confirmAction === 'complete'
                ? `Approve & Complete ${visit.visit_code}?`
                : `Cancel Non-AMC Visit ${visit.visit_code}?`}
            </h3>
            <p className="text-sm text-slate-600">
              {confirmAction === 'complete'
                ? report
                  ? `Confirming will mark ${visit.visit_code} (FSR ${report.fsr_no}) as Completed, record the completion timestamp, and remove it from active urgent queues on both Admin and Worker dashboards.`
                  : `No technician FSR is attached yet. Confirm marking ${visit.visit_code} as Completed anyway?`
                : `This will cancel ${visit.visit_code} and remove it from active urgent queues.`}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={updatingStatus}
                onClick={() => setConfirmAction(null)}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={updatingStatus}
                onClick={() =>
                  void updateVisitStatus(confirmAction === 'complete' ? 'completed' : 'cancelled')
                }
                className={
                  confirmAction === 'complete'
                    ? 'rounded-md bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 cursor-pointer'
                    : 'rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 cursor-pointer'
                }
              >
                {updatingStatus
                  ? 'Updating...'
                  : confirmAction === 'complete'
                    ? 'Confirm Complete'
                    : 'Confirm Cancel'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
