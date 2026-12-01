import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import type {
  AmcContractView,
  Customer,
  Generator,
  Profile,
  RepairInvoice,
  VisitReport,
  VisitStatus,
  VisitView,
} from '../../types/database'
import { StatusBadge } from '../../components/StatusBadge'
import { formatIndianDate, formatTimestampIST } from '../../lib/date'
import { formatINR } from '../../lib/currency'
import { createWorkerVisitNotification } from '../../lib/notifications'

export function VisitDetailPage() {
  const { id } = useParams<{ id: string }>()

  const [visit, setVisit] = useState<VisitView | null>(null)
  const [contract, setContract] = useState<AmcContractView | null>(null)
  const [customer, setCustomer] = useState<Customer | null>(null)
  const [generator, setGenerator] = useState<Generator | null>(null)
  const [worker, setWorker] = useState<Profile | null>(null)
  const [activeWorkers, setActiveWorkers] = useState<Profile[]>([])
  const [report, setReport] = useState<VisitReport | null>(null)
  const [linkedInvoices, setLinkedInvoices] = useState<RepairInvoice[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [selectedWorkerId, setSelectedWorkerId] = useState('')
  const [assigning, setAssigning] = useState(false)
  const [assignError, setAssignError] = useState<string | null>(null)
  const [assignSuccess, setAssignSuccess] = useState<string | null>(null)

  const fetchVisitDetails = useCallback(async () => {
    if (!id) {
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
      .maybeSingle()

    if (visitError) {
      setError(visitError.message)
      setVisit(null)
      setLoading(false)
      return
    }

    if (!visitData) {
      setError('Visit not found.')
      setVisit(null)
      setLoading(false)
      return
    }

    const v = visitData as VisitView
    setVisit(v)
    setSelectedWorkerId(v.worker_id ?? '')

    const [contractRes, reportRes, workerRes, activeWorkersRes, invoicesRes] = await Promise.all([
      supabase.from('v_contracts').select('*').eq('id', v.contract_id).maybeSingle(),
      supabase.from('visit_reports').select('*').eq('visit_id', v.id).maybeSingle(),
      v.worker_id
        ? supabase
            .from('profiles')
            .select('id, full_name, phone, role, is_active')
            .eq('id', v.worker_id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      supabase
        .from('profiles')
        .select('id, full_name, phone, role, is_active')
        .eq('role', 'worker')
        .eq('is_active', true)
        .order('full_name', { ascending: true }),
      supabase
        .from('repair_invoices')
        .select('*')
        .eq('visit_id', v.id)
        .order('created_at', { ascending: false }),
    ])

    if (contractRes.error || reportRes.error || workerRes.error || activeWorkersRes.error) {
      setError(
        contractRes.error?.message ||
          reportRes.error?.message ||
          workerRes.error?.message ||
          activeWorkersRes.error?.message ||
          'Failed to load related visit details.'
      )
      setLoading(false)
      return
    }

    const c = (contractRes.data as AmcContractView | null) ?? null
    setContract(c)
    setReport((reportRes.data as VisitReport | null) ?? null)
    setWorker((workerRes.data as Profile | null) ?? null)
    setActiveWorkers((activeWorkersRes.data ?? []) as Profile[])
    setLinkedInvoices((invoicesRes.data ?? []) as RepairInvoice[])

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

      if (custRes.error || genRes.error) {
        setError(custRes.error?.message || genRes.error?.message || 'Failed to load asset details.')
      } else {
        setCustomer((custRes.data as Customer | null) ?? null)
        setGenerator((genRes.data as Generator | null) ?? null)
      }
    }

    setLoading(false)
  }, [id])

  useEffect(() => {
    void fetchVisitDetails()
  }, [fetchVisitDetails])

  async function handleAssignWorker(e: FormEvent) {
    e.preventDefault()
    if (!visit || visit.status === 'completed') return

    setAssignError(null)
    setAssignSuccess(null)

    const nextWorkerId = selectedWorkerId || null
    if (nextWorkerId === visit.worker_id) {
      return
    }

    const payload: { worker_id: string | null; status?: VisitStatus } = {
      worker_id: nextWorkerId,
    }

    if (nextWorkerId && visit.status === 'scheduled') {
      payload.status = 'assigned'
    } else if (!nextWorkerId && visit.status === 'assigned') {
      payload.status = 'scheduled'
    }

    setAssigning(true)

    const { error: updateError } = await supabase
      .from('visits')
      .update(payload)
      .eq('id', visit.id)

    setAssigning(false)

    if (updateError) {
      setAssignError(
        updateError.code === '42501'
          ? 'You do not have permission to assign workers to visits.'
          : updateError.message || 'Failed to update worker assignment.'
      )
      return
    }

    // Notify newly assigned worker (and previously assigned worker if reassigned)
    const custLabel = customer?.name || 'Customer'
    const contractLabel = contract?.contract_no || 'AMC'
    if (nextWorkerId) {
      await createWorkerVisitNotification({
        workerId: nextWorkerId,
        type: 'visit_assigned',
        title: `New Visit Assigned: ${custLabel}`,
        body: `${contractLabel} · Visit #${visit.visit_no} scheduled for ${formatIndianDate(visit.scheduled_date)}.`,
        visitId: visit.id,
      })
    }
    if (visit.worker_id && visit.worker_id !== nextWorkerId) {
      await createWorkerVisitNotification({
        workerId: visit.worker_id,
        type: 'visit_reassigned',
        title: `Visit Reassigned: ${custLabel}`,
        body: `${contractLabel} · Visit #${visit.visit_no} (${formatIndianDate(visit.scheduled_date)}) has been reassigned.`,
        visitId: visit.id,
      })
    }

    setAssignSuccess(nextWorkerId ? 'Worker assigned successfully.' : 'Worker unassigned.')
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
        <Link to="/admin/visits" className="text-sm text-slate-600 hover:text-slate-900">
          ← Back to Visits
        </Link>
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 flex items-center justify-between gap-4">
          <p className="text-sm text-red-700">{error || 'Visit not found.'}</p>
          <button
            type="button"
            onClick={() => void fetchVisitDetails()}
            className="rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      </div>
    )
  }

  const activities =
    report && Array.isArray(report.activities)
      ? report.activities.map((item) =>
          typeof item === 'string' ? item : JSON.stringify(item)
        )
      : []

  const assignmentUnchanged = (selectedWorkerId || null) === visit.worker_id

  return (
    <div className="space-y-6">
      <div>
        <Link to="/admin/visits" className="text-sm text-slate-600 hover:text-slate-900">
          ← Back to Visits
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h2 className="text-xl font-semibold text-slate-900">
            {contract ? `${contract.contract_no} — Visit #${visit.visit_no}` : `Visit #${visit.visit_no}`}
          </h2>
          <StatusBadge status={visit.effective_status} />
        </div>
      </div>

      {/* Visit Information */}
      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <h3 className="text-base font-semibold text-slate-900 mb-4">Visit Information</h3>
        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Visit #</dt>
            <dd className="mt-1 font-medium text-slate-900">Visit #{visit.visit_no}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Scheduled Date
            </dt>
            <dd className="mt-1 text-slate-900">{visit.scheduled_date}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Effective Status
            </dt>
            <dd className="mt-1">
              <StatusBadge status={visit.effective_status} />
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Assigned Worker
            </dt>
            <dd className="mt-1 text-slate-900">
              {worker ? (
                <Link
                  to={`/admin/workers/${worker.id}`}
                  className="underline decoration-slate-300 hover:decoration-slate-900"
                >
                  {worker.full_name || worker.phone || '—'}
                </Link>
              ) : (
                'Unassigned'
              )}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Rescheduled From
            </dt>
            <dd className="mt-1 text-slate-900">{visit.rescheduled_from || '—'}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Started At
            </dt>
            <dd className="mt-1 text-slate-900">{formatTimestampIST(visit.started_at)}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Completed At
            </dt>
            <dd className="mt-1 text-slate-900">{formatTimestampIST(visit.completed_at)}</dd>
          </div>
          {visit.pending_reason && (
            <div className="sm:col-span-2 lg:col-span-4">
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Pending Reason
              </dt>
              <dd className="mt-1 text-slate-900">{visit.pending_reason}</dd>
            </div>
          )}
        </dl>
      </section>

      {/* Admin Worker Assignment */}
      <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Worker Assignment</h3>
          <p className="text-xs text-slate-500">
            Assign or reassign an active technician to this maintenance visit
          </p>
        </div>

        {assignSuccess && (
          <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-sm text-emerald-800">
            {assignSuccess}
          </div>
        )}

        {assignError && (
          <div
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2 text-sm text-red-700"
          >
            {assignError}
          </div>
        )}

        {visit.status === 'completed' ? (
          <p className="text-sm text-slate-600">
            This visit is already completed and cannot be reassigned.
          </p>
        ) : (
          <form onSubmit={handleAssignWorker} className="flex flex-col sm:flex-row gap-3 sm:items-end">
            <div className="flex-1 max-w-md">
              <label
                htmlFor="assign_worker"
                className="block text-xs font-medium uppercase tracking-wide text-slate-500 mb-1"
              >
                Active Worker
              </label>
              <select
                id="assign_worker"
                value={selectedWorkerId}
                onChange={(e) => {
                  setSelectedWorkerId(e.target.value)
                  setAssignSuccess(null)
                  setAssignError(null)
                }}
                disabled={assigning}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              >
                <option value="">Unassigned</option>
                {worker && !worker.is_active && (
                  <option value={worker.id}>
                    {worker.full_name || worker.phone || worker.id} (Inactive)
                  </option>
                )}
                {activeWorkers.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.full_name || w.phone || w.id}
                    {w.phone ? ` (${w.phone})` : ''}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              disabled={assigning || assignmentUnchanged}
              className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {assigning ? 'Saving...' : visit.worker_id ? 'Update Assignment' : 'Assign Worker'}
            </button>
          </form>
        )}
      </section>

      {/* Customer, Generator, Contract */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="rounded-lg border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-base font-semibold text-slate-900">Customer</h3>
            {customer && (
              <Link
                to={`/admin/customers/${customer.id}`}
                className="text-xs font-medium text-slate-700 hover:text-slate-900 underline"
              >
                View Profile
              </Link>
            )}
          </div>
          {customer ? (
            <dl className="space-y-2 text-sm">
              <div>
                <dt className="text-xs text-slate-500">Name</dt>
                <dd className="font-medium text-slate-900">{customer.name}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Site Location</dt>
                <dd className="text-slate-800">{customer.site_location || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Phone</dt>
                <dd className="text-slate-800">{customer.phone || '—'}</dd>
              </div>
            </dl>
          ) : (
            <p className="text-sm text-slate-500">Customer details unavailable.</p>
          )}
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-6">
          <h3 className="text-base font-semibold text-slate-900 mb-3">Generator</h3>
          {generator ? (
            <dl className="space-y-2 text-sm">
              <div>
                <dt className="text-xs text-slate-500">Manufacturer / Model</dt>
                <dd className="font-medium text-slate-900">
                  {[generator.manufacturer, generator.model].filter(Boolean).join(' ') || '—'}
                </dd>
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
            </dl>
          ) : (
            <p className="text-sm text-slate-500">Generator details unavailable.</p>
          )}
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-base font-semibold text-slate-900">AMC Contract</h3>
            {contract && (
              <Link
                to={`/admin/contracts/${contract.id}`}
                className="text-xs font-medium text-slate-700 hover:text-slate-900 underline"
              >
                View Contract
              </Link>
            )}
          </div>
          {contract ? (
            <dl className="space-y-2 text-sm">
              <div>
                <dt className="text-xs text-slate-500">Contract No</dt>
                <dd className="font-medium text-slate-900">{contract.contract_no}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Period</dt>
                <dd className="text-slate-800">
                  {contract.start_date} to {contract.end_date}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Contract Status</dt>
                <dd className="mt-0.5">
                  <StatusBadge status={contract.effective_status} />
                </dd>
              </div>
            </dl>
          ) : (
            <p className="text-sm text-slate-500">Contract details unavailable.</p>
          )}
        </section>
      </div>

      {/* Existing Visit Report (Read-Only) */}
      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <h3 className="text-base font-semibold text-slate-900 mb-4">Visit Report</h3>
        {!report ? (
          <p className="text-sm text-slate-500">No visit report has been submitted for this visit yet.</p>
        ) : (
          <div className="space-y-4 text-sm">
            <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Submitted At
                </dt>
                <dd className="mt-1 text-slate-900">{formatTimestampIST(report.submitted_at)}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Customer Acknowledgement
                </dt>
                <dd className="mt-1 text-slate-900">{report.customer_ack_name || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Attached Photos
                </dt>
                <dd className="mt-1 text-slate-900">{report.photo_paths?.length ?? 0}</dd>
              </div>
            </dl>

            <div>
              <h4 className="text-xs font-medium uppercase tracking-wide text-slate-500 mb-1">
                Remarks
              </h4>
              <p className="text-slate-800 whitespace-pre-wrap">{report.remarks || '—'}</p>
            </div>

            {activities.length > 0 && (
              <div>
                <h4 className="text-xs font-medium uppercase tracking-wide text-slate-500 mb-1">
                  Activities
                </h4>
                <ul className="list-disc pl-5 space-y-1 text-slate-800">
                  {activities.map((act, idx) => (
                    <li key={idx}>{act}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Linked Repair Invoices */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h3 className="text-base font-semibold text-slate-900">Repair Invoices</h3>
          <Link
            to={`/admin/repair-invoices/new?visitId=${visit.id}`}
            className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
          >
            Create Repair Invoice
          </Link>
        </div>
        {linkedInvoices.length === 0 ? (
          <div className="p-6 text-center">
            <p className="text-sm text-slate-500">No repair invoices linked to this visit yet.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Invoice No</th>
                  <th className="px-4 py-3">Total (INR)</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {linkedInvoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-900">
                      <Link
                        to={`/admin/repair-invoices/${inv.id}`}
                        className="underline decoration-slate-300 hover:decoration-slate-900"
                      >
                        {inv.invoice_no || 'Pending No.'}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-slate-900">₹ {formatINR(inv.total)}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={inv.status} />
                    </td>
                    <td className="px-4 py-3 text-right space-x-3">
                      <Link
                        to={`/admin/repair-invoices/${inv.id}`}
                        className="text-slate-700 hover:text-slate-900 font-medium"
                      >
                        View
                      </Link>
                      <Link
                        to={`/admin/repair-invoices/${inv.id}/pdf`}
                        className="text-slate-700 hover:text-slate-900 font-medium"
                      >
                        PDF
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
