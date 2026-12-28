import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { sortCustomersBySerial } from '../../lib/customerSort'
import { derivePaymentSummary, formatINR } from '../../lib/currency'
import type {
  Customer,
  Generator,
  InvoiceStatus,
  Payment,
  PaymentStatus,
  RepairInvoice,
  VisitView,
} from '../../types/database'
import { StatusBadge, formatStatusLabel } from '../../components/StatusBadge'
import { PaginationBar } from '../../components/PaginationBar'
import { ConfirmDeleteModal } from '../../components/ConfirmDeleteModal'
import { DeleteActionButton } from '../../components/DeleteActionButton'
import {
  deleteRepairInvoiceSafely,
  getRepairInvoiceDeleteRestriction,
} from '../../lib/safeDelete'
import { useToast } from '../../context/ToastContext'

const PAGE_SIZE = 25

const INVOICE_STATUSES: InvoiceStatus[] = ['draft', 'submitted', 'approved', 'rejected']
const PAYMENT_STATUSES: PaymentStatus[] = ['unpaid', 'partially_paid', 'paid']

type SortKey = 'date_desc' | 'date_asc' | 'no_asc' | 'total_desc' | 'balance_desc'

function toISTDate(ts: string): string {
  const date = new Date(ts)
  if (Number.isNaN(date.getTime())) return ts.slice(0, 10)
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

export function RepairInvoicesPage() {
  const { showToast } = useToast()
  const [invoices, setInvoices] = useState<RepairInvoice[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [generators, setGenerators] = useState<Generator[]>([])
  const [visits, setVisits] = useState<VisitView[]>([])
  const [payments, setPayments] = useState<Payment[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [paymentStatusFilter, setPaymentStatusFilter] = useState('')
  const [customerFilter, setCustomerFilter] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [sortBy, setSortBy] = useState<SortKey>('date_desc')
  const [currentPage, setCurrentPage] = useState(1)

  const [deleteTarget, setDeleteTarget] = useState<RepairInvoice | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)

  const fetchData = useCallback(async () => {
    setLoading(true)
    setError(null)

    const [invRes, custRes, genRes, payRes] = await Promise.all([
      supabase
        .from('repair_invoices')
        .select(
          'id, invoice_no, status, visit_id, contract_id, customer_id, generator_id, labour_charges, additional_charges, tax_rate, gst_type, materials_total, subtotal, cgst, sgst, igst, total, approved_at, created_at'
        )
        .order('created_at', { ascending: false }),
      supabase.from('customers').select('id, name, customer_code').order('name', { ascending: true }),
      supabase
        .from('generators')
        .select('id, customer_id, manufacturer, model, kva, serial_number, installation_date'),
      supabase.from('payments').select('id, invoice_id, amount').not('invoice_id', 'is', null),
    ])

    if (invRes.error || custRes.error || genRes.error || payRes.error) {
      setError(
        invRes.error?.message ||
          custRes.error?.message ||
          genRes.error?.message ||
          payRes.error?.message ||
          'Failed to load repair invoices.'
      )
      setInvoices([])
    } else {
      const loadedInvoices = (invRes.data ?? []) as RepairInvoice[]
      const visitIds = Array.from(
        new Set(loadedInvoices.map((i) => i.visit_id).filter((x): x is string => Boolean(x)))
      )
      let loadedVisits: VisitView[] = []
      if (visitIds.length > 0) {
        const visitRes = await supabase
          .from('v_visits')
          .select('id, visit_no, scheduled_date, contract_id')
          .in('id', visitIds)
        if (!visitRes.error && visitRes.data) {
          loadedVisits = visitRes.data as VisitView[]
        }
      }

      setInvoices(loadedInvoices)
      setCustomers(sortCustomersBySerial((custRes.data ?? []) as Customer[]))
      setGenerators((genRes.data ?? []) as Generator[])
      setVisits(loadedVisits)
      setPayments((payRes.data ?? []) as Payment[])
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

  const visitMap = useMemo(() => {
    const map = new Map<string, VisitView>()
    for (const v of visits) map.set(v.id, v)
    return map
  }, [visits])

  const paymentsByInvoice = useMemo(() => {
    const map = new Map<string, Payment[]>()
    for (const p of payments) {
      if (!p.invoice_id) continue
      const list = map.get(p.invoice_id) ?? []
      list.push(p)
      map.set(p.invoice_id, list)
    }
    return map
  }, [payments])

  const enrichedInvoices = useMemo(() => {
    return invoices.map((inv) => {
      const invPayments = paymentsByInvoice.get(inv.id) ?? []
      const paySummary = derivePaymentSummary(inv.total, invPayments)
      const invoiceDate = toISTDate(inv.approved_at || inv.created_at)
      const gstTotal = Number(inv.cgst) + Number(inv.sgst) + Number(inv.igst)
      return {
        ...inv,
        invoiceDate,
        gstTotal,
        ...paySummary,
      }
    })
  }, [invoices, paymentsByInvoice])

  const filteredInvoices = useMemo(() => {
    const q = search.trim().toLowerCase()

    const list = enrichedInvoices.filter((inv) => {
      if (statusFilter && inv.status !== statusFilter) return false
      if (paymentStatusFilter && inv.paymentStatus !== paymentStatusFilter) return false
      if (customerFilter && inv.customer_id !== customerFilter) return false
      if (dateFrom && inv.invoiceDate < dateFrom) return false
      if (dateTo && inv.invoiceDate > dateTo) return false

      if (q) {
        const cust = customerMap.get(inv.customer_id)
        const gen = inv.generator_id ? generatorMap.get(inv.generator_id) : undefined
        const fields = [
          inv.invoice_no,
          inv.status,
          inv.paymentStatus,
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
          return a.invoiceDate.localeCompare(b.invoiceDate)
        case 'no_asc':
          return (a.invoice_no ?? 'ZZZZ').localeCompare(b.invoice_no ?? 'ZZZZ')
        case 'total_desc':
          return Number(b.total) - Number(a.total)
        case 'balance_desc':
          return b.balanceDue - a.balanceDue
        case 'date_desc':
        default:
          return b.created_at.localeCompare(a.created_at)
      }
    })
  }, [
    enrichedInvoices,
    search,
    statusFilter,
    paymentStatusFilter,
    customerFilter,
    dateFrom,
    dateTo,
    sortBy,
    customerMap,
    generatorMap,
  ])

  const hasActiveFilters = Boolean(
    search || statusFilter || paymentStatusFilter || customerFilter || dateFrom || dateTo
  )

  useEffect(() => {
    setCurrentPage(1)
  }, [search, statusFilter, paymentStatusFilter, customerFilter, dateFrom, dateTo, sortBy])

  const totalPages = Math.max(1, Math.ceil(filteredInvoices.length / PAGE_SIZE))
  const safePage = Math.min(currentPage, totalPages)
  const pagedInvoices = useMemo(
    () => filteredInvoices.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredInvoices, safePage]
  )

  function resolveInvoiceRestriction(inv: RepairInvoice): string | null {
    const payCount = paymentsByInvoice.get(inv.id)?.length ?? 0
    return getRepairInvoiceDeleteRestriction(inv, payCount)
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || deleting) return
    setDeleting(true)
    setDeleteError(null)

    const result = await deleteRepairInvoiceSafely(deleteTarget)
    setDeleting(false)

    if (!result.ok) {
      setDeleteError(result.message)
      if (!result.restricted) {
        showToast(result.message, 'error')
      }
      return
    }

    setDeleteTarget(null)
    showToast(result.message, 'success')
    void fetchData()
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Repair Invoices</h2>
          <p className="text-sm text-slate-600">
            Manage repair billing, approvals, GST totals, and customer payment tracking
          </p>
        </div>
        <Link
          to="/admin/repair-invoices/new"
          className="inline-flex items-center justify-center rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 self-start sm:self-auto"
        >
          Create Repair Invoice
        </Link>
      </div>

      {/* Search & Filters */}
      <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search invoice no, customer, generator, S/N..."
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
          />

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
          >
            <option value="">All Invoice Statuses</option>
            {INVOICE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {formatStatusLabel(s)}
              </option>
            ))}
          </select>

          <select
            value={paymentStatusFilter}
            onChange={(e) => setPaymentStatusFilter(e.target.value)}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
          >
            <option value="">All Payment Statuses</option>
            {PAYMENT_STATUSES.map((s) => (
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
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <label htmlFor="inv_from">Date from:</label>
            <input
              id="inv_from"
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <label htmlFor="inv_to">to:</label>
            <input
              id="inv_to"
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-600 ml-auto">
            <label htmlFor="sort_inv">Sort:</label>
            <select
              id="sort_inv"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
            >
              <option value="date_desc">Date (Newest)</option>
              <option value="date_asc">Date (Oldest)</option>
              <option value="no_asc">Invoice No (A-Z)</option>
              <option value="total_desc">Grand Total (High-Low)</option>
              <option value="balance_desc">Balance Due (High-Low)</option>
            </select>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearch('')
                setStatusFilter('')
                setPaymentStatusFilter('')
                setCustomerFilter('')
                setDateFrom('')
                setDateTo('')
              }}
              className="text-xs font-medium text-slate-600 hover:text-slate-900 underline cursor-pointer"
            >
              Clear filters
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">Loading repair invoices...</p>
        </div>
      ) : error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 flex items-center justify-between gap-4">
          <p className="text-sm text-red-700">Failed to load repair invoices: {error}</p>
          <button
            type="button"
            onClick={() => void fetchData()}
            className="rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : invoices.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">No repair invoices found.</p>
          <Link
            to="/admin/repair-invoices/new"
            className="mt-3 inline-block rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            Create your first repair invoice
          </Link>
        </div>
      ) : filteredInvoices.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">No repair invoices match the selected filters.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Invoice No</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Generator</th>
                <th className="px-4 py-3">Visit</th>
                <th className="px-4 py-3 text-right">Subtotal</th>
                <th className="px-4 py-3 text-right">GST</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-right">Paid</th>
                <th className="px-4 py-3 text-right">Balance</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {pagedInvoices.map((inv) => {
                const cust = customerMap.get(inv.customer_id)
                const gen = inv.generator_id ? generatorMap.get(inv.generator_id) : undefined
                const visit = inv.visit_id ? visitMap.get(inv.visit_id) : undefined

                return (
                  <tr key={inv.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">
                      <Link
                        to={`/admin/repair-invoices/${inv.id}`}
                        className="underline decoration-slate-300 hover:decoration-slate-900"
                      >
                        {inv.invoice_no || 'Pending No.'}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      {inv.invoiceDate}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {cust ? (
                        <Link to={`/admin/customers/${cust.id}`} className="hover:underline">
                          {cust.name}
                        </Link>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {gen
                        ? [gen.manufacturer, gen.model, gen.kva ? `${gen.kva} kVA` : null]
                            .filter(Boolean)
                            .join(' · ') || '—'
                        : '—'}
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      {visit ? (
                        <Link to={`/admin/visits/${visit.id}`} className="hover:underline">
                          Visit #{visit.visit_no}
                        </Link>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-700 whitespace-nowrap">
                      {formatINR(inv.subtotal)}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-700 whitespace-nowrap">
                      {formatINR(inv.gstTotal)}
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-slate-900 whitespace-nowrap">
                      {formatINR(inv.total)}
                    </td>
                    <td className="px-4 py-3 text-right text-emerald-700 whitespace-nowrap">
                      {formatINR(inv.amountPaid)}
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-slate-900 whitespace-nowrap">
                      {formatINR(inv.balanceDue)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="flex flex-col gap-1 items-start">
                        <StatusBadge status={inv.status} />
                        {inv.status === 'approved' && <StatusBadge status={inv.paymentStatus} />}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-3">
                      <Link
                        to={`/admin/repair-invoices/${inv.id}`}
                        className="text-slate-700 hover:text-slate-900 font-medium"
                      >
                        View
                      </Link>
                      {inv.status !== 'approved' && (
                        <Link
                          to={`/admin/repair-invoices/${inv.id}/edit`}
                          className="text-slate-700 hover:text-slate-900 font-medium"
                        >
                          Edit
                        </Link>
                      )}
                      <Link
                        to={`/admin/repair-invoices/${inv.id}/pdf`}
                        className="text-slate-700 hover:text-slate-900 font-medium"
                      >
                        PDF
                      </Link>
                      <DeleteActionButton
                        recordLabel={inv.invoice_no || 'Draft Repair Invoice'}
                        restrictedReason={resolveInvoiceRestriction(inv)}
                        onClick={() => {
                          setDeleteError(null)
                          setDeleteTarget(inv)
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

      {!loading && !error && filteredInvoices.length > 0 && (
        <PaginationBar
          currentPage={safePage}
          totalItems={filteredInvoices.length}
          pageSize={PAGE_SIZE}
          onPageChange={setCurrentPage}
          itemLabel="repair invoices"
        />
      )}

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        recordName={deleteTarget ? deleteTarget.invoice_no || 'Draft Repair Invoice' : 'Repair Invoice'}
        recordDetails={
          deleteTarget
            ? `Customer: ${customerMap.get(deleteTarget.customer_id)?.name ?? '—'} · Total: ₹ ${formatINR(deleteTarget.total)}`
            : null
        }
        restrictedReason={deleteTarget ? resolveInvoiceRestriction(deleteTarget) : null}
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
