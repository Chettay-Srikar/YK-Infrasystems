import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { formatIndianDate, getTodayIST } from '../../lib/date'
import type {
  AmcContractView,
  CompanySettings,
  Customer,
  Generator,
  Quotation,
  QuotationItem,
} from '../../types/database'
import { computeLineItemTotals } from '../../lib/documentPricing'
import { getQuotationType, parseNormalQuotationSnapshot } from '../../lib/normalQuotation'
import { StatusBadge } from '../../components/StatusBadge'
import { RenewContractModal } from '../../components/amc/RenewContractModal'
import { ConfirmDeleteModal } from '../../components/ConfirmDeleteModal'
import { DeleteActionButton } from '../../components/DeleteActionButton'
import {
  deleteQuotationItemSafely,
  deleteQuotationSafely,
  getQuotationDeleteRestriction,
} from '../../lib/safeDelete'
import { useToast } from '../../context/ToastContext'

function formatINR(value: number | string | null | undefined): string {
  const num = Number(value ?? 0)
  if (Number.isNaN(num)) return '0.00'
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

export function QuotationDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { showToast } = useToast()

  const [quotation, setQuotation] = useState<Quotation | null>(null)
  const [items, setItems] = useState<QuotationItem[]>([])
  const [customer, setCustomer] = useState<Customer | null>(null)
  const [generator, setGenerator] = useState<Generator | null>(null)
  const [versions, setVersions] = useState<Quotation[]>([])
  const [company, setCompany] = useState<CompanySettings | null>(null)
  const [renewableContract, setRenewableContract] = useState<AmcContractView | null>(null)
  const [renewModalOpen, setRenewModalOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [confirmApproveOpen, setConfirmApproveOpen] = useState(false)
  const [approving, setApproving] = useState(false)
  const [updatingStatus, setUpdatingStatus] = useState(false)
  const [creatingVersion, setCreatingVersion] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [actionSuccess, setActionSuccess] = useState<string | null>(null)

  const [pendingDelete, setPendingDelete] = useState<
    | { kind: 'quotation' }
    | { kind: 'item'; item: QuotationItem; restrictedReason: string | null }
    | null
  >(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)

  const fetchQuotation = useCallback(async () => {
    if (!id) {
      setError('Invalid quotation ID.')
      setLoading(false)
      return
    }

    setLoading(true)
    setError(null)

    const { data: qData, error: qError } = await supabase
      .from('quotations')
      .select('*')
      .eq('id', id)
      .maybeSingle()

    if (qError) {
      setError(qError.message)
      setQuotation(null)
      setLoading(false)
      return
    }

    if (!qData) {
      setError('Quotation not found.')
      setQuotation(null)
      setLoading(false)
      return
    }

    const q = qData as Quotation
    setQuotation(q)

    const [itemsRes, custRes, genRes, versionsRes, companyRes, contractsRes] = await Promise.all([
      supabase
        .from('quotation_items')
        .select('*')
        .eq('quotation_id', q.id)
        .order('sort_order', { ascending: true }),
      supabase
        .from('customers')
        .select(
          'id, customer_code, name, contact_person, phone, email, address, state, pincode, gst_no, site_location'
        )
        .eq('id', q.customer_id)
        .maybeSingle(),
      q.generator_id
        ? supabase
            .from('generators')
            .select('id, customer_id, manufacturer, model, kva, serial_number, installation_date')
            .eq('id', q.generator_id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      supabase
        .from('quotations')
        .select('*')
        .eq('quotation_no', q.quotation_no)
        .order('version', { ascending: true }),
      supabase.from('company_settings').select('*').eq('id', 1).maybeSingle(),
      q.status === 'approved' && !q.converted_contract_id
        ? supabase
          .from('v_contracts')
          .select('*')
          .eq('customer_id', q.customer_id)
          .eq('generator_id', q.generator_id)
          .neq('status', 'cancelled')
          .order('end_date', { ascending: false })
        : Promise.resolve({ data: [], error: null }),
    ])

    if (itemsRes.error || custRes.error || genRes.error) {
      setError(
        itemsRes.error?.message ||
        custRes.error?.message ||
        genRes.error?.message ||
        'Failed to load related quotation details.'
      )
    } else {
      setItems((itemsRes.data ?? []) as QuotationItem[])
      setCustomer((custRes.data as Customer | null) ?? null)
      setGenerator((genRes.data as Generator | null) ?? null)
      setVersions((versionsRes.data ?? []) as Quotation[])
      setCompany((companyRes.data as CompanySettings | null) ?? null)

      const genContracts = (contractsRes.data ?? []) as AmcContractView[]
      if (q.status === 'approved' && !q.converted_contract_id && genContracts.length > 0) {
        const alreadyRenewedIds = new Set(
          genContracts.map((c) => c.renewed_from).filter((x): x is string => Boolean(x))
        )
        const unrenewed = genContracts.filter(
          (c) => c.status !== 'renewed' && !alreadyRenewedIds.has(c.id)
        )
        const preceding = unrenewed.find((c) => c.end_date < q.start_date) ?? unrenewed[0] ?? null
        setRenewableContract(preceding)
      } else {
        setRenewableContract(null)
      }
    }

    setLoading(false)
  }, [id])

  useEffect(() => {
    void fetchQuotation()
  }, [fetchQuotation])

  async function handleMarkAsSent() {
    if (!quotation || updatingStatus || quotation.status !== 'draft') return
    setUpdatingStatus(true)
    setActionError(null)
    setActionSuccess(null)

    const { error: updateError } = await supabase
      .from('quotations')
      .update({ status: 'sent' })
      .eq('id', quotation.id)

    setUpdatingStatus(false)

    if (updateError) {
      setActionError(updateError.message || 'Failed to update status.')
      return
    }

    setActionSuccess('Quotation marked as Sent.')
    void fetchQuotation()
  }

  async function handleApprove() {
    if (!quotation || approving) return
    setApproving(true)
    setActionError(null)
    setActionSuccess(null)

    const { data, error: rpcError } = await supabase.rpc('approve_quotation_with_stock', {
      p_quotation_id: quotation.id,
    })

    setApproving(false)
    setConfirmApproveOpen(false)

    if (rpcError) {
      setActionError(rpcError.message || 'Failed to approve quotation.')
      return
    }

    const result = (data as { already_approved?: boolean; deducted_count?: number } | null) ?? null
    if (result?.already_approved) {
      setActionSuccess('This quotation is already approved. No additional stock was deducted.')
    } else if (result && (result.deducted_count ?? 0) > 0) {
      setActionSuccess(
        `Quotation approved! Inventory stock updated for ${result.deducted_count} linked ${result.deducted_count === 1 ? 'material' : 'materials'}. It is now frozen and read-only.`
      )
    } else {
      setActionSuccess('Quotation approved. It is now frozen and read-only.')
    }
    void fetchQuotation()
  }

  async function handleCreateNewVersion() {
    if (!quotation || creatingVersion) return
    setCreatingVersion(true)
    setActionError(null)
    setActionSuccess(null)

    const maxVersion = versions.reduce((max, v) => Math.max(max, v.version), quotation.version)
    const nextVersion = maxVersion + 1

    const { data: created, error: insertError } = await supabase
      .from('quotations')
      .insert({
        quotation_no: quotation.quotation_no,
        quotation_type: getQuotationType(quotation),
        version: nextVersion,
        parent_quotation_id: quotation.id,
        status: 'draft',
        customer_id: quotation.customer_id,
        generator_id: quotation.generator_id,
        quote_date: getTodayIST(),
        start_date: quotation.start_date,
        end_date: quotation.end_date,
        duration_months: quotation.duration_months,
        visits_count: quotation.visits_count,
        contact_person: quotation.contact_person,
        contact_phone: quotation.contact_phone,
        tax_rate: quotation.tax_rate,
        gst_type: quotation.gst_type,
        terms: Array.isArray(quotation.terms) ? quotation.terms : [],
        snapshot: quotation.snapshot ?? null,
      })
      .select('id')
      .single()

    if (insertError || !created) {
      setCreatingVersion(false)
      setActionError(insertError?.message || 'Failed to create new quotation version.')
      return
    }

    const newId = (created as { id: string }).id

    if (items.length > 0) {
      const { error: itemsError } = await supabase.from('quotation_items').insert(
        items.map((it, idx) => ({
          quotation_id: newId,
          sort_order: idx + 1,
          description: it.description,
          amount: it.amount,
        }))
      )

      if (itemsError) {
        setCreatingVersion(false)
        setActionError(
          `New version created, but copying line items failed: ${itemsError.message}`
        )
        return
      }
    }

    setCreatingVersion(false)
    navigate(`/admin/quotations/${newId}/edit`)
  }

  async function handleConfirmDelete() {
    if (!quotation || !pendingDelete || deleting) return
    setDeleting(true)
    setDeleteError(null)

    const result =
      pendingDelete.kind === 'quotation'
        ? await deleteQuotationSafely(quotation)
        : await deleteQuotationItemSafely(
            pendingDelete.item.id,
            pendingDelete.item.description,
            quotation.status,
            items.length
          )

    setDeleting(false)

    if (!result.ok) {
      setDeleteError(result.message)
      if (!result.restricted) {
        showToast(result.message, 'error')
      }
      return
    }

    const wasQuotation = pendingDelete.kind === 'quotation'
    setPendingDelete(null)
    showToast(result.message, 'success')

    if (wasQuotation) {
      navigate('/admin/quotations')
    } else {
      setActionSuccess(result.message)
      void fetchQuotation()
    }
  }

  if (loading) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
        <p className="text-sm text-slate-600">Loading quotation details...</p>
      </div>
    )
  }

  if (error || !quotation) {
    return (
      <div className="space-y-4">
        <Link to="/admin/quotations" className="text-sm text-slate-600 hover:text-slate-900">
          ← Back to Quotations
        </Link>
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 flex items-center justify-between gap-4">
          <p className="text-sm text-red-700">{error || 'Quotation not found.'}</p>
          <button
            type="button"
            onClick={() => void fetchQuotation()}
            className="rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      </div>
    )
  }

  const isApproved = quotation.status === 'approved'
  const canApprove = quotation.status === 'draft' || quotation.status === 'sent'
  const canCreateNewVersion =
    quotation.status === 'approved' ||
    quotation.status === 'rejected' ||
    quotation.status === 'expired'
  const termsList = Array.isArray(quotation.terms)
    ? quotation.terms.map((t) => String(t).trim()).filter((t) => t.length > 0)
    : []
  const halfTaxRate = Number(quotation.tax_rate) / 2
  const quotationType = getQuotationType(quotation)
  const normalSnap = quotationType === 'normal' ? parseNormalQuotationSnapshot(quotation) : null
  const isNormalQuotation = quotationType === 'normal'
  const hasChildVersion = versions.some((v) => v.parent_quotation_id === quotation.id)
  const quotationDeleteRestriction =
    getQuotationDeleteRestriction(quotation) ||
    (hasChildVersion
      ? 'Cannot delete this quotation because newer quotation versions depend on it.'
      : null)

  return (
    <div className="space-y-6">
      <div>
        <Link to="/admin/quotations" className="text-sm text-slate-600 hover:text-slate-900">
          ← Back to Quotations
        </Link>

        <div className="mt-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-xl font-semibold text-slate-900">
              {quotation.quotation_no}{' '}
              <span className="text-base font-normal text-slate-500">v{quotation.version}</span>
            </h2>
            {isNormalQuotation ? (
              <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-[#2f6f5e]">
                Normal
              </span>
            ) : (
              <span className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                AMC
              </span>
            )}
            <StatusBadge status={quotation.status} />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={`/admin/quotations/${quotation.id}/pdf`}
              className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
            >
              Preview / Print PDF
            </Link>

            <Link
              to={`/admin/delivery-challans/new?fromQuotation=${quotation.id}`}
              className="rounded-md border border-[#1f348d]/40 bg-blue-50 px-4 py-2 text-sm font-medium text-[#1f348d] hover:bg-blue-100"
            >
              Create Delivery Challan
            </Link>

            {!isApproved && (
              <Link
                to={`/admin/quotations/${quotation.id}/edit`}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Edit
              </Link>
            )}

            {quotation.status === 'draft' && (
              <button
                type="button"
                disabled={updatingStatus}
                onClick={() => void handleMarkAsSent()}
                className="rounded-md border border-blue-300 bg-blue-50 px-4 py-2 text-sm font-medium text-blue-800 hover:bg-blue-100 disabled:opacity-50 cursor-pointer"
              >
                {updatingStatus ? 'Updating...' : 'Mark as Sent'}
              </button>
            )}

            {canApprove && (
              <button
                type="button"
                disabled={approving}
                onClick={() => {
                  setActionError(null)
                  setActionSuccess(null)
                  setConfirmApproveOpen(true)
                }}
                className="rounded-md bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
              >
                Approve
              </button>
            )}

            {!isNormalQuotation && isApproved && !quotation.converted_contract_id && renewableContract && (
              <button
                type="button"
                onClick={() => setRenewModalOpen(true)}
                className="rounded-md bg-indigo-700 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-800 cursor-pointer"
              >
                Convert to Renewal Contract
              </button>
            )}

            {canCreateNewVersion && (
              <button
                type="button"
                disabled={creatingVersion}
                onClick={() => void handleCreateNewVersion()}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              >
                {creatingVersion ? 'Creating Version...' : 'Create New Version'}
              </button>
            )}

            <DeleteActionButton
              variant="button"
              label="Delete"
              recordLabel={`${quotation.quotation_no} (v${quotation.version})`}
              restrictedReason={quotationDeleteRestriction}
              onClick={() => {
                setDeleteError(null)
                setPendingDelete({ kind: 'quotation' })
              }}
            />
          </div>
        </div>
      </div>

      {isApproved && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <span>
            <strong>Approved & Frozen (Read-Only):</strong> This quotation is locked by the
            database. Use <strong>Create New Version</strong> to prepare a revised quotation.
          </span>
          {quotation.converted_contract_id && (
            <Link
              to={`/admin/contracts/${quotation.converted_contract_id}`}
              className="font-semibold underline whitespace-nowrap"
            >
              View Linked Contract →
            </Link>
          )}
        </div>
      )}

      {!isNormalQuotation && isApproved && !quotation.converted_contract_id && renewableContract && (
        <div className="rounded-md border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-950 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <span>
            Ready to renew contract{' '}
            <Link
              to={`/admin/contracts/${renewableContract.id}`}
              className="font-semibold underline"
            >
              {renewableContract.contract_no}
            </Link>{' '}
            (ended {formatIndianDate(renewableContract.end_date)}) using this approved quotation.
          </span>
          <button
            type="button"
            onClick={() => setRenewModalOpen(true)}
            className="rounded-md bg-indigo-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-800 cursor-pointer self-start sm:self-auto whitespace-nowrap"
          >
            Convert to Renewal Contract
          </button>
        </div>
      )}

      {!company && (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
          Note: No row found in <code className="font-mono">company_settings</code>. Add company
          address, GSTIN, and bank details in Supabase <code className="font-mono">company_settings</code>{' '}
          (id = 1) to populate the PDF letterhead and payment block.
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

      {/* Quotation Header Details */}
      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <h3 className="text-base font-semibold text-slate-900 mb-4">Quotation Information</h3>
        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Quotation No
            </dt>
            <dd className="mt-1 font-medium text-slate-900">
              {quotation.quotation_no} (v{quotation.version})
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Quote Date
            </dt>
            <dd className="mt-1 text-slate-900">{quotation.quote_date}</dd>
          </div>
          {isNormalQuotation ? (
            <>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Valid Until
                </dt>
                <dd className="mt-1 text-slate-900">{normalSnap?.valid_until || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Payment Terms
                </dt>
                <dd className="mt-1 text-slate-900">{normalSnap?.payment_terms || '—'}</dd>
              </div>
            </>
          ) : (
            <>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Service Period
                </dt>
                <dd className="mt-1 text-slate-900">
                  {quotation.start_date} to {quotation.end_date}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Duration / Visits
                </dt>
                <dd className="mt-1 text-slate-900">
                  {quotation.duration_months} Months · {quotation.visits_count} Visits
                </dd>
              </div>
            </>
          )}
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">GST Type</dt>
            <dd className="mt-1 text-slate-900">
              {quotation.gst_type === 'intra_state'
                ? 'Intra-State (CGST + SGST)'
                : 'Inter-State (IGST)'}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Tax Rate</dt>
            <dd className="mt-1 text-slate-900">{quotation.tax_rate}%</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Attention / Contact
            </dt>
            <dd className="mt-1 text-slate-900">{quotation.contact_person || '—'}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Contact Phone
            </dt>
            <dd className="mt-1 text-slate-900">{quotation.contact_phone || '—'}</dd>
          </div>
        </dl>
      </section>

      {/* Customer & Generator */}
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
                <dt className="text-xs text-slate-500">Name</dt>
                <dd className="font-medium text-slate-900">{customer.name}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Customer Code</dt>
                <dd className="text-slate-800">{customer.customer_code || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">GST No</dt>
                <dd className="text-slate-800">{customer.gst_no || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">State</dt>
                <dd className="text-slate-800">{customer.state || '—'}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-slate-500">Address</dt>
                <dd className="text-slate-800">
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
              <div className="sm:col-span-2">
                <dt className="text-xs text-slate-500">Installation Date</dt>
                <dd className="text-slate-800">{generator.installation_date || '—'}</dd>
              </div>
            </dl>
          ) : (
            <p className="text-sm text-slate-500">Generator details unavailable.</p>
          )}
        </section>
      </div>

      {/* Line Items & Database-Calculated Totals */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-6 py-4">
          <h3 className="text-base font-semibold text-slate-900">Quotation Items & Totals</h3>
        </div>

        <div className="overflow-x-auto">
          {isNormalQuotation && normalSnap && normalSnap.items.length > 0 ? (
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 w-14">S.No</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3">Part No.</th>
                  <th className="px-4 py-3">HSN</th>
                  <th className="px-4 py-3 text-right">Qty</th>
                  <th className="px-4 py-3 text-right">Amount (Before GST)</th>
                  <th className="px-4 py-3 text-right">Total Value</th>
                  <th className="px-4 py-3 text-right">GST Rate</th>
                  <th className="px-4 py-3 text-right">GST Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {normalSnap.items.map((it, idx) => {
                  const calc = computeLineItemTotals(
                    it.qty,
                    it.amount_before_gst,
                    Number(quotation.tax_rate ?? 0)
                  )
                  return (
                    <tr key={`nq-item-${idx}`}>
                      <td className="px-4 py-3 text-slate-600">{idx + 1}</td>
                      <td className="px-4 py-3 text-slate-900">
                        <p className="font-medium">{it.name}</p>
                        {it.description && (
                          <p className="text-xs text-slate-600">{it.description}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-700">{it.part_no || '—'}</td>
                      <td className="px-4 py-3 text-slate-700">{it.hsn || '—'}</td>
                      <td className="px-4 py-3 text-right text-slate-800">{it.qty}</td>
                      <td className="px-4 py-3 text-right text-slate-800 whitespace-nowrap">
                        {formatINR(calc.amountBeforeGst)}
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-slate-900 whitespace-nowrap">
                        {formatINR(calc.totalValue)}
                      </td>
                      <td className="px-4 py-3 text-right text-slate-700 whitespace-nowrap">
                        {quotation.tax_rate}%
                      </td>
                      <td className="px-4 py-3 text-right text-slate-800 whitespace-nowrap">
                        {formatINR(calc.taxAmount)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          ) : (
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 w-16">S.No</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3 text-right w-40">Amount (INR)</th>
                  {!isApproved && <th className="px-4 py-3 text-right w-28">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {items.length === 0 ? (
                  <tr>
                    <td colSpan={isApproved ? 3 : 4} className="px-4 py-6 text-center text-slate-500">
                      No line items found.
                    </td>
                  </tr>
                ) : (
                  items.map((item, idx) => {
                    const itemRestriction =
                      items.length <= 1
                        ? 'A quotation must retain at least one line item. Edit this item or delete the quotation instead.'
                        : null
                    return (
                      <tr key={item.id}>
                        <td className="px-4 py-3 text-slate-600">{idx + 1}</td>
                        <td className="px-4 py-3 text-slate-900 whitespace-pre-wrap">
                          {item.description}
                        </td>
                        <td className="px-4 py-3 text-right font-medium text-slate-900 whitespace-nowrap">
                          {formatINR(item.amount)}
                        </td>
                        {!isApproved && (
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <DeleteActionButton
                              recordLabel={`Line Item #${idx + 1}`}
                              restrictedReason={itemRestriction}
                              onClick={() => {
                                setDeleteError(null)
                                setPendingDelete({
                                  kind: 'item',
                                  item,
                                  restrictedReason: itemRestriction,
                                })
                              }}
                            />
                          </td>
                        )}
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          )}
        </div>

        <div className="border-t border-slate-200 bg-slate-50 px-6 py-4 flex justify-end">
          <dl className="w-full sm:w-80 space-y-2 text-sm">
            <div className="flex justify-between">
              <dt className="text-slate-600">Subtotal</dt>
              <dd className="font-medium text-slate-900">{formatINR(quotation.subtotal)}</dd>
            </div>
            {quotation.gst_type === 'intra_state' ? (
              <>
                <div className="flex justify-between">
                  <dt className="text-slate-600">CGST ({halfTaxRate}%)</dt>
                  <dd className="text-slate-900">{formatINR(quotation.cgst)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-600">SGST ({halfTaxRate}%)</dt>
                  <dd className="text-slate-900">{formatINR(quotation.sgst)}</dd>
                </div>
              </>
            ) : (
              <div className="flex justify-between">
                <dt className="text-slate-600">IGST ({quotation.tax_rate}%)</dt>
                <dd className="text-slate-900">{formatINR(quotation.igst)}</dd>
              </div>
            )}
            <div className="flex justify-between pt-2 border-t border-slate-300 text-base font-semibold text-slate-900">
              <dt>Grand Total (INR)</dt>
              <dd>₹ {formatINR(quotation.total)}</dd>
            </div>
          </dl>
        </div>
      </section>

      {/* Terms & Conditions */}
      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <h3 className="text-base font-semibold text-slate-900 mb-3">Terms & Conditions</h3>
        {termsList.length === 0 ? (
          <p className="text-sm text-slate-500">No terms specified.</p>
        ) : (
          <ol className="list-decimal pl-5 space-y-1.5 text-sm text-slate-700">
            {termsList.map((term, idx) => (
              <li key={idx}>{term}</li>
            ))}
          </ol>
        )}
      </section>

      {/* Version History */}
      {versions.length > 1 && (
        <section className="rounded-lg border border-slate-200 bg-white p-6">
          <h3 className="text-base font-semibold text-slate-900 mb-3">
            Versions of {quotation.quotation_no}
          </h3>
          <div className="flex flex-wrap gap-2">
            {versions.map((v) => (
              <Link
                key={v.id}
                to={`/admin/quotations/${v.id}`}
                className={`inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm ${v.id === quotation.id
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
              >
                <span>v{v.version}</span>
                <span className="text-xs opacity-80 capitalize">({v.status})</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Approve Confirmation Dialog */}
      {confirmApproveOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-lg bg-white border border-slate-200 shadow-lg p-6 space-y-4">
            <h3 className="text-lg font-semibold text-slate-900">Approve Quotation</h3>
            <p className="text-sm text-slate-600">
              Approve{' '}
              <span className="font-semibold text-slate-900">
                {quotation.quotation_no} (v{quotation.version})
              </span>{' '}
              for <span className="font-semibold text-slate-900">₹ {formatINR(quotation.total)}</span>
              ?
            </p>
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md p-3">
              Approved quotations are frozen by the database and cannot be edited afterward. To make
              revisions later, you will need to create a new version.
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={approving}
                onClick={() => setConfirmApproveOpen(false)}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={approving}
                onClick={() => void handleApprove()}
                className="rounded-md bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
              >
                {approving ? 'Approving...' : 'Confirm Approve'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Renew Contract Modal (Convert Approved Renewal Quotation) */}
      {renewModalOpen && renewableContract && (
        <RenewContractModal
          oldContract={renewableContract}
          customer={customer}
          generator={generator}
          preselectedQuotationId={quotation.id}
          onClose={() => setRenewModalOpen(false)}
          onRenewed={(newContractId) => {
            setRenewModalOpen(false)
            navigate(`/admin/contracts/${newContractId}`)
          }}
        />
      )}

      <ConfirmDeleteModal
        open={Boolean(pendingDelete)}
        recordName={
          pendingDelete?.kind === 'item'
            ? pendingDelete.item.description.slice(0, 60) || 'Line Item'
            : `${quotation.quotation_no} (v${quotation.version})`
        }
        recordDetails={
          pendingDelete?.kind === 'item'
            ? `Amount: ₹ ${formatINR(pendingDelete.item.amount)}`
            : customer
              ? `Customer: ${customer.name} · Grand Total: ₹ ${formatINR(quotation.total)}`
              : null
        }
        restrictedReason={
          pendingDelete?.kind === 'item'
            ? pendingDelete.restrictedReason
            : quotationDeleteRestriction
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
