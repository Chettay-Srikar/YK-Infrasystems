import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import type {
  AmcContractView,
  Customer,
  Generator,
  Profile,
  VisitReport,
  VisitView,
} from '../../types/database'
import { StatusBadge } from '../../components/StatusBadge'

function formatTimestamp(ts: string | null): string {
  if (!ts) return '—'
  const date = new Date(ts)
  if (Number.isNaN(date.getTime())) return ts
  return date.toLocaleString('en-IN')
}

export function VisitDetailPage() {
  const { id } = useParams<{ id: string }>()

  const [visit, setVisit] = useState<VisitView | null>(null)
  const [contract, setContract] = useState<AmcContractView | null>(null)
  const [customer, setCustomer] = useState<Customer | null>(null)
  const [generator, setGenerator] = useState<Generator | null>(null)
  const [worker, setWorker] = useState<Profile | null>(null)
  const [report, setReport] = useState<VisitReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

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

    const [contractRes, reportRes, workerRes] = await Promise.all([
      supabase.from('v_contracts').select('*').eq('id', v.contract_id).maybeSingle(),
      supabase.from('visit_reports').select('*').eq('visit_id', v.id).maybeSingle(),
      v.worker_id
        ? supabase
            .from('profiles')
            .select('id, full_name, phone, role, is_active')
            .eq('id', v.worker_id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ])

    if (contractRes.error || reportRes.error || workerRes.error) {
      setError(
        contractRes.error?.message ||
          reportRes.error?.message ||
          workerRes.error?.message ||
          'Failed to load related visit details.'
      )
      setLoading(false)
      return
    }

    const c = (contractRes.data as AmcContractView | null) ?? null
    setContract(c)
    setReport((reportRes.data as VisitReport | null) ?? null)
    setWorker((workerRes.data as Profile | null) ?? null)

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
              {worker ? worker.full_name || worker.phone || '—' : 'Unassigned'}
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
            <dd className="mt-1 text-slate-900">{formatTimestamp(visit.started_at)}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Completed At
            </dt>
            <dd className="mt-1 text-slate-900">{formatTimestamp(visit.completed_at)}</dd>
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
                <dd className="mt-1 text-slate-900">{formatTimestamp(report.submitted_at)}</dd>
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
    </div>
  )
}
