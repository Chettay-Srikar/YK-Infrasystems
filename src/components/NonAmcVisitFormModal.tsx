import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { sortCustomersBySerial } from '../lib/customerSort'
import { getTodayIST } from '../lib/date'
import {
  NON_AMC_VISIT_TYPES,
  createWorkerNonAmcVisitNotification,
  formatWorkerDisplayName,
} from '../lib/nonAmcVisits'
import { getQuotationType } from '../lib/normalQuotation'
import { CustomerFormModal } from './CustomerFormModal'
import type {
  Customer,
  Generator,
  NonAmcVisit,
  NonAmcVisitPriority,
  NonAmcVisitStatus,
  NonAmcVisitType,
  Profile,
  Quotation,
  RepairInvoice,
} from '../types/database'

interface NonAmcVisitFormModalProps {
  visit?: NonAmcVisit | null
  onClose: () => void
  onSaved: (visit: NonAmcVisit, message: string) => void
}

function buildCustomerFullAddress(c: Customer | null | undefined): string {
  if (!c) return ''
  const parts = [c.site_location, c.address, c.state, c.pincode]
    .map((p) => (p ?? '').trim())
    .filter(Boolean)
  return Array.from(new Set(parts)).join(', ')
}

export function NonAmcVisitFormModal({ visit, onClose, onSaved }: NonAmcVisitFormModalProps) {
  const isEditing = Boolean(visit)

  const [customers, setCustomers] = useState<Customer[]>([])
  const [generators, setGenerators] = useState<Generator[]>([])
  const [workers, setWorkers] = useState<Profile[]>([])
  const [quotations, setQuotations] = useState<Quotation[]>([])
  const [invoices, setInvoices] = useState<RepairInvoice[]>([])
  const [loadingRefs, setLoadingRefs] = useState(true)
  const [refError, setRefError] = useState<string | null>(null)

  const [customerSearch, setCustomerSearch] = useState('')
  const [newCustomerOpen, setNewCustomerOpen] = useState(false)

  const [customerId, setCustomerId] = useState(visit?.customer_id ?? '')
  const [generatorId, setGeneratorId] = useState(visit?.generator_id ?? '')
  const [complaintDescription, setComplaintDescription] = useState(
    visit?.complaint_description ?? ''
  )
  const [visitType, setVisitType] = useState<NonAmcVisitType>(
    visit?.visit_type ?? 'emergency_breakdown'
  )
  const [priority, setPriority] = useState<NonAmcVisitPriority>(visit?.priority ?? 'urgent')
  const [scheduledDate, setScheduledDate] = useState(visit?.scheduled_date ?? getTodayIST())
  const [scheduledTime, setScheduledTime] = useState(visit?.scheduled_time ?? '')
  const [siteAddress, setSiteAddress] = useState(visit?.site_address ?? '')
  const [assignedWorkerId, setAssignedWorkerId] = useState(visit?.assigned_worker_id ?? '')
  const [quotationId, setQuotationId] = useState(visit?.quotation_id ?? '')
  const [invoiceId, setInvoiceId] = useState(visit?.invoice_id ?? '')
  const [adminRemarks, setAdminRemarks] = useState(visit?.admin_remarks ?? '')

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadRefs = useCallback(async () => {
    setLoadingRefs(true)
    setRefError(null)

    const [custRes, genRes, workerRes, quoteRes, invRes] = await Promise.all([
      supabase
        .from('customers')
        .select(
          'id, customer_code, name, contact_person, phone, email, address, state, pincode, gst_no, site_location'
        )
        .order('name', { ascending: true }),
      supabase
        .from('generators')
        .select('id, customer_id, manufacturer, model, kva, serial_number, installation_date')
        .order('manufacturer', { ascending: true }),
      supabase
        .from('profiles')
        .select('id, full_name, phone, role, is_active')
        .eq('role', 'worker')
        .eq('is_active', true)
        .order('full_name', { ascending: true }),
      supabase
        .from('quotations')
        .select('id, quotation_no, quotation_type, version, customer_id, status, snapshot')
        .order('created_at', { ascending: false }),
      supabase
        .from('repair_invoices')
        .select('id, invoice_no, customer_id, status, total')
        .order('created_at', { ascending: false }),
    ])

    if (custRes.error || genRes.error || workerRes.error) {
      setRefError(
        custRes.error?.message ||
          genRes.error?.message ||
          workerRes.error?.message ||
          'Failed to load scheduling options.'
      )
    } else {
      setCustomers(sortCustomersBySerial((custRes.data ?? []) as Customer[]))
      setGenerators((genRes.data ?? []) as Generator[])
      setWorkers((workerRes.data ?? []) as Profile[])
      setQuotations((quoteRes.data ?? []) as Quotation[])
      setInvoices((invRes.data ?? []) as RepairInvoice[])
    }

    setLoadingRefs(false)
  }, [])

  useEffect(() => {
    void loadRefs()
  }, [loadRefs])

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase()
    if (!q) return customers
    return customers.filter((c) =>
      [c.name, c.customer_code, c.phone, c.site_location].some(
        (v) => v && v.toLowerCase().includes(q)
      )
    )
  }, [customers, customerSearch])

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === customerId) ?? null,
    [customers, customerId]
  )

  const customerGenerators = useMemo(
    () => generators.filter((g) => g.customer_id === customerId),
    [generators, customerId]
  )

  const selectedGenerator = useMemo(
    () => generators.find((g) => g.id === generatorId) ?? null,
    [generators, generatorId]
  )

  const customerNormalQuotations = useMemo(
    () =>
      quotations.filter(
        (q) => q.customer_id === customerId && getQuotationType(q) === 'normal'
      ),
    [quotations, customerId]
  )

  const customerInvoices = useMemo(
    () => invoices.filter((inv) => inv.customer_id === customerId),
    [invoices, customerId]
  )

  function handleCustomerChange(nextCustomerId: string) {
    setCustomerId(nextCustomerId)
    if (!generators.some((g) => g.id === generatorId && g.customer_id === nextCustomerId)) {
      setGeneratorId('')
    }
    if (!quotations.some((q) => q.id === quotationId && q.customer_id === nextCustomerId)) {
      setQuotationId('')
    }
    if (!invoices.some((i) => i.id === invoiceId && i.customer_id === nextCustomerId)) {
      setInvoiceId('')
    }
    const cust = customers.find((c) => c.id === nextCustomerId) ?? null
    if (cust && !isEditing) {
      setSiteAddress(buildCustomerFullAddress(cust))
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (submitting) return
    setError(null)

    if (!customerId) {
      setError('Please select a customer.')
      return
    }
    if (generatorId && !generators.some((g) => g.id === generatorId && g.customer_id === customerId)) {
      setError('Selected generator does not belong to the selected customer.')
      return
    }
    const trimmedComplaint = complaintDescription.trim()
    if (!trimmedComplaint) {
      setError('Complaint description is required.')
      return
    }
    if (!scheduledDate) {
      setError('Scheduled date is required.')
      return
    }

    const nextWorkerId = assignedWorkerId || null
    const nextStatus: NonAmcVisitStatus = isEditing && visit
      ? visit.status === 'scheduled' && nextWorkerId
        ? 'assigned'
        : visit.status === 'assigned' && !nextWorkerId
          ? 'scheduled'
          : visit.status
      : nextWorkerId
        ? 'assigned'
        : 'scheduled'

    const payload = {
      customer_id: customerId,
      generator_id: generatorId || null,
      assigned_worker_id: nextWorkerId,
      complaint_description: trimmedComplaint,
      site_address: siteAddress.trim() || buildCustomerFullAddress(selectedCustomer) || null,
      scheduled_date: scheduledDate,
      scheduled_time: scheduledTime.trim() || null,
      priority,
      visit_type: visitType,
      status: nextStatus,
      quotation_id: quotationId || null,
      invoice_id: invoiceId || null,
      admin_remarks: adminRemarks.trim() || null,
    }

    setSubmitting(true)

    if (isEditing && visit) {
      const { data, error: updateError } = await supabase
        .from('non_amc_visits')
        .update(payload)
        .eq('id', visit.id)
        .select('*')
        .single()

      setSubmitting(false)

      if (updateError || !data) {
        setError(updateError?.message || 'Failed to update Non-AMC visit.')
        return
      }

      const saved = data as NonAmcVisit
      if (nextWorkerId && nextWorkerId !== visit.assigned_worker_id) {
        await createWorkerNonAmcVisitNotification({
          workerId: nextWorkerId,
          visitId: saved.id,
          visitCode: saved.visit_code,
          customerName: selectedCustomer?.name || 'Customer',
          complaint: saved.complaint_description,
          scheduledDate: saved.scheduled_date,
          scheduledTime: saved.scheduled_time,
          kind: visit.assigned_worker_id ? 'reassigned' : 'assigned',
        })
      }

      onSaved(saved, `Non-AMC Visit ${saved.visit_code} updated successfully.`)
    } else {
      const { data, error: insertError } = await supabase
        .from('non_amc_visits')
        .insert(payload)
        .select('*')
        .single()

      setSubmitting(false)

      if (insertError || !data) {
        setError(insertError?.message || 'Failed to schedule Non-AMC visit.')
        return
      }

      const saved = data as NonAmcVisit
      if (nextWorkerId) {
        await createWorkerNonAmcVisitNotification({
          workerId: nextWorkerId,
          visitId: saved.id,
          visitCode: saved.visit_code,
          customerName: selectedCustomer?.name || 'Customer',
          complaint: saved.complaint_description,
          scheduledDate: saved.scheduled_date,
          scheduledTime: saved.scheduled_time,
          kind: 'assigned',
        })
      }

      onSaved(saved, `Urgent Non-AMC Visit ${saved.visit_code} scheduled successfully.`)
    }
  }

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="non-amc-visit-modal-title"
      >
        <div className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-lg bg-white border border-slate-200 shadow-lg">
          <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <h3
                id="non-amc-visit-modal-title"
                className="text-lg font-semibold text-slate-900"
              >
                {isEditing
                  ? `Edit Non-AMC Visit ${visit?.visit_code ?? ''}`
                  : 'Schedule New Non-AMC Visit'}
              </h3>
              <span className="inline-flex items-center rounded-md border border-red-700 bg-red-600 px-2 py-0.5 text-[11px] font-bold tracking-wide text-white">
                URGENT — NON-AMC PRIORITY
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="text-sm text-slate-500 hover:text-slate-700 cursor-pointer"
            >
              Close
            </button>
          </div>

          {loadingRefs ? (
            <div className="p-8 text-center text-sm text-slate-600">
              Loading customers, generators, and technicians...
            </div>
          ) : refError ? (
            <div className="p-6 space-y-3">
              <p className="text-sm text-red-700">{refError}</p>
              <button
                type="button"
                onClick={() => void loadRefs()}
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="p-6 space-y-5">
              {error && (
                <div
                  role="alert"
                  className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
                >
                  {error}
                </div>
              )}

              {/* 1. Customer Details */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold text-slate-900">Customer Details</h4>
                  <button
                    type="button"
                    onClick={() => setNewCustomerOpen(true)}
                    disabled={submitting}
                    className="text-xs font-medium text-[#02379F] hover:underline cursor-pointer"
                  >
                    + Register New Customer
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="nav_customer_search"
                      className="block text-xs font-medium text-slate-600 mb-1"
                    >
                      Search Customer
                    </label>
                    <input
                      id="nav_customer_search"
                      type="search"
                      value={customerSearch}
                      onChange={(e) => setCustomerSearch(e.target.value)}
                      placeholder="Filter by name, code, phone..."
                      disabled={submitting}
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="nav_customer_id"
                      className="block text-xs font-medium text-slate-600 mb-1"
                    >
                      Customer <span className="text-red-600">*</span>
                    </label>
                    <select
                      id="nav_customer_id"
                      required
                      value={customerId}
                      onChange={(e) => handleCustomerChange(e.target.value)}
                      disabled={submitting}
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                    >
                      <option value="">Select customer...</option>
                      {filteredCustomers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.customer_code ? `${c.customer_code} — ` : ''}
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {selectedCustomer && (
                  <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div>
                      <span className="text-slate-500">Contact:</span>{' '}
                      <strong className="text-slate-900">
                        {selectedCustomer.contact_person || '—'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500">Phone:</span>{' '}
                      <strong className="text-slate-900">{selectedCustomer.phone || '—'}</strong>
                    </div>
                    <div className="sm:col-span-3">
                      <span className="text-slate-500">Address:</span>{' '}
                      <span className="text-slate-800">
                        {buildCustomerFullAddress(selectedCustomer) || '—'}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* 2. Generator Details */}
              <div className="space-y-2">
                <h4 className="text-sm font-semibold text-slate-900">Generator Details</h4>
                <div>
                  <label
                    htmlFor="nav_generator_id"
                    className="block text-xs font-medium text-slate-600 mb-1"
                  >
                    Generator{' '}
                    <span className="font-normal text-slate-400">
                      (filtered by selected customer)
                    </span>
                  </label>
                  <select
                    id="nav_generator_id"
                    value={generatorId}
                    onChange={(e) => setGeneratorId(e.target.value)}
                    disabled={submitting || !customerId}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
                  >
                    <option value="">
                      {!customerId
                        ? 'Select a customer first'
                        : customerGenerators.length === 0
                          ? 'No registered generators for this customer (Optional)'
                          : 'Select generator (Optional)...'}
                    </option>
                    {customerGenerators.map((g) => (
                      <option key={g.id} value={g.id}>
                        {[
                          g.manufacturer,
                          g.model,
                          g.kva !== null && g.kva !== undefined ? `${g.kva} kVA` : null,
                          g.serial_number ? `S/N: ${g.serial_number}` : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </option>
                    ))}
                  </select>
                </div>

                {selectedGenerator && (
                  <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 flex flex-wrap gap-x-4 gap-y-1">
                    <span>
                      Make: <strong>{selectedGenerator.manufacturer || '—'}</strong>
                    </span>
                    <span>
                      Model: <strong>{selectedGenerator.model || '—'}</strong>
                    </span>
                    <span>
                      Capacity:{' '}
                      <strong>
                        {selectedGenerator.kva !== null ? `${selectedGenerator.kva} kVA` : '—'}
                      </strong>
                    </span>
                    <span>
                      S/N: <strong>{selectedGenerator.serial_number || '—'}</strong>
                    </span>
                  </div>
                )}
              </div>

              {/* 3. Complaint & Priority Details */}
              <div className="space-y-3">
                <h4 className="text-sm font-semibold text-slate-900">Complaint &amp; Priority</h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="nav_visit_type"
                      className="block text-xs font-medium text-slate-600 mb-1"
                    >
                      Visit Type <span className="text-red-600">*</span>
                    </label>
                    <select
                      id="nav_visit_type"
                      value={visitType}
                      onChange={(e) => setVisitType(e.target.value as NonAmcVisitType)}
                      disabled={submitting}
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                    >
                      {NON_AMC_VISIT_TYPES.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="nav_priority"
                      className="block text-xs font-medium text-slate-600 mb-1"
                    >
                      Service Priority <span className="text-red-600">*</span>
                    </label>
                    <select
                      id="nav_priority"
                      value={priority}
                      onChange={(e) => setPriority(e.target.value as NonAmcVisitPriority)}
                      disabled={submitting}
                      className="w-full rounded-md border border-red-300 bg-red-50/50 px-3 py-2 text-sm font-semibold text-red-800 focus:border-red-500 focus:outline-none"
                    >
                      <option value="urgent">URGENT — NON-AMC PRIORITY (Default)</option>
                      <option value="high">High Priority</option>
                      <option value="normal">Normal</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="nav_complaint"
                    className="block text-xs font-medium text-slate-600 mb-1"
                  >
                    Complaint Description <span className="text-red-600">*</span>
                  </label>
                  <textarea
                    id="nav_complaint"
                    rows={3}
                    required
                    value={complaintDescription}
                    onChange={(e) => setComplaintDescription(e.target.value)}
                    disabled={submitting}
                    placeholder="Describe the breakdown, fault code, starting issue, or repair requested..."
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* 4. Scheduling Details */}
              <div className="space-y-3">
                <h4 className="text-sm font-semibold text-slate-900">Scheduling Details</h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label
                      htmlFor="nav_scheduled_date"
                      className="block text-xs font-medium text-slate-600 mb-1"
                    >
                      Scheduled Date <span className="text-red-600">*</span>
                    </label>
                    <input
                      id="nav_scheduled_date"
                      type="date"
                      required
                      value={scheduledDate}
                      onChange={(e) => setScheduledDate(e.target.value)}
                      disabled={submitting}
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="nav_scheduled_time"
                      className="block text-xs font-medium text-slate-600 mb-1"
                    >
                      Scheduled Time
                    </label>
                    <input
                      id="nav_scheduled_time"
                      type="time"
                      value={scheduledTime}
                      onChange={(e) => setScheduledTime(e.target.value)}
                      disabled={submitting}
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="nav_worker_id"
                      className="block text-xs font-medium text-slate-600 mb-1"
                    >
                      Assigned Worker
                    </label>
                    <select
                      id="nav_worker_id"
                      value={assignedWorkerId}
                      onChange={(e) => setAssignedWorkerId(e.target.value)}
                      disabled={submitting}
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                    >
                      <option value="">Unassigned (assign later)</option>
                      {workers.map((w) => (
                        <option key={w.id} value={w.id}>
                          {formatWorkerDisplayName(w)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="nav_site_address"
                    className="block text-xs font-medium text-slate-600 mb-1"
                  >
                    Site Address
                  </label>
                  <input
                    id="nav_site_address"
                    type="text"
                    value={siteAddress}
                    onChange={(e) => setSiteAddress(e.target.value)}
                    disabled={submitting}
                    placeholder="Site address where generator is located"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="nav_admin_remarks"
                    className="block text-xs font-medium text-slate-600 mb-1"
                  >
                    Admin Remarks
                  </label>
                  <input
                    id="nav_admin_remarks"
                    type="text"
                    value={adminRemarks}
                    onChange={(e) => setAdminRemarks(e.target.value)}
                    disabled={submitting}
                    placeholder="Internal instructions or spares to carry..."
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* 5. Optional Quotation / Invoice References */}
              <div className="space-y-2 border-t border-slate-200 pt-4">
                <h4 className="text-sm font-semibold text-slate-900">
                  Optional References{' '}
                  <span className="text-xs font-normal text-slate-400">
                    (Not required to schedule a visit)
                  </span>
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="nav_quotation_id"
                      className="block text-xs font-medium text-slate-600 mb-1"
                    >
                      Linked Normal Quotation (Optional)
                    </label>
                    <select
                      id="nav_quotation_id"
                      value={quotationId}
                      onChange={(e) => setQuotationId(e.target.value)}
                      disabled={submitting || !customerId}
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
                    >
                      <option value="">None</option>
                      {customerNormalQuotations.map((q) => (
                        <option key={q.id} value={q.id}>
                          {q.quotation_no} (v{q.version} · {q.status})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="nav_invoice_id"
                      className="block text-xs font-medium text-slate-600 mb-1"
                    >
                      Linked Repair Invoice (Optional)
                    </label>
                    <select
                      id="nav_invoice_id"
                      value={invoiceId}
                      onChange={(e) => setInvoiceId(e.target.value)}
                      disabled={submitting || !customerId}
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
                    >
                      <option value="">None</option>
                      {customerInvoices.map((inv) => (
                        <option key={inv.id} value={inv.id}>
                          {inv.invoice_no || 'Draft Invoice'} ({inv.status})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={onClose}
                  className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-md bg-[#02379F] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0345c4] disabled:opacity-50 cursor-pointer"
                >
                  {submitting
                    ? 'Saving...'
                    : isEditing
                      ? 'Save Changes'
                      : 'Schedule Visit'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {newCustomerOpen && (
        <CustomerFormModal
          onClose={() => setNewCustomerOpen(false)}
          onSaved={(createdCustomer) => {
            setNewCustomerOpen(false)
            setCustomers((prev) =>
              [...prev, createdCustomer].sort((a, b) => a.name.localeCompare(b.name))
            )
            setCustomerId(createdCustomer.id)
            setGeneratorId('')
            setSiteAddress(buildCustomerFullAddress(createdCustomer))
          }}
        />
      )}
    </>
  )
}
