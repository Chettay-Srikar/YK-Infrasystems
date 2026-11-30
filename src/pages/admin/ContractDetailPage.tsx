import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import type {
  AmcContractView,
  Customer,
  Generator,
  Profile,
  VisitView,
} from '../../types/database'
import { ContractFormModal } from '../../components/ContractFormModal'
import { StatusBadge } from '../../components/StatusBadge'

export function ContractDetailPage() {
  const { id } = useParams<{ id: string }>()

  const [contract, setContract] = useState<AmcContractView | null>(null)
  const [customer, setCustomer] = useState<Customer | null>(null)
  const [generator, setGenerator] = useState<Generator | null>(null)
  const [workers, setWorkers] = useState<Profile[]>([])
  const [visits, setVisits] = useState<VisitView[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [editOpen, setEditOpen] = useState(false)
  const [confirmGenerateOpen, setConfirmGenerateOpen] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [actionSuccess, setActionSuccess] = useState<string | null>(null)

  const fetchContractDetails = useCallback(async () => {
    if (!id) {
      setError('Invalid contract ID.')
      setLoading(false)
      return
    }

    setLoading(true)
    setError(null)

    const { data: contractData, error: contractError } = await supabase
      .from('v_contracts')
      .select('*')
      .eq('id', id)
      .maybeSingle()

    if (contractError) {
      setError(contractError.message)
      setContract(null)
      setLoading(false)
      return
    }

    if (!contractData) {
      setError('Contract not found.')
      setContract(null)
      setLoading(false)
      return
    }

    const c = contractData as AmcContractView
    setContract(c)

    const [custRes, genRes, visitsRes, workersRes] = await Promise.all([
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
      supabase
        .from('v_visits')
        .select('*')
        .eq('contract_id', c.id)
        .order('visit_no', { ascending: true }),
      supabase.from('profiles').select('id, full_name, phone, role, is_active'),
    ])

    if (custRes.error || genRes.error || visitsRes.error || workersRes.error) {
      setError(
        custRes.error?.message ||
          genRes.error?.message ||
          visitsRes.error?.message ||
          workersRes.error?.message ||
          'Failed to load related contract details.'
      )
    } else {
      setCustomer((custRes.data as Customer | null) ?? null)
      setGenerator((genRes.data as Generator | null) ?? null)
      setVisits((visitsRes.data ?? []) as VisitView[])
      setWorkers((workersRes.data ?? []) as Profile[])
    }

    setLoading(false)
  }, [id])

  useEffect(() => {
    void fetchContractDetails()
  }, [fetchContractDetails])

  const workerMap = useMemo(() => {
    const map = new Map<string, Profile>()
    for (const w of workers) map.set(w.id, w)
    return map
  }, [workers])

  const visitStats = useMemo(() => {
    const total = visits.length
    const completed = visits.filter((v) => v.effective_status === 'completed').length
    const overdue = visits.filter((v) => v.effective_status === 'overdue').length
    const pending = visits.filter(
      (v) => v.effective_status !== 'completed' && v.effective_status !== 'overdue'
    ).length
    return { total, completed, pending, overdue }
  }, [visits])

  async function handleConfirmGenerateVisits() {
    if (!contract || generating) return
    setGenerating(true)
    setActionError(null)
    setActionSuccess(null)

    const { data, error: rpcError } = await supabase.rpc('generate_visits', {
      p_contract: contract.id,
    })

    setGenerating(false)
    setConfirmGenerateOpen(false)

    if (rpcError) {
      const msg = rpcError.message.toLowerCase()
      if (msg.includes('visits already generated')) {
        setActionError('Visits have already been generated for this contract.')
      } else if (msg.includes('admin only')) {
        setActionError('Only administrators can generate visits.')
      } else {
        setActionError(rpcError.message || 'Failed to generate visits.')
      }
      return
    }

    const count = typeof data === 'number' ? data : contract.visits_count
    setActionSuccess(`Successfully generated ${count} scheduled maintenance visits.`)
    void fetchContractDetails()
  }

  if (loading) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
        <p className="text-sm text-slate-600">Loading contract details...</p>
      </div>
    )
  }

  if (error || !contract) {
    return (
      <div className="space-y-4">
        <Link to="/admin/contracts" className="text-sm text-slate-600 hover:text-slate-900">
          ← Back to AMC Contracts
        </Link>
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 flex items-center justify-between gap-4">
          <p className="text-sm text-red-700">{error || 'Contract not found.'}</p>
          <button
            type="button"
            onClick={() => void fetchContractDetails()}
            className="rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      </div>
    )
  }

  const defaultWorker = contract.default_worker_id
    ? workerMap.get(contract.default_worker_id)
    : null
  const termsList = Array.isArray(contract.terms)
    ? contract.terms.map((t) => String(t)).filter((t) => t.trim().length > 0)
    : []
  const visitsAlreadyGenerated = visits.length > 0

  return (
    <div className="space-y-6">
      <div>
        <Link to="/admin/contracts" className="text-sm text-slate-600 hover:text-slate-900">
          ← Back to AMC Contracts
        </Link>
        <div className="mt-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-3">
            <h2 className="text-xl font-semibold text-slate-900">{contract.contract_no}</h2>
            <StatusBadge status={contract.effective_status} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={visitsAlreadyGenerated || generating}
              onClick={() => {
                setActionError(null)
                setActionSuccess(null)
                setConfirmGenerateOpen(true)
              }}
              className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {visitsAlreadyGenerated ? 'Visits Generated' : 'Generate Visits'}
            </button>
            <button
              type="button"
              onClick={() => {
                setActionError(null)
                setActionSuccess(null)
                setEditOpen(true)
              }}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Edit Contract
            </button>
          </div>
        </div>
      </div>

      {actionSuccess && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          {actionSuccess}
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700"
        >
          {actionError}
        </div>
      )}

      {/* Contract Information */}
      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <h3 className="text-base font-semibold text-slate-900 mb-4">Contract Information</h3>
        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Contract No
            </dt>
            <dd className="mt-1 font-medium text-slate-900">{contract.contract_no}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Effective Status
            </dt>
            <dd className="mt-1">
              <StatusBadge status={contract.effective_status} />
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Start Date
            </dt>
            <dd className="mt-1 text-slate-900">{contract.start_date}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              End Date
            </dt>
            <dd className="mt-1 text-slate-900">{contract.end_date}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Planned Visits
            </dt>
            <dd className="mt-1 text-slate-900">{contract.visits_count}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Next Visit Date
            </dt>
            <dd className="mt-1 text-slate-900">{contract.next_visit_date || '—'}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Contract Amount
            </dt>
            <dd className="mt-1 font-medium text-slate-900">
              {Number(contract.amount).toLocaleString('en-IN', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Default Worker
            </dt>
            <dd className="mt-1 text-slate-900">
              {defaultWorker ? defaultWorker.full_name || defaultWorker.phone || '—' : 'Unassigned'}
            </dd>
          </div>
        </dl>

        {termsList.length > 0 && (
          <div className="mt-5 pt-4 border-t border-slate-200">
            <h4 className="text-xs font-medium uppercase tracking-wide text-slate-500 mb-2">
              Terms
            </h4>
            <ul className="list-disc pl-5 space-y-1 text-sm text-slate-700">
              {termsList.map((term, idx) => (
                <li key={idx}>{term}</li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Customer & Generator Details */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-lg border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold text-slate-900">Customer</h3>
            {customer && (
              <Link
                to={`/admin/customers/${customer.id}`}
                className="text-sm font-medium text-slate-700 hover:text-slate-900 underline"
              >
                View Profile
              </Link>
            )}
          </div>
          {customer ? (
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Name</dt>
                <dd className="mt-1 font-medium text-slate-900">{customer.name}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Contact Person
                </dt>
                <dd className="mt-1 text-slate-900">{customer.contact_person || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Phone</dt>
                <dd className="mt-1 text-slate-900">{customer.phone || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Site Location
                </dt>
                <dd className="mt-1 text-slate-900">{customer.site_location || '—'}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Address
                </dt>
                <dd className="mt-1 text-slate-900">
                  {[customer.address, customer.state, customer.pincode].filter(Boolean).join(', ') ||
                    '—'}
                </dd>
              </div>
            </dl>
          ) : (
            <p className="text-sm text-slate-500">Customer details unavailable.</p>
          )}
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-6">
          <h3 className="text-base font-semibold text-slate-900 mb-4">Generator</h3>
          {generator ? (
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Manufacturer
                </dt>
                <dd className="mt-1 font-medium text-slate-900">{generator.manufacturer || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Model</dt>
                <dd className="mt-1 text-slate-900">{generator.model || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">kVA</dt>
                <dd className="mt-1 text-slate-900">
                  {generator.kva !== null && generator.kva !== undefined ? generator.kva : '—'}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Serial Number
                </dt>
                <dd className="mt-1 text-slate-900">{generator.serial_number || '—'}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Installation Date
                </dt>
                <dd className="mt-1 text-slate-900">{generator.installation_date || '—'}</dd>
              </div>
            </dl>
          ) : (
            <p className="text-sm text-slate-500">Generator details unavailable.</p>
          )}
        </section>
      </div>

      {/* Visit Summary */}
      <section className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Total Scheduled Visits
            </p>
            <p className="mt-1 text-2xl font-semibold text-slate-900">{visitStats.total}</p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Completed</p>
            <p className="mt-1 text-2xl font-semibold text-emerald-700">{visitStats.completed}</p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Pending</p>
            <p className="mt-1 text-2xl font-semibold text-slate-900">{visitStats.pending}</p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Overdue</p>
            <p className="mt-1 text-2xl font-semibold text-red-700">{visitStats.overdue}</p>
          </div>
        </div>

        {/* Visits List for this Contract */}
        <div className="rounded-lg border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
            <h3 className="text-base font-semibold text-slate-900">Scheduled Visits</h3>
            {!visitsAlreadyGenerated && (
              <button
                type="button"
                disabled={generating}
                onClick={() => {
                  setActionError(null)
                  setActionSuccess(null)
                  setConfirmGenerateOpen(true)
                }}
                className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                Generate Visits
              </button>
            )}
          </div>

          {visits.length === 0 ? (
            <div className="p-6 text-center">
              <p className="text-sm text-slate-600">
                No visits have been generated for this contract yet.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Visit #</th>
                    <th className="px-4 py-3">Scheduled Date</th>
                    <th className="px-4 py-3">Assigned Worker</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {visits.map((visit) => {
                    const worker = visit.worker_id ? workerMap.get(visit.worker_id) : null
                    return (
                      <tr key={visit.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-medium text-slate-900">
                          Visit #{visit.visit_no}
                        </td>
                        <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                          {visit.scheduled_date}
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {worker ? worker.full_name || worker.phone || '—' : 'Unassigned'}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <StatusBadge status={visit.effective_status} />
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <Link
                            to={`/admin/visits/${visit.id}`}
                            className="text-slate-700 hover:text-slate-900 font-medium"
                          >
                            View
                          </Link>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* Generate Visits Confirmation Dialog */}
      {confirmGenerateOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-lg bg-white border border-slate-200 shadow-lg p-6 space-y-4">
            <h3 className="text-lg font-semibold text-slate-900">Generate Maintenance Visits</h3>
            <p className="text-sm text-slate-600">
              Scheduled maintenance visits will be generated automatically for this contract using
              the database schedule function.
            </p>
            <div className="rounded-md bg-slate-50 border border-slate-200 p-3 text-sm space-y-1">
              <p>
                <span className="font-medium text-slate-700">Contract:</span> {contract.contract_no}
              </p>
              <p>
                <span className="font-medium text-slate-700">Period:</span> {contract.start_date} to{' '}
                {contract.end_date}
              </p>
              <p>
                <span className="font-medium text-slate-700">Visits to generate:</span>{' '}
                {contract.visits_count}
              </p>
              <p>
                <span className="font-medium text-slate-700">Default Worker:</span>{' '}
                {defaultWorker ? defaultWorker.full_name || defaultWorker.phone : 'Unassigned'}
              </p>
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={generating}
                onClick={() => setConfirmGenerateOpen(false)}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={generating}
                onClick={() => void handleConfirmGenerateVisits()}
                className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                {generating ? 'Generating...' : 'Confirm & Generate'}
              </button>
            </div>
          </div>
        </div>
      )}

      {editOpen && (
        <ContractFormModal
          contract={contract}
          onClose={() => setEditOpen(false)}
          onSaved={() => {
            setEditOpen(false)
            setActionSuccess('Contract updated successfully.')
            void fetchContractDetails()
          }}
        />
      )}
    </div>
  )
}
