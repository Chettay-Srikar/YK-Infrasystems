import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { formatINR } from '../../lib/currency'
import { formatIndianDate } from '../../lib/date'
import { createWorkerVisitNotification } from '../../lib/notifications'
import { computeScheduledVisitDates } from '../../lib/visitSchedule'
import type {
  AmcContractView,
  Customer,
  Generator,
  Profile,
  Quotation,
  VisitView,
} from '../../types/database'
import { ContractFormModal } from '../../components/ContractFormModal'
import { RenewContractModal } from '../../components/amc/RenewContractModal'
import { RenewalComparisonCard } from '../../components/amc/RenewalComparisonCard'
import { ContractTimeline } from '../../components/amc/ContractTimeline'
import { StatusBadge } from '../../components/StatusBadge'
import { ConfirmDeleteModal } from '../../components/ConfirmDeleteModal'
import { DeleteActionButton } from '../../components/DeleteActionButton'
import {
  AdminVisitStatusModal,
  type AdminVisitStatusMode,
} from '../../components/AdminVisitStatusModal'
import { VisitStatusToggle } from '../../components/VisitStatusToggle'
import { extractNotCompletedReason, isNotCompletedVisit } from '../../lib/adminVisitStatus'
import {
  deleteContractSafely,
  deleteVisitSafely,
  getContractDeleteRestriction,
  getVisitDeleteRestriction,
} from '../../lib/safeDelete'
import { useToast } from '../../context/ToastContext'

function parseTerms(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  return raw.map((t) => String(t).trim()).filter((t) => t.length > 0)
}

