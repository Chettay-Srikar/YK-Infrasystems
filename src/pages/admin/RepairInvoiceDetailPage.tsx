import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { supabase } from '../../lib/supabase'
import { formatTimestampIST, getTodayIST } from '../../lib/date'
import { amountToIndianWords, derivePaymentSummary, formatINR } from '../../lib/currency'
import { emitInventoryUpdated } from '../../lib/inventoryAlerts'
import { parseInvoiceItemMeta } from '../../lib/invoiceItemMeta'
import { parseInvoiceTermsAndRemarks } from '../../lib/invoiceTerms'
import type {
  CompanySettings,
  Customer,
  Generator,
  InvoiceItem,
  Payment,
  Profile,
  RepairInvoice,
  VisitReport,
  VisitView,
} from '../../types/database'
import { StatusBadge } from '../../components/StatusBadge'
import { ConfirmDeleteModal } from '../../components/ConfirmDeleteModal'
import { DeleteActionButton } from '../../components/DeleteActionButton'
import {
  deleteInvoiceItemSafely,
  deleteRepairInvoiceSafely,
  getRepairInvoiceDeleteRestriction,
} from '../../lib/safeDelete'
import { useToast } from '../../context/ToastContext'

const PAYMENT_MODES = ['UPI', 'Bank Transfer (NEFT/RTGS/IMPS)', 'Cash', 'Cheque', 'Card', 'Other']

