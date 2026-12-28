import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { sortCustomersBySerial } from '../../lib/customerSort'
import type { Customer, Generator, Quotation, QuotationStatus, QuotationType } from '../../types/database'
import { StatusBadge, formatStatusLabel } from '../../components/StatusBadge'
import { PaginationBar } from '../../components/PaginationBar'
import { ConfirmDeleteModal } from '../../components/ConfirmDeleteModal'
import { DeleteActionButton } from '../../components/DeleteActionButton'
import { QuotationTypeSelectModal } from '../../components/QuotationTypeSelectModal'
import { deleteQuotationSafely, getQuotationDeleteRestriction } from '../../lib/safeDelete'
import { getQuotationType, parseNormalQuotationSnapshot } from '../../lib/normalQuotation'
import { useToast } from '../../context/ToastContext'

const PAGE_SIZE = 25

const QUOTATION_STATUSES: QuotationStatus[] = ['draft', 'sent', 'approved', 'rejected', 'expired']

type SortKey = 'date_desc' | 'date_asc' | 'no_asc' | 'no_desc' | 'total_desc'

export function QuotationsPage() {
  const navigate = useNavigate()
  const { showToast } = useToast()
  const [quotations, setQuotations] = useState<Quotation[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [generators, setGenerators] = useState<Generator[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState<'' | QuotationType>('')
  const [statusFilter, setStatusFilter] = useState('')
  const [customerFilter, setCustomerFilter] = useState('')
  const [sortBy, setSortBy] = useState<SortKey>('date_desc')
  const [currentPage, setCurrentPage] = useState(1)
  const [typeModalOpen, setTypeModalOpen] = useState(false)

  const [confirmApprove, setConfirmApprove] = useState<Quotation | null>(null)
  const [approving, setApproving] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [actionSuccess, setActionSuccess] = useState<string | null>(null)

  const [deleteTarget, setDeleteTarget] = useState<Quotation | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)

  const fetchData = useCallback(async () => {
    setLoading(true)
    setError(null)

    const [qRes, custRes, genRes] = await Promise.all([
      supabase
        .from('quotations')
        .select(
          'id, quotation_no, quotation_type, version, parent_quotation_id, status, customer_id, generator_id, quote_date, start_date, end_date, duration_months, visits_count, tax_rate, gst_type, subtotal, cgst, sgst, igst, total, snapshot, converted_contract_id, created_at'
        )
        .order('created_at', { ascending: false }),
      supabase.from('customers').select('id, name, customer_code').order('name', { ascending: true }),
      supabase
        .from('generators')
        .select('id, customer_id, manufacturer, model, kva, serial_number, installation_date'),
    ])

    if (qRes.error || custRes.error || genRes.error) {
      setError(
        qRes.error?.message ||
          custRes.error?.message ||
          genRes.error?.message ||
          'Failed to load quotations.'
      )
      setQuotations([])
    } else {
      setQuotations((qRes.data ?? []) as Quotation[])
      setCustomers(sortCustomersBySerial((custRes.data ?? []) as Customer[]))
      setGenerators((genRes.data ?? []) as Generator[])
    }

    setLoading(false)
  }, [])

  useEffect(() => {
    void fetchData()
  }, [fetchData])

  const customerMap = useMemo(() => {
    const map = new Map<string, Customer>()
    for (const c of customers) map.set(c.id, c)
    return map
  }, [customers])

  const generatorMap = useMemo(() => {
    const map = new Map<string, Generator>()
    for (const g of generators) map.set(g.id, g)
    return map
  }, [generators])

  const parentQuotationIds = useMemo(() => {
    const set = new Set<string>()
    for (const q of quotations) {
      if (q.parent_quotation_id) set.add(q.parent_quotation_id)
    }
    return set
  }, [quotations])

  function resolveQuotationRestriction(q: Quotation): string | null {
    const base = getQuotationDeleteRestriction(q)
    if (base) return base
    if (parentQuotationIds.has(q.id)) {
      return 'Cannot delete this quotation because newer quotation versions depend on it.'
    }
    return null
  }

  const filteredQuotations = useMemo(() => {
    const q = search.trim().toLowerCase()

    const list = quotations.filter((item) => {
      const itemType = getQuotationType(item)
      if (typeFilter && itemType !== typeFilter) return false
      if (statusFilter && item.status !== statusFilter) return false
      if (customerFilter && item.customer_id !== customerFilter) return false

      if (q) {
        const cust = customerMap.get(item.customer_id)
        const gen = item.generator_id ? generatorMap.get(item.generator_id) : undefined
        const fields = [
          item.quotation_no,
          itemType === 'normal' ? 'normal' : 'amc',
          `v${item.version}`,
          item.status,
          cust?.name,
          cust?.customer_code,
          gen?.manufacturer,
          gen?.model,
          gen?.serial_number,
        ]
        if (!fields.some((f) => f && f.toLowerCase().includes(q))) return false
      }

      return true
    })

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case 'date_asc':
          return a.quote_date.localeCompare(b.quote_date)
        case 'no_asc':
          return a.quotation_no.localeCompare(b.quotation_no) || a.version - b.version
        case 'no_desc':
          return b.quotation_no.localeCompare(a.quotation_no) || b.version - a.version
        case 'total_desc':
          return Number(b.total) - Number(a.total)
        case 'date_desc':
        default:
          return b.quote_date.localeCompare(a.quote_date) || b.created_at.localeCompare(a.created_at)
      }
    })
  }, [quotations, search, typeFilter, statusFilter, customerFilter, sortBy, customerMap, generatorMap])

  const hasActiveFilters = Boolean(search || typeFilter || statusFilter || customerFilter)

  useEffect(() => {
    setCurrentPage(1)
  }, [search, typeFilter, statusFilter, customerFilter, sortBy])

  const totalPages = Math.max(1, Math.ceil(filteredQuotations.length / PAGE_SIZE))
  const safePage = Math.min(currentPage, totalPages)
  const pagedQuotations = useMemo(
    () => filteredQuotations.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredQuotations, safePage]
  )

  async function handleApprove() {
    if (!confirmApprove || approving) return
    setApproving(true)
    setActionError(null)
    setActionSuccess(null)

    const { data, error: rpcError } = await supabase.rpc('approve_quotation_with_stock', {
      p_quotation_id: confirmApprove.id,
    })

    setApproving(false)

    if (rpcError) {
      setActionError(rpcError.message || 'Failed to approve quotation.')
      setConfirmApprove(null)
      return
    }

    const result = (data as { already_approved?: boolean; deducted_count?: number } | null) ?? null
    const stockNote =
      result && !result.already_approved && (result.deducted_count ?? 0) > 0
        ? ` Inventory stock updated for ${result.deducted_count} linked ${result.deducted_count === 1 ? 'material' : 'materials'}.`
        : ''

    setActionSuccess(
      `Quotation ${confirmApprove.quotation_no} (v${confirmApprove.version}) has been approved and locked.${stockNote}`
    )
    setConfirmApprove(null)
    void fetchData()
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || deleting) return
    setDeleting(true)
    setDeleteError(null)

    const result = await deleteQuotationSafely(deleteTarget)
    setDeleting(false)

    if (!result.ok) {
      setDeleteError(result.message)
      if (!result.restricted) {
        showToast(result.message, 'error')
      }
      return
    }

    setDeleteTarget(null)
    setActionSuccess(result.message)
    showToast(result.message, 'success')
    void fetchData()
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Quotations</h2>
          <p className="text-sm text-slate-600">
            Create, manage, approve, and print GST quotations for AMC and generator services
          </p>
        </div>
        <button
          type="button"
          onClick={() => setTypeModalOpen(true)}
          className="inline-flex items-center justify-center rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 self-start sm:self-auto cursor-pointer"
        >
          Create Quotation
        </button>
      </div>

      {actionSuccess && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800 flex items-center justify-between">
          <span>{actionSuccess}</span>
          <button
            type="button"
            onClick={() => setActionSuccess(null)}
            className="text-xs font-medium text-emerald-700 hover:text-emerald-900 cursor-pointer"
          >
            Dismiss
          </button>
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

      {/* Search, Filter & Sort */}
      <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search quotation no, customer, generator..."
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
          />

          <select
            aria-label="Filter by Quotation Type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as '' | QuotationType)}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
          >
            <option value="">All Types</option>
            <option value="amc">AMC Quotations</option>
            <option value="normal">Normal Quotations</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
          >
            <option value="">All Statuses</option>
            {QUOTATION_STATUSES.map((s) => (
              <option key={s} value={s}>
                {formatStatusLabel(s)}
              </option>
            ))}
          </select>

          <select
            value={customerFilter}
            onChange={(e) => setCustomerFilter(e.target.value)}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
          >
            <option value="">All Customers</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
          >
            <option value="date_desc">Quote Date (Newest)</option>
            <option value="date_asc">Quote Date (Oldest)</option>
            <option value="no_desc">Quotation No (Desc)</option>
            <option value="no_asc">Quotation No (Asc)</option>
            <option value="total_desc">Total (High-Low)</option>
          </select>
        </div>

        {hasActiveFilters && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setSearch('')
                setTypeFilter('')
                setStatusFilter('')
                setCustomerFilter('')
              }}
              className="text-xs font-medium text-slate-600 hover:text-slate-900 underline cursor-pointer"
            >
              Clear filters
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">Loading quotations...</p>
        </div>
      ) : error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 flex items-center justify-between gap-4">
          <p className="text-sm text-red-700">Failed to load quotations: {error}</p>
          <button
            type="button"
            onClick={() => void fetchData()}
            className="rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : quotations.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">No quotations found.</p>
          <button
            type="button"
            onClick={() => setTypeModalOpen(true)}
            className="mt-3 inline-block rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 cursor-pointer"
          >
            Create your first quotation
          </button>
        </div>
      ) : filteredQuotations.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">No quotations match the selected filters.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Quotation No</th>
                <th className="px-4 py-3">Quote Date</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Generator</th>
                <th className="px-4 py-3">Period / Validity</th>
                <th className="px-4 py-3">Total (INR)</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {pagedQuotations.map((q) => {
                const cust = customerMap.get(q.customer_id)
                const gen = q.generator_id ? generatorMap.get(q.generator_id) : undefined
                const qType = getQuotationType(q)
                const normalSnap = qType === 'normal' ? parseNormalQuotationSnapshot(q) : null
                const isApproved = q.status === 'approved'
                const canApprove = q.status === 'draft' || q.status === 'sent'

                return (
                  <tr key={q.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">
                      <Link
                        to={`/admin/quotations/${q.id}`}
                        className="underline decoration-slate-300 hover:decoration-slate-900"
                      >
                        {q.quotation_no}
                      </Link>
                      {q.version > 1 && (
                        <span className="ml-1.5 text-xs text-slate-500">v{q.version}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">{q.quote_date}</td>
                    <td className="px-4 py-3 text-slate-700">
                      {cust ? (
                        <Link to={`/admin/customers/${cust.id}`} className="hover:underline">
                          {cust.name}
                        </Link>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {qType === 'normal' ? (
                        <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-[#2f6f5e]">
                          Normal
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                          AMC
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {gen
                        ? [
                            gen.manufacturer,
                            gen.model,
                            gen.kva !== null && gen.kva !== undefined ? `${gen.kva} kVA` : null,
                          ]
                            .filter(Boolean)
                            .join(' · ') || '—'
                        : '—'}
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap text-xs">
                      {qType === 'normal'
                        ? normalSnap?.valid_until
                          ? `Valid until ${normalSnap.valid_until}`
                          : '—'
                        : `${q.start_date} to ${q.end_date}`}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">
                      {Number(q.total).toLocaleString('en-IN', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <StatusBadge status={q.status} />
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-3">
                      <Link
                        to={`/admin/quotations/${q.id}`}
                        className="text-slate-700 hover:text-slate-900 font-medium"
                      >
                        View
                      </Link>
                      {!isApproved && (
                        <Link
                          to={`/admin/quotations/${q.id}/edit`}
                          className="text-slate-700 hover:text-slate-900 font-medium"
                        >
                          Edit
                        </Link>
                      )}
                      <Link
                        to={`/admin/quotations/${q.id}/pdf`}
                        className="text-slate-700 hover:text-slate-900 font-medium"
                      >
                        PDF
                      </Link>
                      {canApprove && (
                        <button
                          type="button"
                          onClick={() => {
                            setActionError(null)
                            setActionSuccess(null)
                            setConfirmApprove(q)
                          }}
                          className="text-emerald-700 hover:text-emerald-900 font-medium cursor-pointer"
                        >
                          Approve
                        </button>
                      )}
                      <DeleteActionButton
                        recordLabel={`${q.quotation_no} (v${q.version})`}
                        restrictedReason={resolveQuotationRestriction(q)}
                        onClick={() => {
                          setDeleteError(null)
                          setDeleteTarget(q)
                        }}
                      />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {!loading && !error && filteredQuotations.length > 0 && (
        <PaginationBar
          currentPage={safePage}
          totalItems={filteredQuotations.length}
          pageSize={PAGE_SIZE}
          onPageChange={setCurrentPage}
          itemLabel="quotations"
        />
      )}

      {/* Approve Confirmation Dialog */}
      {confirmApprove && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-lg bg-white border border-slate-200 shadow-lg p-6 space-y-4">
            <h3 className="text-lg font-semibold text-slate-900">Approve Quotation</h3>
            <p className="text-sm text-slate-600">
              Approve quotation{' '}
              <span className="font-semibold text-slate-900">
                {confirmApprove.quotation_no} (v{confirmApprove.version})
              </span>{' '}
              for{' '}
              <span className="font-semibold text-slate-900">
                INR{' '}
                {Number(confirmApprove.total).toLocaleString('en-IN', {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </span>
              ?
            </p>
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md p-3">
              Once approved, this quotation is permanently frozen by the database and cannot be
              edited. Future modifications will require creating a new version.
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={approving}
                onClick={() => setConfirmApprove(null)}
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

      <QuotationTypeSelectModal
        open={typeModalOpen}
        onClose={() => setTypeModalOpen(false)}
        onSelectType={(selectedType) => {
          setTypeModalOpen(false)
          navigate(selectedType === 'normal' ? '/admin/quotations/new/normal' : '/admin/quotations/new')
        }}
      />

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        recordName={
          deleteTarget
            ? `${deleteTarget.quotation_no} (v${deleteTarget.version})`
            : 'Quotation'
        }
        recordDetails={
          deleteTarget
            ? `Customer: ${customerMap.get(deleteTarget.customer_id)?.name ?? '—'} · Total: ₹ ${Number(deleteTarget.total).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
            : null
        }
        restrictedReason={deleteTarget ? resolveQuotationRestriction(deleteTarget) : null}
        error={deleteError}
        deleting={deleting}
        onCancel={() => {
          setDeleteTarget(null)
          setDeleteError(null)
        }}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  )
}