export function ContractDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { showToast } = useToast()

  const [contract, setContract] = useState<AmcContractView | null>(null)
  const [parentContract, setParentContract] = useState<AmcContractView | null>(null)
  const [childContract, setChildContract] = useState<AmcContractView | null>(null)
  const [linkedQuotation, setLinkedQuotation] = useState<Quotation | null>(null)
  const [customer, setCustomer] = useState<Customer | null>(null)
  const [generator, setGenerator] = useState<Generator | null>(null)
  const [workers, setWorkers] = useState<Profile[]>([])
  const [visits, setVisits] = useState<VisitView[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [editOpen, setEditOpen] = useState(false)
  const [renewOpen, setRenewOpen] = useState(false)
  const [confirmGenerateOpen, setConfirmGenerateOpen] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [actionSuccess, setActionSuccess] = useState<string | null>(null)

  // Bulk visit worker assignment
  const [selectedVisitIds, setSelectedVisitIds] = useState<string[]>([])
  const [bulkWorkerId, setBulkWorkerId] = useState('')
  const [bulkAssigning, setBulkAssigning] = useState(false)

  const [pendingDelete, setPendingDelete] = useState<
    | { kind: 'contract' }
    | { kind: 'visit'; visit: VisitView; restrictedReason: string | null }
    | null
  >(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [visitStatusModal, setVisitStatusModal] = useState<{
    visit: VisitView
    mode: AdminVisitStatusMode
  } | null>(null)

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

    const [custRes, genRes, visitsRes, workersRes, parentRes, childRes, quoteRes] =
      await Promise.all([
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
        c.renewed_from
          ? supabase.from('v_contracts').select('*').eq('id', c.renewed_from).maybeSingle()
          : Promise.resolve({ data: null, error: null }),
        supabase
          .from('v_contracts')
          .select('*')
          .eq('renewed_from', c.id)
          .neq('status', 'cancelled')
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
        c.quotation_id
          ? supabase.from('quotations').select('*').eq('id', c.quotation_id).maybeSingle()
          : Promise.resolve({ data: null, error: null }),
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
      setParentContract((parentRes.data as AmcContractView | null) ?? null)
      setChildContract((childRes.data as AmcContractView | null) ?? null)
      setLinkedQuotation((quoteRes.data as Quotation | null) ?? null)
      setSelectedVisitIds([])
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

  const activeWorkers = useMemo(
    () => workers.filter((w) => w.role === 'worker' && w.is_active),
    [workers]
  )

  const serviceAnalytics = useMemo(() => {
    const total = visits.length
    const completedVisits = visits.filter((v) => v.effective_status === 'completed')
    const completed = completedVisits.length
    const pending = visits.filter((v) => v.effective_status === 'pending').length
    const inProgress = visits.filter((v) => v.effective_status === 'in_progress').length
    const overdue = visits.filter((v) => v.effective_status === 'overdue').length
    const assigned = visits.filter((v) => v.worker_id !== null).length
    const unassigned = visits.filter((v) => v.worker_id === null).length
    const completionPct = total > 0 ? Math.round((completed / total) * 1000) / 10 : null

    let lastCompletedDate: string | null = null
    for (const v of completedVisits) {
      const d = v.completed_at ? v.completed_at.slice(0, 10) : v.scheduled_date
      if (!lastCompletedDate || d > lastCompletedDate) lastCompletedDate = d
    }

    return {
      total,
      completed,
      pending,
      inProgress,
      overdue,
      assigned,
      unassigned,
      completionPct,
      lastCompletedDate,
    }
  }, [visits])

  const assignableVisits = useMemo(
    () => visits.filter((v) => v.status !== 'completed'),
    [visits]
  )

  function toggleVisitSelection(visitId: string) {
    setSelectedVisitIds((prev) =>
      prev.includes(visitId) ? prev.filter((x) => x !== visitId) : [...prev, visitId]
    )
  }

  function handleSelectAllUnassigned() {
    const ids = assignableVisits.filter((v) => !v.worker_id).map((v) => v.id)
    setSelectedVisitIds(ids)
  }

  async function handleBulkAssignWorker() {
    if (!contract || !bulkWorkerId || selectedVisitIds.length === 0 || bulkAssigning) return
    setBulkAssigning(true)
    setActionError(null)
    setActionSuccess(null)

    const targetVisits = visits.filter(
      (v) => selectedVisitIds.includes(v.id) && v.status !== 'completed'
    )

    let failedCount = 0
    for (const v of targetVisits) {
      const payload: { worker_id: string; status?: VisitView['status'] } = {
        worker_id: bulkWorkerId,
      }
      if (v.status === 'scheduled') {
        payload.status = 'assigned'
      }
      const { error: updErr } = await supabase.from('visits').update(payload).eq('id', v.id)
      if (updErr) {
        failedCount += 1
      } else {
        await createWorkerVisitNotification({
          workerId: bulkWorkerId,
          type: 'visit_assigned',
          title: `New Visit Assigned: ${customer?.name || 'Customer'}`,
          body: `${contract.contract_no} · Visit #${v.visit_no} scheduled for ${formatIndianDate(v.scheduled_date)}.`,
          visitId: v.id,
        })
      }
    }

    setBulkAssigning(false)
    setSelectedVisitIds([])
    setBulkWorkerId('')

    if (failedCount > 0) {
      setActionError(`Updated ${targetVisits.length - failedCount} visits; ${failedCount} failed.`)
    } else {
      setActionSuccess(
        `Assigned ${targetVisits.length} ${targetVisits.length === 1 ? 'visit' : 'visits'} successfully.`
      )
    }

    void fetchContractDetails()
  }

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

  async function handleConfirmDelete() {
    if (!contract || !pendingDelete || deleting) return
    setDeleting(true)
    setDeleteError(null)

    const result =
      pendingDelete.kind === 'contract'
        ? await deleteContractSafely(contract)
        : await deleteVisitSafely(pendingDelete.visit, contract.contract_no)

    setDeleting(false)

    if (!result.ok) {
      setDeleteError(result.message)
      if (!result.restricted) {
        showToast(result.message, 'error')
      }
      return
    }

    const wasContract = pendingDelete.kind === 'contract'
    setPendingDelete(null)
    showToast(result.message, 'success')

    if (wasContract) {
      navigate('/admin/contracts')
    } else {
      setActionSuccess(result.message)
      void fetchContractDetails()
    }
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
  const termsList = parseTerms(contract.terms)
  const visitsAlreadyGenerated = visits.length > 0
  const isAlreadyRenewed = contract.status === 'renewed' || Boolean(childContract)
  const canInitiateRenewal = !isAlreadyRenewed && contract.status !== 'cancelled'
  const contractDeleteRestriction =
    getContractDeleteRestriction(contract, {
      visitCount: visits.length,
      hasChildRenewal: isAlreadyRenewed,
    }) ||
    (linkedQuotation?.converted_contract_id === contract.id
      ? 'Cannot delete an AMC contract converted from an approved quotation. Edit the contract and set its status to Cancelled instead.'
      : null)

  return (
    <div className="space-y-6">
      <div>
        <Link to="/admin/contracts" className="text-sm text-slate-600 hover:text-slate-900">
          ← Back to AMC Contracts
        </Link>
        <div className="mt-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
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
              className="rounded-md bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {visitsAlreadyGenerated ? 'Visits Generated' : 'Generate Visits'}
            </button>

            {canInitiateRenewal && (
              <>
                <Link
                  to={`/admin/quotations/new?renewFromContractId=${contract.id}`}
                  className="rounded-md border border-blue-300 bg-blue-50 px-3.5 py-2 text-sm font-medium text-blue-800 hover:bg-blue-100"
                >
                  Create Renewal Quotation
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setActionError(null)
                    setActionSuccess(null)
                    setRenewOpen(true)
                  }}
                  className="rounded-md bg-emerald-700 px-3.5 py-2 text-sm font-medium text-white hover:bg-emerald-800 cursor-pointer"
                >
                  Renew Contract
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => {
                setActionError(null)
                setActionSuccess(null)
                setEditOpen(true)
              }}
              className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Edit Contract
            </button>

            <DeleteActionButton
              variant="button"
              label="Delete Contract"
              recordLabel={contract.contract_no}
              restrictedReason={contractDeleteRestriction}
              onClick={() => {
                setDeleteError(null)
                setPendingDelete({ kind: 'contract' })
              }}
            />
          </div>
        </div>
      </div>

      {/* Renewal Linkage Banners */}
      {childContract && (
        <div className="rounded-md border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900 flex items-center justify-between gap-3">
          <span>
            This contract has been renewed into{' '}
            <strong>{childContract.contract_no}</strong> ({formatIndianDate(childContract.start_date)}{' '}
            – {formatIndianDate(childContract.end_date)}).
          </span>
          <Link
            to={`/admin/contracts/${childContract.id}`}
            className="font-semibold underline whitespace-nowrap"
          >
            View Renewed Contract →
          </Link>
        </div>
      )}

      {parentContract && (
        <div className="rounded-md border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-700 flex items-center justify-between gap-3">
          <span>
            Renewed from previous AMC contract{' '}
            <strong className="text-slate-900">{parentContract.contract_no}</strong>.
          </span>
          <Link
            to={`/admin/contracts/${parentContract.id}`}
            className="text-xs font-semibold text-slate-900 underline whitespace-nowrap"
          >
            View Previous Contract →
          </Link>
        </div>
      )}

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
            <dd className="mt-1 text-slate-900">{formatIndianDate(contract.start_date)}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">End Date</dt>
            <dd className="mt-1 text-slate-900">{formatIndianDate(contract.end_date)}</dd>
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
            <dd className="mt-1 text-slate-900">{formatIndianDate(contract.next_visit_date)}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Contract Amount
            </dt>
            <dd className="mt-1 font-medium text-slate-900">₹ {formatINR(contract.amount)}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Default Worker
            </dt>
            <dd className="mt-1 text-slate-900">
              {defaultWorker ? defaultWorker.full_name || defaultWorker.phone || '—' : 'Unassigned'}
            </dd>
          </div>
          {linkedQuotation && (
            <div className="sm:col-span-2">
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Linked Quotation
              </dt>
              <dd className="mt-1">
                <Link
                  to={`/admin/quotations/${linkedQuotation.id}`}
                  className="text-slate-900 font-medium underline"
                >
                  {linkedQuotation.quotation_no} (v{linkedQuotation.version})
                </Link>
              </dd>
            </div>
          )}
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

      {/* Renewal Comparison (when parent or child renewal exists) */}
      {parentContract && (
        <RenewalComparisonCard
          title={`Renewal Comparison (${parentContract.contract_no} → ${contract.contract_no})`}
          previous={{
            id: parentContract.id,
            contractNo: parentContract.contract_no,
            startDate: parentContract.start_date,
            endDate: parentContract.end_date,
            amount: Number(parentContract.amount),
            visitsCount: parentContract.visits_count,
            terms: parseTerms(parentContract.terms),
          }}
          next={{
            id: contract.id,
            contractNo: contract.contract_no,
            startDate: contract.start_date,
            endDate: contract.end_date,
            amount: Number(contract.amount),
            visitsCount: contract.visits_count,
            terms: termsList,
          }}
        />
      )}

      {childContract && (
        <RenewalComparisonCard
          title={`Renewal Comparison (${contract.contract_no} → ${childContract.contract_no})`}
          previous={{
            id: contract.id,
            contractNo: contract.contract_no,
            startDate: contract.start_date,
            endDate: contract.end_date,
            amount: Number(contract.amount),
            visitsCount: contract.visits_count,
            terms: termsList,
          }}
          next={{
            id: childContract.id,
            contractNo: childContract.contract_no,
            startDate: childContract.start_date,
            endDate: childContract.end_date,
            amount: Number(childContract.amount),
            visitsCount: childContract.visits_count,
            terms: parseTerms(childContract.terms),
          }}
        />
      )}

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
                <dd className="mt-1 text-slate-900">
                  {formatIndianDate(generator.installation_date)}
                </dd>
              </div>
            </dl>
          ) : (
            <p className="text-sm text-slate-500">Generator details unavailable.</p>
          )}
        </section>
      </div>

      {/* Service Completion Analytics */}
      <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Service Completion Analytics</h3>
            <p className="text-xs text-slate-500">
              Derived directly from scheduled visits in <code className="font-mono">v_visits</code>
            </p>
          </div>
          <div className="flex flex-wrap gap-4 text-xs text-slate-600">
            <span>
              Last Completed:{' '}
              <strong className="text-slate-900">
                {formatIndianDate(serviceAnalytics.lastCompletedDate)}
              </strong>
            </span>
            <span>
              Next Scheduled:{' '}
              <strong className="text-slate-900">
                {formatIndianDate(contract.next_visit_date)}
              </strong>
            </span>
          </div>
        </div>

        {serviceAnalytics.total === 0 ? (
          <p className="text-sm text-slate-500">
            No visits generated yet — generate visits to track service completion progress.
          </p>
        ) : (
          <>
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-medium text-slate-700">
                <span>
                  Completion Progress ({serviceAnalytics.completed} of {serviceAnalytics.total}{' '}
                  visits)
                </span>
                <span>{serviceAnalytics.completionPct}%</span>
              </div>
              <div className="w-full h-3 bg-slate-100 rounded border border-slate-200 overflow-hidden">
                <div
                  className="h-full bg-emerald-600"
                  style={{ width: `${Math.min(100, serviceAnalytics.completionPct ?? 0)}%` }}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 text-center">
              <div className="rounded border border-slate-200 p-3">
                <p className="text-[11px] uppercase text-slate-500">Total</p>
                <p className="text-lg font-semibold text-slate-900">{serviceAnalytics.total}</p>
              </div>
              <div className="rounded border border-slate-200 p-3">
                <p className="text-[11px] uppercase text-slate-500">Completed</p>
                <p className="text-lg font-semibold text-emerald-700">
                  {serviceAnalytics.completed}
                </p>
              </div>
              <div className="rounded border border-slate-200 p-3">
                <p className="text-[11px] uppercase text-slate-500">In Progress</p>
                <p className="text-lg font-semibold text-indigo-700">
                  {serviceAnalytics.inProgress}
                </p>
              </div>
              <div className="rounded border border-slate-200 p-3">
                <p className="text-[11px] uppercase text-slate-500">Pending</p>
                <p className="text-lg font-semibold text-amber-700">{serviceAnalytics.pending}</p>
              </div>
              <div className="rounded border border-slate-200 p-3">
                <p className="text-[11px] uppercase text-slate-500">Overdue</p>
                <p className="text-lg font-semibold text-red-700">{serviceAnalytics.overdue}</p>
              </div>
              <div className="rounded border border-slate-200 p-3">
                <p className="text-[11px] uppercase text-slate-500">Assigned</p>
                <p className="text-lg font-semibold text-slate-800">{serviceAnalytics.assigned}</p>
              </div>
              <div className="rounded border border-slate-200 p-3">
                <p className="text-[11px] uppercase text-slate-500">Unassigned</p>
                <p className="text-lg font-semibold text-slate-600">
                  {serviceAnalytics.unassigned}
                </p>
              </div>
            </div>
          </>
        )}
      </section>

      {/* Visits List + Safe Bulk Worker Assignment */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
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

        {/* Bulk Assign Bar */}
        {assignableVisits.length > 0 && activeWorkers.length > 0 && (
          <div className="border-b border-slate-200 bg-slate-50 px-6 py-3 flex flex-wrap items-center gap-3 text-xs">
            <button
              type="button"
              onClick={handleSelectAllUnassigned}
              className="rounded border border-slate-300 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Select Unassigned ({assignableVisits.filter((v) => !v.worker_id).length})
            </button>
            <span className="text-slate-600">{selectedVisitIds.length} selected</span>

            <select
              value={bulkWorkerId}
              onChange={(e) => setBulkWorkerId(e.target.value)}
              disabled={bulkAssigning}
              className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
            >
              <option value="">Choose active worker...</option>
              {activeWorkers.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.full_name || w.phone || w.id}
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={bulkAssigning || selectedVisitIds.length === 0 || !bulkWorkerId}
              onClick={() => void handleBulkAssignWorker()}
              className="rounded bg-slate-900 px-3 py-1.5 font-medium text-white hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
            >
              {bulkAssigning ? 'Assigning...' : 'Bulk Assign Worker'}
            </button>
          </div>
        )}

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
                  <th className="px-4 py-3 w-10">
                    <span className="sr-only">Select</span>
                  </th>
                  <th className="px-4 py-3">Visit #</th>
                  <th className="px-4 py-3">Scheduled Date</th>
                  <th className="px-4 py-3">Assigned Worker</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {visits.map((visit) => {
                  const worker = visit.worker_id ? workerMap.get(visit.worker_id) : null
                  const canSelect = visit.status !== 'completed'
                  const visitRestriction = getVisitDeleteRestriction(visit)
                  return (
                    <tr key={visit.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          disabled={!canSelect || bulkAssigning}
                          checked={selectedVisitIds.includes(visit.id)}
                          onChange={() => toggleVisitSelection(visit.id)}
                          aria-label={`Select Visit #${visit.visit_no}`}
                          className="rounded border-slate-300"
                        />
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        Visit #{visit.visit_no}
                      </td>
                      <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                        {formatIndianDate(visit.scheduled_date)}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {worker ? worker.full_name || worker.phone || '—' : 'Unassigned'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {isNotCompletedVisit(visit) ? (
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-1">
                              <StatusBadge status="not_completed" />
                              {visit.effective_status === 'overdue' && (
                                <StatusBadge status="overdue" />
                              )}
                            </div>
                            {extractNotCompletedReason(visit.pending_reason) && (
                              <p
                                className="text-xs text-slate-600 max-w-[180px] truncate"
                                title={extractNotCompletedReason(visit.pending_reason)}
                              >
                                {extractNotCompletedReason(visit.pending_reason)}
                              </p>
                            )}
                          </div>
                        ) : (
                          <StatusBadge status={visit.effective_status} />
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-3">
                          <VisitStatusToggle
                            visit={visit}
                            onRequestComplete={() =>
                              setVisitStatusModal({ visit, mode: 'complete' })
                            }
                            onRequestNotCompleted={() =>
                              setVisitStatusModal({ visit, mode: 'not_completed' })
                            }
                          />
                          <Link
                            to={`/admin/visits/${visit.id}`}
                            className="text-slate-700 hover:text-slate-900 font-medium"
                          >
                            View
                          </Link>
                          <DeleteActionButton
                            recordLabel={`${contract.contract_no} Visit #${visit.visit_no}`}
                            restrictedReason={visitRestriction}
                            onClick={() => {
                              setDeleteError(null)
                              setPendingDelete({
                                kind: 'visit',
                                visit,
                                restrictedReason: visitRestriction,
                              })
                            }}
                          />
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Authoritative Contract Timeline */}
      <ContractTimeline
        contract={contract}
        visits={visits}
        workerMap={workerMap}
        linkedQuotation={linkedQuotation}
        parentContract={parentContract}
        childContract={childContract}
      />

      {/* Generate Visits Confirmation Dialog */}
      {confirmGenerateOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-lg bg-white border border-slate-200 shadow-lg p-6 space-y-4">
            <h3 className="text-lg font-semibold text-slate-900">Generate Maintenance Visits</h3>
            <p className="text-sm text-slate-600">
              Scheduled maintenance visits will be distributed evenly across the contract duration
              using the database schedule function.
            </p>
            <div className="rounded-md bg-slate-50 border border-slate-200 p-3 text-sm space-y-1">
              <p>
                <span className="font-medium text-slate-700">Contract:</span> {contract.contract_no}
              </p>
              <p>
                <span className="font-medium text-slate-700">Period:</span>{' '}
                {formatIndianDate(contract.start_date)} to {formatIndianDate(contract.end_date)}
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
            {(() => {
              const previewDates = computeScheduledVisitDates(
                contract.start_date,
                contract.end_date,
                contract.visits_count
              )
              if (previewDates.length === 0) return null
              return (
                <div className="rounded-md border border-slate-200 bg-white p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">
                    Scheduled Visit Dates Preview
                  </p>
                  <ul className="max-h-40 overflow-y-auto grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-slate-700">
                    {previewDates.map((d, idx) => (
                      <li key={`${idx}-${d}`}>
                        <span className="font-medium text-slate-900">Visit #{idx + 1}:</span>{' '}
                        {formatIndianDate(d)}
                      </li>
                    ))}
                  </ul>
                </div>
              )
            })()}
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

      {renewOpen && (
        <RenewContractModal
          oldContract={contract}
          customer={customer}
          generator={generator}
          onClose={() => setRenewOpen(false)}
          onRenewed={(newId) => {
            setRenewOpen(false)
            navigate(`/admin/contracts/${newId}`)
          }}
        />
      )}

      <AdminVisitStatusModal
        open={Boolean(visitStatusModal)}
        mode={visitStatusModal?.mode ?? 'complete'}
        visit={visitStatusModal?.visit ?? null}
        contractNo={contract.contract_no}
        customerName={customer?.name ?? null}
        onCancel={() => setVisitStatusModal(null)}
        onUpdated={(message) => {
          const updatedId = visitStatusModal?.visit.id
          const wasCompleted = visitStatusModal?.mode === 'complete'
          setVisitStatusModal(null)
          if (wasCompleted && updatedId) {
            setSelectedVisitIds((prev) => prev.filter((vid) => vid !== updatedId))
          }
          setActionSuccess(message)
          showToast(message, 'success')
          void fetchContractDetails()
        }}
      />

      <ConfirmDeleteModal
        open={Boolean(pendingDelete)}
        recordName={
          pendingDelete?.kind === 'visit'
            ? `${contract.contract_no} — Visit #${pendingDelete.visit.visit_no}`
            : contract.contract_no
        }
        recordDetails={
          pendingDelete?.kind === 'visit'
            ? `Scheduled Date: ${formatIndianDate(pendingDelete.visit.scheduled_date)}`
            : customer
              ? `Customer: ${customer.name} · Period: ${formatIndianDate(contract.start_date)} – ${formatIndianDate(contract.end_date)}`
              : null
        }
        restrictedReason={
          pendingDelete?.kind === 'visit'
            ? pendingDelete.restrictedReason
            : contractDeleteRestriction
        }
        error={deleteError}
        deleting={deleting}
        onCancel={() => {
          setPendingDelete(null)
          setDeleteError(null)
        }}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  )
}