export function RepairInvoiceDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { showToast } = useToast()

  const [invoice, setInvoice] = useState<RepairInvoice | null>(null)
  const [items, setItems] = useState<InvoiceItem[]>([])
  const [customer, setCustomer] = useState<Customer | null>(null)
  const [generator, setGenerator] = useState<Generator | null>(null)
  const [visit, setVisit] = useState<VisitView | null>(null)
  const [visitReport, setVisitReport] = useState<VisitReport | null>(null)
  const [payments, setPayments] = useState<Payment[]>([])
  const [profilesMap, setProfilesMap] = useState<Map<string, Profile>>(new Map())
  const [company, setCompany] = useState<CompanySettings | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [actionError, setActionError] = useState<string | null>(null)
  const [actionSuccess, setActionSuccess] = useState<string | null>(null)

  // Approve & Reject modals
  const [confirmApproveOpen, setConfirmApproveOpen] = useState(false)
  const [approving, setApproving] = useState(false)
  const [rejectModalOpen, setRejectModalOpen] = useState(false)
  const [rejectionReason, setRejectionReason] = useState('')
  const [rejecting, setRejecting] = useState(false)

  // Record Payment modal
  const [paymentModalOpen, setPaymentModalOpen] = useState(false)
  const [payAmount, setPayAmount] = useState('')
  const [payDate, setPayDate] = useState(getTodayIST())
  const [payMethod, setPayMethod] = useState('UPI')
  const [payReference, setPayReference] = useState('')
  const [payNotes, setPayNotes] = useState('')
  const [payFormError, setPayFormError] = useState<string | null>(null)
  const [recordingPayment, setRecordingPayment] = useState(false)

  const [pendingDelete, setPendingDelete] = useState<
    | { kind: 'invoice' }
    | { kind: 'item'; item: InvoiceItem; restrictedReason: string | null }
    | { kind: 'payment'; payment: Payment; restrictedReason: string }
    | null
  >(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)

  const fetchInvoiceDetails = useCallback(async () => {
    if (!id) {
      setError('Invalid repair invoice ID.')
      setLoading(false)
      return
    }

    setLoading(true)
    setError(null)

    const { data: invData, error: invError } = await supabase
      .from('repair_invoices')
      .select('*')
      .eq('id', id)
      .maybeSingle()

    if (invError) {
      setError(invError.message)
      setInvoice(null)
      setLoading(false)
      return
    }

    if (!invData) {
      setError('Repair invoice not found.')
      setInvoice(null)
      setLoading(false)
      return
    }

    const inv = invData as RepairInvoice
    setInvoice(inv)

    const [itemsRes, custRes, genRes, visitRes, reportRes, payRes, profilesRes, companyRes] =
      await Promise.all([
        supabase.from('invoice_items').select('*').eq('invoice_id', inv.id),
        supabase
          .from('customers')
          .select(
            'id, customer_code, name, contact_person, phone, email, address, state, pincode, gst_no, site_location'
          )
          .eq('id', inv.customer_id)
          .maybeSingle(),
        inv.generator_id
          ? supabase
              .from('generators')
              .select('id, customer_id, manufacturer, model, kva, serial_number, installation_date')
              .eq('id', inv.generator_id)
              .maybeSingle()
          : Promise.resolve({ data: null, error: null }),
        inv.visit_id
          ? supabase.from('v_visits').select('*').eq('id', inv.visit_id).maybeSingle()
          : Promise.resolve({ data: null, error: null }),
        inv.visit_id
          ? supabase.from('visit_reports').select('*').eq('visit_id', inv.visit_id).maybeSingle()
          : Promise.resolve({ data: null, error: null }),
        supabase
          .from('payments')
          .select('*')
          .eq('invoice_id', inv.id)
          .order('paid_on', { ascending: false }),
        supabase.from('profiles').select('id, full_name, phone, role, is_active'),
        supabase.from('company_settings').select('*').eq('id', 1).maybeSingle(),
      ])

    if (itemsRes.error || custRes.error || payRes.error) {
      setError(
        itemsRes.error?.message ||
          custRes.error?.message ||
          payRes.error?.message ||
          'Failed to load related invoice details.'
      )
    } else {
      setItems((itemsRes.data ?? []) as InvoiceItem[])
      setCustomer((custRes.data as Customer | null) ?? null)
      setGenerator((genRes.data as Generator | null) ?? null)
      setVisit((visitRes.data as VisitView | null) ?? null)
      setVisitReport((reportRes.data as VisitReport | null) ?? null)
      setPayments((payRes.data ?? []) as Payment[])
      setCompany((companyRes.data as CompanySettings | null) ?? null)

      const pMap = new Map<string, Profile>()
      for (const p of (profilesRes.data ?? []) as Profile[]) {
        pMap.set(p.id, p)
      }
      setProfilesMap(pMap)
    }

    setLoading(false)
  }, [id])

  useEffect(() => {
    void fetchInvoiceDetails()
  }, [fetchInvoiceDetails])

  async function handleApprove() {
    if (!invoice || approving) return
    setApproving(true)
    setActionError(null)
    setActionSuccess(null)

    const { data, error: rpcError } = await supabase.rpc('approve_repair_invoice_with_stock', {
      p_invoice_id: invoice.id,
    })

    setApproving(false)
    setConfirmApproveOpen(false)

    if (rpcError) {
      setActionError(rpcError.message || 'Failed to approve repair invoice.')
      return
    }

    const result = (data as { already_approved?: boolean; deducted_count?: number } | null) ?? null
    if (result?.already_approved) {
      setActionSuccess('This repair invoice is already approved. No additional stock was deducted.')
    } else if (result && (result.deducted_count ?? 0) > 0) {
      emitInventoryUpdated()
      setActionSuccess(
        `Repair invoice approved! Inventory stock updated for ${result.deducted_count} linked ${result.deducted_count === 1 ? 'material' : 'materials'} and the invoice is now frozen.`
      )
    } else {
      setActionSuccess(
        'Repair invoice approved! The invoice is now frozen.'
      )
    }
    void fetchInvoiceDetails()
  }

  async function handleReject(e: FormEvent) {
    e.preventDefault()
    if (!invoice || rejecting) return
    const trimmed = rejectionReason.trim()
    if (!trimmed) {
      setActionError('Please enter a rejection reason.')
      return
    }

    setRejecting(true)
    setActionError(null)
    setActionSuccess(null)

    const { error: updateError } = await supabase
      .from('repair_invoices')
      .update({ status: 'rejected', rejection_reason: trimmed })
      .eq('id', invoice.id)

    setRejecting(false)
    setRejectModalOpen(false)

    if (updateError) {
      setActionError(updateError.message || 'Failed to reject invoice.')
      return
    }

    setRejectionReason('')
    setActionSuccess('Repair invoice marked as rejected.')
    void fetchInvoiceDetails()
  }

  async function handleRecordPayment(e: FormEvent) {
    e.preventDefault()
    if (!invoice || recordingPayment) return
    setPayFormError(null)

    if (invoice.status !== 'approved') {
      setPayFormError('Payments can only be recorded against approved invoices.')
      return
    }

    const { balanceDue } = derivePaymentSummary(invoice.total, payments)
    const parsedAmount = Math.round(Number(payAmount) * 100) / 100

    if (payAmount.trim() === '' || Number.isNaN(parsedAmount) || parsedAmount <= 0) {
      setPayFormError('Payment amount must be greater than 0.')
      return
    }

    if (parsedAmount > balanceDue + 0.001) {
      setPayFormError(
        `Payment amount (₹${formatINR(parsedAmount)}) cannot exceed the remaining balance due (₹${formatINR(balanceDue)}).`
      )
      return
    }

    if (!payDate) {
      setPayFormError('Payment date is required.')
      return
    }

    setRecordingPayment(true)

    const { error: insertError } = await supabase.from('payments').insert({
      customer_id: invoice.customer_id,
      invoice_id: invoice.id,
      contract_id: invoice.contract_id,
      amount: parsedAmount,
      paid_on: payDate,
      method: payMethod.trim() || null,
      reference: payReference.trim() || null,
      notes: payNotes.trim() || null,
      recorded_by: user?.id ?? null,
    })

    setRecordingPayment(false)

    if (insertError) {
      setPayFormError(insertError.message || 'Failed to record payment.')
      return
    }

    setPaymentModalOpen(false)
    setPayAmount('')
    setPayReference('')
    setPayNotes('')
    setActionSuccess(`Payment of ₹${formatINR(parsedAmount)} recorded successfully.`)
    void fetchInvoiceDetails()
  }

  async function handleConfirmDelete() {
    if (!invoice || !pendingDelete || deleting || pendingDelete.kind === 'payment') return
    setDeleting(true)
    setDeleteError(null)

    const hasNonItemCharges =
      Number(invoice.labour_charges) > 0 || Number(invoice.additional_charges) > 0

    const result =
      pendingDelete.kind === 'invoice'
        ? await deleteRepairInvoiceSafely(invoice)
        : await deleteInvoiceItemSafely(
            pendingDelete.item.id,
            pendingDelete.item.name,
            invoice.status,
            items.length,
            hasNonItemCharges
          )

    setDeleting(false)

    if (!result.ok) {
      setDeleteError(result.message)
      if (!result.restricted) {
        showToast(result.message, 'error')
      }
      return
    }

    const wasInvoice = pendingDelete.kind === 'invoice'
    setPendingDelete(null)
    showToast(result.message, 'success')

    if (wasInvoice) {
      navigate('/admin/repair-invoices')
    } else {
      setActionSuccess(result.message)
      void fetchInvoiceDetails()
    }
  }

  if (loading) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
        <p className="text-sm text-slate-600">Loading repair invoice details...</p>
      </div>
    )
  }

  if (error || !invoice) {
    return (
      <div className="space-y-4">
        <Link to="/admin/repair-invoices" className="text-sm text-slate-600 hover:text-slate-900">
          ← Back to Repair Invoices
        </Link>
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 flex items-center justify-between gap-4">
          <p className="text-sm text-red-700">{error || 'Repair invoice not found.'}</p>
          <button
            type="button"
            onClick={() => void fetchInvoiceDetails()}
            className="rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      </div>
    )
  }

  const isApproved = invoice.status === 'approved'
  const canApproveOrReject = invoice.status === 'draft' || invoice.status === 'submitted'
  const { amountPaid, balanceDue, paymentStatus } = derivePaymentSummary(invoice.total, payments)
  const halfTaxRate = Number(invoice.tax_rate) / 2
  const approver = invoice.approved_by ? profilesMap.get(invoice.approved_by) : null
  const invoiceDeleteRestriction = getRepairInvoiceDeleteRestriction(invoice, payments.length)
  const hasNonItemCharges =
    Number(invoice.labour_charges) > 0 || Number(invoice.additional_charges) > 0

  return (
    <div className="space-y-6">
      <div>
        <Link to="/admin/repair-invoices" className="text-sm text-slate-600 hover:text-slate-900">
          ← Back to Repair Invoices
        </Link>

        <div className="mt-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-xl font-semibold text-slate-900">
              {invoice.invoice_no || 'Draft Repair Invoice'}
            </h2>
            <StatusBadge status={invoice.status} />
            {isApproved && <StatusBadge status={paymentStatus} />}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={`/admin/repair-invoices/${invoice.id}/pdf`}
              className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
            >
              Preview / Print PDF
            </Link>

            {!isApproved && (
              <Link
                to={`/admin/repair-invoices/${invoice.id}/edit`}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Edit
              </Link>
            )}

            {canApproveOrReject && (
              <>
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
                  Approve Invoice
                </button>
                <button
                  type="button"
                  disabled={rejecting}
                  onClick={() => {
                    setActionError(null)
                    setActionSuccess(null)
                    setRejectionReason(invoice.rejection_reason ?? '')
                    setRejectModalOpen(true)
                  }}
                  className="rounded-md border border-red-300 bg-white px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 cursor-pointer"
                >
                  Reject
                </button>
              </>
            )}

            {isApproved && balanceDue > 0 && (
              <button
                type="button"
                onClick={() => {
                  setPayFormError(null)
                  setPayAmount(String(balanceDue))
                  setPayDate(getTodayIST())
                  setPaymentModalOpen(true)
                }}
                className="rounded-md bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 cursor-pointer"
              >
                Record Payment
              </button>
            )}

            <DeleteActionButton
              variant="button"
              label="Delete"
              recordLabel={invoice.invoice_no || 'Draft Repair Invoice'}
              restrictedReason={invoiceDeleteRestriction}
              onClick={() => {
                setDeleteError(null)
                setPendingDelete({ kind: 'invoice' })
              }}
            />
          </div>
        </div>
      </div>

      {isApproved && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <strong>Approved & Immutable:</strong> Invoice <strong>{invoice.invoice_no}</strong> was
          approved on {formatTimestampIST(invoice.approved_at)}
          {approver?.full_name ? ` by ${approver.full_name}` : ''}. Line items and financial totals
          are permanently locked by the database.
        </div>
      )}

      {invoice.status === 'rejected' && invoice.rejection_reason && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <strong>Rejection Reason:</strong> {invoice.rejection_reason}
        </div>
      )}

      {!company && (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
          Note: Populate <code className="font-mono">company_settings</code> (id = 1) in Supabase
          to include company letterhead, GSTIN, and bank details in the printed PDF.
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

      {/* Payment Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Grand Total</p>
          <p className="mt-1 text-2xl font-semibold text-slate-900">₹ {formatINR(invoice.total)}</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Total Paid</p>
          <p className="mt-1 text-2xl font-semibold text-emerald-700">₹ {formatINR(amountPaid)}</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Balance Due</p>
          <p className="mt-1 text-2xl font-semibold text-slate-900">₹ {formatINR(balanceDue)}</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Payment Status
          </p>
          <div className="mt-2">
            <StatusBadge status={paymentStatus} />
          </div>
        </div>
      </div>

      {/* Customer, Generator, Linked Visit */}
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
                <dt className="text-xs text-slate-500">Phone</dt>
                <dd className="text-slate-800">{customer.phone || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">GST No</dt>
                <dd className="text-slate-800">{customer.gst_no || '—'}</dd>
              </div>
              <div>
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
              <div>
                <dt className="text-xs text-slate-500">Installation Date</dt>
                <dd className="text-slate-800">{generator.installation_date || '—'}</dd>
              </div>
            </dl>
          ) : (
            <p className="text-sm text-slate-500">No generator linked to this invoice.</p>
          )}
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-base font-semibold text-slate-900">Linked Visit & Report</h3>
            {visit && (
              <Link
                to={`/admin/visits/${visit.id}`}
                className="text-xs font-medium text-slate-700 hover:text-slate-900 underline"
              >
                View Visit
              </Link>
            )}
          </div>
          {visit ? (
            <dl className="space-y-2 text-sm">
              <div>
                <dt className="text-xs text-slate-500">Visit</dt>
                <dd className="font-medium text-slate-900">
                  Visit #{visit.visit_no} ({visit.scheduled_date})
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Visit Status</dt>
                <dd className="mt-0.5">
                  <StatusBadge status={visit.effective_status} />
                </dd>
              </div>
              {visitReport && (
                <div>
                  <dt className="text-xs text-slate-500">Service Report Remarks</dt>
                  <dd className="text-slate-800 line-clamp-3">{visitReport.remarks || '—'}</dd>
                </div>
              )}
            </dl>
          ) : (
            <p className="text-sm text-slate-500">Standalone repair (no service visit linked).</p>
          )}
        </section>
      </div>

      {/* Repair Notes */}
      {(() => {
        const cleanRemarks = parseInvoiceTermsAndRemarks(invoice, company).remarks
        if (!invoice.repair_description && !cleanRemarks) return null
        return (
          <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-3 text-sm">
            <h3 className="text-base font-semibold text-slate-900">Repair Description & Notes</h3>
            {invoice.repair_description && (
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Description
                </p>
                <p className="mt-1 text-slate-800 whitespace-pre-wrap">
                  {invoice.repair_description}
                </p>
              </div>
            )}
            {cleanRemarks && (
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Remarks / Notes
                </p>
                <p className="mt-1 text-slate-800 whitespace-pre-wrap">{cleanRemarks}</p>
              </div>
            )}
          </section>
        )
      })()}

      {/* Itemized Charges & Totals */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-6 py-4">
          <h3 className="text-base font-semibold text-slate-900">Itemized Charges & GST</h3>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3 w-14">S.No</th>
                <th className="px-4 py-3">Item & Description</th>
                <th className="px-4 py-3">Part No.</th>
                <th className="px-4 py-3">HSN</th>
                <th className="px-4 py-3 text-right">Qty</th>
                <th className="px-4 py-3 text-right">Unit Price</th>
                <th className="px-4 py-3 text-right">Line Total</th>
                {!isApproved && <th className="px-4 py-3 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {items.length === 0 ? (
                <tr>
                  <td colSpan={isApproved ? 7 : 8} className="px-4 py-5 text-center text-slate-500">
                    No spare parts or material items listed.
                  </td>
                </tr>
              ) : (
                items.map((item, idx) => {
                  const meta = parseInvoiceItemMeta(item)
                  const itemRestriction =
                    items.length <= 1 && !hasNonItemCharges
                      ? 'Cannot delete the only line item when labour and additional charges are ₹0. Add charges or delete the draft invoice instead.'
                      : null
                  return (
                    <tr key={item.id}>
                      <td className="px-4 py-3 text-slate-600">{idx + 1}</td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{item.name}</p>
                        {meta.notes && (
                          <p className="text-xs text-slate-600">{meta.notes}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-700">{meta.partNo || '—'}</td>
                      <td className="px-4 py-3 text-slate-700">{meta.hsn || '—'}</td>
                      <td className="px-4 py-3 text-right text-slate-800">{item.quantity}</td>
                      <td className="px-4 py-3 text-right text-slate-800 whitespace-nowrap">
                        {formatINR(item.unit_price)}
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-slate-900 whitespace-nowrap">
                        {formatINR(item.line_total)}
                      </td>
                      {!isApproved && (
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <DeleteActionButton
                            recordLabel={item.name}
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
        </div>

        <div className="border-t border-slate-200 bg-slate-50 px-6 py-4 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="text-xs text-slate-600">
            <p className="font-semibold uppercase tracking-wide text-slate-500">Amount in Words</p>
            <p className="mt-1 text-sm font-medium text-slate-900">
              INR {amountToIndianWords(invoice.total)}
            </p>
          </div>

          <dl className="w-full sm:w-80 space-y-1.5 text-sm">
            <div className="flex justify-between">
              <dt className="text-slate-600">Materials Total</dt>
              <dd className="text-slate-900">{formatINR(invoice.materials_total)}</dd>
            </div>
            {Number(invoice.labour_charges) > 0 && (
              <div className="flex justify-between">
                <dt className="text-slate-600">Labour Charges</dt>
                <dd className="text-slate-900">{formatINR(invoice.labour_charges)}</dd>
              </div>
            )}
            <div className="flex justify-between">
              <dt className="text-slate-600">Additional Charges</dt>
              <dd className="text-slate-900">{formatINR(invoice.additional_charges)}</dd>
            </div>
            <div className="flex justify-between pt-1.5 border-t border-slate-200 font-medium">
              <dt className="text-slate-700">Subtotal</dt>
              <dd className="text-slate-900">{formatINR(invoice.subtotal)}</dd>
            </div>

            {invoice.gst_type === 'intra_state' ? (
              <>
                <div className="flex justify-between">
                  <dt className="text-slate-600">CGST ({halfTaxRate}%)</dt>
                  <dd className="text-slate-900">{formatINR(invoice.cgst)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-600">SGST ({halfTaxRate}%)</dt>
                  <dd className="text-slate-900">{formatINR(invoice.sgst)}</dd>
                </div>
              </>
            ) : (
              <div className="flex justify-between">
                <dt className="text-slate-600">IGST ({invoice.tax_rate}%)</dt>
                <dd className="text-slate-900">{formatINR(invoice.igst)}</dd>
              </div>
            )}

            <div className="flex justify-between pt-2 border-t border-slate-300 text-base font-semibold text-slate-900">
              <dt>Grand Total (INR)</dt>
              <dd>₹ {formatINR(invoice.total)}</dd>
            </div>
          </dl>
        </div>
      </section>

      {/* Payments Recorded Section */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Payment History</h3>
            <p className="text-xs text-slate-500">
              Recorded payments against this invoice (partial and multiple payments supported)
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Link
              to="/admin/payments?tab=ledger"
              className="text-xs font-medium text-slate-700 hover:text-slate-900 underline"
            >
              View Payments Ledger →
            </Link>
            {isApproved && balanceDue > 0 && (
              <button
                type="button"
                onClick={() => {
                  setPayFormError(null)
                  setPayAmount(String(balanceDue))
                  setPayDate(getTodayIST())
                  setPaymentModalOpen(true)
                }}
                className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 cursor-pointer"
              >
                + Record Payment
              </button>
            )}
          </div>
        </div>

        {!isApproved && (
          <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
            Approve this repair invoice first before recording customer payments.
          </div>
        )}

        {payments.length === 0 ? (
          <div className="p-6 text-center">
            <p className="text-sm text-slate-500">No payments recorded for this invoice yet.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Payment Date</th>
                  <th className="px-4 py-3">Mode</th>
                  <th className="px-4 py-3">Reference</th>
                  <th className="px-4 py-3">Notes</th>
                  <th className="px-4 py-3">Recorded By</th>
                  <th className="px-4 py-3 text-right">Amount (INR)</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {payments.map((p) => {
                  const recorder = p.recorded_by ? profilesMap.get(p.recorded_by) : null
                  const payRestriction =
                    'Recorded payment entries are protected financial ledger records and cannot be deleted to preserve invoice settlement history.'
                  return (
                    <tr key={p.id}>
                      <td className="px-4 py-3 text-slate-900 whitespace-nowrap">{p.paid_on}</td>
                      <td className="px-4 py-3 text-slate-700">{p.method || '—'}</td>
                      <td className="px-4 py-3 text-slate-700">{p.reference || '—'}</td>
                      <td className="px-4 py-3 text-slate-700">{p.notes || '—'}</td>
                      <td className="px-4 py-3 text-slate-600">
                        {recorder?.full_name || '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-emerald-700 whitespace-nowrap">
                        ₹ {formatINR(p.amount)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <DeleteActionButton
                          recordLabel={`Payment ₹${formatINR(p.amount)}`}
                          restrictedReason={payRestriction}
                          onClick={() => {
                            setDeleteError(null)
                            setPendingDelete({
                              kind: 'payment',
                              payment: p,
                              restrictedReason: payRestriction,
                            })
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
      </section>

      {/* Approve Confirmation Dialog */}
      {confirmApproveOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-lg bg-white border border-slate-200 shadow-lg p-6 space-y-4">
            <h3 className="text-lg font-semibold text-slate-900">Approve Repair Invoice</h3>
            <p className="text-sm text-slate-600">
              Approve this repair invoice for{' '}
              <span className="font-semibold text-slate-900">₹ {formatINR(invoice.total)}</span>?
            </p>
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md p-3">
              Approving will automatically generate the official invoice number (INV-XXXXX) and
              permanently freeze the invoice and its items.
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

      {/* Reject Modal */}
      {rejectModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-lg bg-white border border-slate-200 shadow-lg p-6 space-y-4">
            <h3 className="text-lg font-semibold text-slate-900">Reject Repair Invoice</h3>
            <form onSubmit={handleReject} className="space-y-4">
              <div>
                <label
                  htmlFor="rejection_reason"
                  className="block text-sm font-medium text-slate-700 mb-1"
                >
                  Rejection Reason <span className="text-red-600">*</span>
                </label>
                <textarea
                  id="rejection_reason"
                  rows={3}
                  required
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  disabled={rejecting}
                  placeholder="Enter reason for rejecting this invoice..."
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  disabled={rejecting}
                  onClick={() => setRejectModalOpen(false)}
                  className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={rejecting}
                  className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                >
                  {rejecting ? 'Rejecting...' : 'Confirm Reject'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Record Payment Modal */}
      {paymentModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-lg bg-white border border-slate-200 shadow-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-900">Record Payment</h3>
              <span className="text-xs font-medium text-slate-600">
                Balance Due: ₹ {formatINR(balanceDue)}
              </span>
            </div>

            {payFormError && (
              <div
                role="alert"
                className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
              >
                {payFormError}
              </div>
            )}

            <form onSubmit={handleRecordPayment} className="space-y-3">
              <div>
                <label htmlFor="pay_amount" className="block text-sm font-medium text-slate-700 mb-1">
                  Amount (INR) <span className="text-red-600">*</span>
                </label>
                <input
                  id="pay_amount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={balanceDue}
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  disabled={recordingPayment}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="pay_date" className="block text-sm font-medium text-slate-700 mb-1">
                  Payment Date <span className="text-red-600">*</span>
                </label>
                <input
                  id="pay_date"
                  type="date"
                  required
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  disabled={recordingPayment}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="pay_method" className="block text-sm font-medium text-slate-700 mb-1">
                  Payment Mode
                </label>
                <select
                  id="pay_method"
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value)}
                  disabled={recordingPayment}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                >
                  {PAYMENT_MODES.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="pay_ref" className="block text-sm font-medium text-slate-700 mb-1">
                  Transaction / Reference No
                </label>
                <input
                  id="pay_ref"
                  type="text"
                  value={payReference}
                  onChange={(e) => setPayReference(e.target.value)}
                  disabled={recordingPayment}
                  placeholder="UTR / UPI Ref / Cheque No"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="pay_notes" className="block text-sm font-medium text-slate-700 mb-1">
                  Notes
                </label>
                <textarea
                  id="pay_notes"
                  rows={2}
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  disabled={recordingPayment}
                  placeholder="Optional payment notes..."
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  disabled={recordingPayment}
                  onClick={() => setPaymentModalOpen(false)}
                  className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={recordingPayment}
                  className="rounded-md bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                >
                  {recordingPayment ? 'Recording...' : 'Save Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDeleteModal
        open={Boolean(pendingDelete)}
        recordName={
          pendingDelete?.kind === 'item'
            ? pendingDelete.item.name
            : pendingDelete?.kind === 'payment'
              ? `Payment (₹ ${formatINR(pendingDelete.payment.amount)})`
              : invoice.invoice_no || 'Draft Repair Invoice'
        }
        recordDetails={
          pendingDelete?.kind === 'item'
            ? `Qty: ${pendingDelete.item.quantity} ${pendingDelete.item.unit} · Line Total: ₹ ${formatINR(pendingDelete.item.line_total)}`
            : pendingDelete?.kind === 'payment'
              ? `Paid on: ${pendingDelete.payment.paid_on} · Reference: ${pendingDelete.payment.reference || '—'}`
              : customer
                ? `Customer: ${customer.name} · Grand Total: ₹ ${formatINR(invoice.total)}`
                : null
        }
        restrictedReason={
          pendingDelete?.kind === 'item'
            ? pendingDelete.restrictedReason
            : pendingDelete?.kind === 'payment'
              ? pendingDelete.restrictedReason
              : invoiceDeleteRestriction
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
