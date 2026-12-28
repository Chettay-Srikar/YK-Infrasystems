import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { sortCustomersBySerial } from '../../lib/customerSort'
import { addDaysYmd, getTodayIST } from '../../lib/date'
import { formatINR } from '../../lib/currency'
import {
  computeDocumentTaxSummary,
  computeLineItemTotals,
  toInclusiveUnitPrice,
  toPreGstUnitPrice,
} from '../../lib/documentPricing'
import { parseInvoiceItemMeta } from '../../lib/invoiceItemMeta'
import {
  DEFAULT_NORMAL_QUOTATION_TERMS,
  isQuotationNoDuplicate,
  parseNormalQuotationSnapshot,
  previewNextNormalQuotationNo,
  type NormalQuotationItemMeta,
  type NormalQuotationSnapshot,
} from '../../lib/normalQuotation'
import type {
  Customer,
  Generator,
  GstType,
  Material,
  Quotation,
  QuotationItem,
  QuotationStatus,
} from '../../types/database'
import { StatusBadge } from '../../components/StatusBadge'
import { TrashIcon } from '../../components/DeleteActionButton'

interface NormalItemDraft {
  key: string
  material_id: string
  name: string
  part_no: string
  hsn: string
  qty: string
  unit_price: string
  description: string
}

interface TermDraft {
  key: string
  text: string
}

const EDITABLE_STATUSES: QuotationStatus[] = ['draft', 'sent', 'rejected', 'expired']

function inferGstType(state: string | null | undefined): GstType {
  const normalized = (state ?? '').trim().toLowerCase()
  if (!normalized || normalized === 'telangana' || normalized === 'ts' || normalized === 'tg') {
    return 'intra_state'
  }
  return 'inter_state'
}

function createEmptyNormalItem(): NormalItemDraft {
  return {
    key: crypto.randomUUID(),
    material_id: '',
    name: '',
    part_no: '',
    hsn: '',
    qty: '1',
    unit_price: '',
    description: '',
  }
}

function formatNormalQuotationError(error: {
  code?: string
  message?: string
  details?: string
}): string {
  const msg = (error.message ?? '').toLowerCase()
  if (msg.includes('approved quotations are frozen')) {
    return 'Approved quotations are frozen and cannot be modified. Create a new version instead.'
  }
  if (error.code === '23505' && `${error.message ?? ''} ${error.details ?? ''}`.toLowerCase().includes('quotation_no')) {
    return 'A quotation with this Quotation Number already exists. Please enter a unique Quotation Number.'
  }
  if (error.code === '23502' && msg.includes('generator_id')) {
    return 'Please select an optional generator for this customer, or run the normal-quotations database migration to allow quotations without a generator.'
  }
  if (error.code === '23514') {
    return 'One or more numeric or date values violate database constraints.'
  }
  return error.message || 'Failed to save normal quotation. Please try again.'
}

export function NormalQuotationFormPage() {
  const { id } = useParams<{ id: string }>()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()

  const isEditing = Boolean(id)
  const preselectedCustomerId = searchParams.get('customerId') ?? ''

  const [customers, setCustomers] = useState<Customer[]>([])
  const [generators, setGenerators] = useState<Generator[]>([])
  const [materials, setMaterials] = useState<Material[]>([])
  const [existingQuotation, setExistingQuotation] = useState<Quotation | null>(null)
  const [nextQuotationNoPreview, setNextQuotationNoPreview] = useState('')
  const [quotationNo, setQuotationNo] = useState('')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const today = getTodayIST()
  const [customerSearch, setCustomerSearch] = useState('')
  const [customerId, setCustomerId] = useState(preselectedCustomerId)
  const [generatorId, setGeneratorId] = useState('')
  const [contactPerson, setContactPerson] = useState('')
  const [contactPhone, setContactPhone] = useState('')
  const [customerGstNo, setCustomerGstNo] = useState('')

  const [quoteDate, setQuoteDate] = useState(today)
  const [validUntil, setValidUntil] = useState(addDaysYmd(today, 30))
  const [gstType, setGstType] = useState<GstType>('intra_state')
  const [taxRate, setTaxRate] = useState('18')
  const [status, setStatus] = useState<QuotationStatus>('draft')
  const [paymentTerms, setPaymentTerms] = useState('100% in advance')
  const [remarks, setRemarks] = useState('')

  const [items, setItems] = useState<NormalItemDraft[]>([createEmptyNormalItem()])
  const [terms, setTerms] = useState<TermDraft[]>([])

  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const loadData = useCallback(async () => {
    setLoading(true)
    setLoadError(null)

    const [custRes, genRes, matRes] = await Promise.all([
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
        .from('materials')
        .select('*')
        .eq('is_active', true)
        .order('name', { ascending: true }),
    ])

    if (custRes.error || genRes.error) {
      setLoadError(custRes.error?.message || genRes.error?.message || 'Failed to load form options.')
      setLoading(false)
      return
    }

    const loadedCustomers = sortCustomersBySerial((custRes.data ?? []) as Customer[])
    const loadedGenerators = (genRes.data ?? []) as Generator[]
    const loadedMaterials = (matRes.data ?? []) as Material[]

    setCustomers(loadedCustomers)
    setGenerators(loadedGenerators)
    setMaterials(loadedMaterials)

    const fallbackTerms = [...DEFAULT_NORMAL_QUOTATION_TERMS]

    if (isEditing && id) {
      const [qRes, itemsRes] = await Promise.all([
        supabase.from('quotations').select('*').eq('id', id).maybeSingle(),
        supabase
          .from('quotation_items')
          .select('*')
          .eq('quotation_id', id)
          .order('sort_order', { ascending: true }),
      ])

      if (qRes.error || itemsRes.error) {
        setLoadError(qRes.error?.message || itemsRes.error?.message || 'Failed to load quotation.')
        setLoading(false)
        return
      }

      if (!qRes.data) {
        setLoadError('Quotation not found.')
        setLoading(false)
        return
      }

      const q = qRes.data as Quotation
      const qItems = (itemsRes.data ?? []) as QuotationItem[]
      const snap = parseNormalQuotationSnapshot(q)
      const cust = loadedCustomers.find((c) => c.id === q.customer_id)

      setExistingQuotation(q)
      setQuotationNo(q.quotation_no ?? '')
      setCustomerId(q.customer_id)
      setGeneratorId(q.generator_id ?? '')
      setContactPerson(q.contact_person ?? cust?.contact_person ?? '')
      setContactPhone(q.contact_phone ?? cust?.phone ?? '')
      setCustomerGstNo(snap?.customer_gst_no ?? cust?.gst_no ?? '')
      setQuoteDate(q.quote_date)
      setValidUntil(snap?.valid_until ?? q.end_date ?? addDaysYmd(q.quote_date, 30))
      setGstType(q.gst_type)
      setTaxRate(String(q.tax_rate))
      setStatus(q.status === 'approved' ? 'approved' : q.status)
      setPaymentTerms(snap?.payment_terms ?? '')
      setRemarks(snap?.remarks ?? '')

      if (snap && snap.items.length > 0) {
        setItems(
          snap.items.map((it) => ({
            key: crypto.randomUUID(),
            material_id: it.material_id ?? '',
            name: it.name,
            part_no: it.part_no,
            hsn: it.hsn,
            qty: String(it.qty),
            unit_price: String(toInclusiveUnitPrice(it.amount_before_gst, Number(q.tax_rate))),
            description: it.description ?? '',
          }))
        )
      } else if (qItems.length > 0) {
        setItems(
          qItems.map((it) => ({
            key: it.id,
            material_id: '',
            name: it.description,
            part_no: '',
            hsn: '',
            qty: '1',
            unit_price: String(toInclusiveUnitPrice(Number(it.amount), Number(q.tax_rate))),
            description: '',
          }))
        )
      } else {
        setItems([createEmptyNormalItem()])
      }

      const savedTerms = Array.isArray(q.terms)
        ? q.terms.map((t) => String(t).trim()).filter(Boolean)
        : []
      const effectiveTerms = savedTerms.length > 0 ? savedTerms : fallbackTerms
      setTerms(effectiveTerms.map((text) => ({ key: crypto.randomUUID(), text })))
    } else {
      const nextNo = await previewNextNormalQuotationNo()
      setNextQuotationNoPreview(nextNo)
      setQuotationNo(nextNo)
      setTerms(fallbackTerms.map((text) => ({ key: crypto.randomUUID(), text })))

      if (preselectedCustomerId) {
        const cust = loadedCustomers.find((c) => c.id === preselectedCustomerId)
        if (cust) {
          setCustomerId(cust.id)
          setContactPerson(cust.contact_person ?? '')
          setContactPhone(cust.phone ?? '')
          setCustomerGstNo(cust.gst_no ?? '')
          setGstType(inferGstType(cust.state))
        }
      }
    }

    setLoading(false)
  }, [id, isEditing, preselectedCustomerId])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase()
    if (!q) return customers
    return customers.filter((c) => {
      const fields = [c.name, c.customer_code, c.phone, c.gst_no, c.site_location]
      return fields.some((f) => f && f.toLowerCase().includes(q))
    })
  }, [customers, customerSearch])

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === customerId) ?? null,
    [customers, customerId]
  )

  const customerGenerators = useMemo(
    () => generators.filter((g) => g.customer_id === customerId),
    [generators, customerId]
  )

  const parsedTaxRateNum = useMemo(() => {
    const n = Number(taxRate)
    return Number.isNaN(n) || n < 0 ? 0 : n
  }, [taxRate])

  const liveSummary = useMemo(() => {
    const lineTotals: number[] = []
    for (const it of items) {
      const q = Number(it.qty)
      const inclusivePrice = Number(it.unit_price)
      if (!Number.isNaN(q) && q > 0 && !Number.isNaN(inclusivePrice) && inclusivePrice >= 0) {
        const preGst = toPreGstUnitPrice(inclusivePrice, parsedTaxRateNum)
        const calc = computeLineItemTotals(q, preGst, parsedTaxRateNum)
        lineTotals.push(calc.totalValue)
      }
    }
    return computeDocumentTaxSummary(lineTotals, parsedTaxRateNum, gstType)
  }, [items, parsedTaxRateNum, gstType])

  function handleSelectCustomer(nextCustomerId: string) {
    setCustomerId(nextCustomerId)
    if (!generators.some((g) => g.id === generatorId && g.customer_id === nextCustomerId)) {
      setGeneratorId('')
    }
    const cust = customers.find((c) => c.id === nextCustomerId)
    if (cust) {
      setContactPerson(cust.contact_person ?? '')
      setContactPhone(cust.phone ?? '')
      setCustomerGstNo(cust.gst_no ?? '')
      setGstType(inferGstType(cust.state))
    }
  }

  function handlePickMaterial(key: string, materialId: string) {
    const mat = materials.find((m) => m.id === materialId)
    setItems((prev) =>
      prev.map((it) => {
        if (it.key !== key) return it
        if (!mat) return { ...it, material_id: '' }
        const meta = parseInvoiceItemMeta({
          part_no: mat.part_no,
          hsn: mat.hsn,
          description: mat.description,
        })
        return {
          ...it,
          material_id: mat.id,
          name: mat.name,
          part_no: meta.partNo,
          hsn: meta.hsn,
          description: meta.notes,
          unit_price: String(mat.default_price),
        }
      })
    )
  }

  function handleUpdateItem(
    key: string,
    field: 'name' | 'part_no' | 'hsn' | 'qty' | 'unit_price' | 'description',
    value: string
  ) {
    setItems((prev) => prev.map((it) => (it.key === key ? { ...it, [field]: value } : it)))
  }

  function handleAddItem() {
    setItems((prev) => [...prev, createEmptyNormalItem()])
  }

  function handleRemoveItem(key: string) {
    setItems((prev) => (prev.length > 1 ? prev.filter((it) => it.key !== key) : prev))
  }

  function handleAddTerm() {
    setTerms((prev) => [...prev, { key: crypto.randomUUID(), text: '' }])
  }

  function handleUpdateTerm(key: string, text: string) {
    setTerms((prev) => prev.map((t) => (t.key === key ? { ...t, text } : t)))
  }

  function handleRemoveTerm(key: string) {
    setTerms((prev) => prev.filter((t) => t.key !== key))
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (submitting) return
    setFormError(null)

    if (existingQuotation?.status === 'approved') {
      setFormError('Approved quotations are frozen and cannot be modified.')
      return
    }

    if (!customerId) {
      setFormError('Please select a customer.')
      return
    }

    const trimmedQuotationNo = quotationNo.trim()
    if (!trimmedQuotationNo) {
      setFormError('Quotation Number is required.')
      return
    }

    if (!quoteDate) {
      setFormError('Quotation date is required.')
      return
    }

    const parsedRate = Number(taxRate)
    if (taxRate.trim() === '' || Number.isNaN(parsedRate) || parsedRate < 0) {
      setFormError('GST rate must be 0 or greater.')
      return
    }

    const preparedMetaItems: NormalQuotationItemMeta[] = []
    for (let i = 0; i < items.length; i += 1) {
      const it = items[i]
      const name = it.name.trim()
      const qty = Number(it.qty)
      const inclusivePrice = Number(it.unit_price)

      if (!name) {
        setFormError(`Item #${i + 1}: item name / description is required.`)
        return
      }
      if (it.qty.trim() === '' || Number.isNaN(qty) || qty <= 0) {
        setFormError(`Item #${i + 1}: quantity must be greater than 0.`)
        return
      }
      if (it.unit_price.trim() === '' || Number.isNaN(inclusivePrice) || inclusivePrice < 0) {
        setFormError(`Item #${i + 1}: unit price must be 0 or greater.`)
        return
      }

      const preGst = toPreGstUnitPrice(inclusivePrice, parsedRate)
      const calc = computeLineItemTotals(qty, preGst, parsedRate)

      preparedMetaItems.push({
        sort_order: i + 1,
        material_id: it.material_id || null,
        name,
        part_no: it.part_no.trim(),
        hsn: it.hsn.trim(),
        qty,
        amount_before_gst: calc.amountBeforeGst,
        total_value: calc.totalValue,
        tax_rate: parsedRate,
        tax_amount: calc.taxAmount,
        description: it.description.trim() || null,
      })
    }

    if (preparedMetaItems.length === 0) {
      setFormError('Add at least one item.')
      return
    }

    const effectiveValidUntil =
      validUntil && validUntil > quoteDate ? validUntil : addDaysYmd(quoteDate, 30)

    const snapshotPayload: NormalQuotationSnapshot = {
      quotation_type: 'normal',
      valid_until: validUntil || null,
      payment_terms: paymentTerms.trim() || null,
      remarks: remarks.trim() || null,
      customer_gst_no: customerGstNo.trim() || null,
      items: preparedMetaItems,
    }

    const parsedTerms = terms.map((t) => t.text.trim()).filter((t) => t.length > 0)

    setSubmitting(true)

    const quotationNoChanged =
      !isEditing || trimmedQuotationNo !== (existingQuotation?.quotation_no ?? '').trim()
    if (quotationNoChanged) {
      const duplicate = await isQuotationNoDuplicate(trimmedQuotationNo, isEditing ? id : undefined)
      if (duplicate) {
        setSubmitting(false)
        setFormError(
          `Quotation number "${trimmedQuotationNo}" already exists. Please enter a unique quotation number.`
        )
        return
      }
    }

    // Satisfy existing DB CHECK constraints (end_date > start_date, visits_count > 0) without exposing AMC fields
    const baseHeaderPayload: Record<string, unknown> = {
      quotation_no: trimmedQuotationNo,
      customer_id: customerId,
      generator_id: generatorId || null,
      quote_date: quoteDate,
      start_date: quoteDate,
      end_date: effectiveValidUntil,
      duration_months: 1,
      visits_count: 1,
      contact_person: contactPerson.trim() || null,
      contact_phone: contactPhone.trim() || null,
      tax_rate: parsedRate,
      gst_type: gstType,
      status,
      terms: parsedTerms,
      snapshot: snapshotPayload,
    }

    const quotationItemsRows = (targetQuotationId: string) =>
      preparedMetaItems.map((it) => ({
        quotation_id: targetQuotationId,
        sort_order: it.sort_order,
        description: it.name,
        amount: it.total_value,
      }))

    if (isEditing && id) {
      let updateRes = await supabase
        .from('quotations')
        .update({ ...baseHeaderPayload, quotation_type: 'normal' })
        .eq('id', id)

      // Graceful fallback if optional `quotation_type` column migration is not yet applied
      if (
        updateRes.error &&
        (updateRes.error.code === 'PGRST204' ||
          (updateRes.error.message ?? '').toLowerCase().includes('quotation_type'))
      ) {
        updateRes = await supabase.from('quotations').update(baseHeaderPayload).eq('id', id)
      }

      if (updateRes.error) {
        setSubmitting(false)
        setFormError(formatNormalQuotationError(updateRes.error))
        return
      }

      const { error: delErr } = await supabase
        .from('quotation_items')
        .delete()
        .eq('quotation_id', id)
      if (delErr) {
        setSubmitting(false)
        setFormError(formatNormalQuotationError(delErr))
        return
      }

      const { error: insErr } = await supabase
        .from('quotation_items')
        .insert(quotationItemsRows(id))
      if (insErr) {
        setSubmitting(false)
        setFormError(formatNormalQuotationError(insErr))
        return
      }

      setSubmitting(false)
      navigate(`/admin/quotations/${id}`)
    } else {
      let res = await supabase
        .from('quotations')
        .insert({ ...baseHeaderPayload, quotation_type: 'normal' })
        .select('id')
        .single()

      const msg = `${res.error?.message ?? ''} ${res.error?.details ?? ''}`.toLowerCase()
      if (res.error && (res.error.code === 'PGRST204' || msg.includes('quotation_type'))) {
        res = await supabase.from('quotations').insert(baseHeaderPayload).select('id').single()
      }

      if (res.error || !res.data) {
        setSubmitting(false)
        setFormError(
          res.error ? formatNormalQuotationError(res.error) : 'Failed to create normal quotation.'
        )
        return
      }

      const created = res.data as { id: string }

      const { error: insItemsErr } = await supabase
        .from('quotation_items')
        .insert(quotationItemsRows(created.id))

      if (insItemsErr) {
        setSubmitting(false)
        setFormError(formatNormalQuotationError(insItemsErr))
        return
      }

      setSubmitting(false)
      navigate(`/admin/quotations/${created.id}`)
    }
  }

  if (loading) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
        <p className="text-sm text-slate-600">Loading normal quotation form...</p>
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="space-y-4">
        <Link to="/admin/quotations" className="text-sm text-slate-600 hover:text-slate-900">
          ← Back to Quotations
        </Link>
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 flex items-center justify-between gap-4">
          <p className="text-sm text-red-700">{loadError}</p>
          <button
            type="button"
            onClick={() => void loadData()}
            className="rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      </div>
    )
  }

  if (existingQuotation && existingQuotation.status === 'approved') {
    return (
      <div className="space-y-4">
        <Link
          to={`/admin/quotations/${existingQuotation.id}`}
          className="text-sm text-slate-600 hover:text-slate-900"
        >
          ← Back to Quotation {existingQuotation.quotation_no}
        </Link>
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-6 space-y-2">
          <h2 className="text-lg font-semibold text-amber-900">Approved Quotation Is Frozen</h2>
          <p className="text-sm text-amber-800">
            Quotation <span className="font-medium">{existingQuotation.quotation_no}</span> is
            approved and frozen by the database.
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto space-y-6 max-w-4xl">
      <div>
        <Link
          to={isEditing && id ? `/admin/quotations/${id}` : '/admin/quotations'}
          className="text-sm text-slate-600 hover:text-slate-900"
        >
          ← {isEditing ? 'Back to Quotation Details' : 'Back to Quotations'}
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-2.5">
          <h2 className="text-xl font-semibold text-slate-900">
            {isEditing
              ? `Edit Normal Quotation ${existingQuotation?.quotation_no ?? ''}`
              : 'Create Normal Quotation'}
          </h2>
          <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-semibold text-[#2f6f5e]">
            Normal
          </span>
          {!isEditing && nextQuotationNoPreview && (
            <span
              data-testid="next-normal-quotation-no-preview"
              className="rounded-md border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700"
            >
              Quotation No: {nextQuotationNoPreview}
            </span>
          )}
          {existingQuotation && <StatusBadge status={existingQuotation.status} />}
        </div>
        <p className="mt-1 text-sm text-slate-600">
          For spare parts, repairs, labour, materials, and general generator services (non-AMC).
        </p>
      </div>

      {formError && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {formError}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Customer Details */}
        <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
          <h3 className="text-base font-semibold text-slate-900">Customer Details</h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="nq_customer_search" className="block text-sm font-medium text-slate-700 mb-1">
                Search Customer
              </label>
              <input
                id="nq_customer_search"
                type="search"
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                placeholder="Filter by customer name, code, phone, or site..."
                disabled={submitting}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="nq_customer_id" className="block text-sm font-medium text-slate-700 mb-1">
                Customer Name <span className="text-red-600">*</span>
              </label>
              <select
                id="nq_customer_id"
                required
                value={customerId}
                onChange={(e) => handleSelectCustomer(e.target.value)}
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

            {selectedCustomer && (
              <div className="sm:col-span-2 rounded-md border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
                <p className="font-semibold text-slate-800 mb-1">Customer Address</p>
                <p>
                  {[
                    selectedCustomer.address,
                    selectedCustomer.site_location,
                    selectedCustomer.state,
                    selectedCustomer.pincode,
                  ]
                    .filter(Boolean)
                    .join(', ') || '—'}
                </p>
              </div>
            )}

            <div>
              <label htmlFor="nq_contact_person" className="block text-sm font-medium text-slate-700 mb-1">
                Contact Person <span className="text-xs font-normal text-slate-400">(optional)</span>
              </label>
              <input
                id="nq_contact_person"
                type="text"
                value={contactPerson}
                onChange={(e) => setContactPerson(e.target.value)}
                disabled={submitting}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="nq_contact_phone" className="block text-sm font-medium text-slate-700 mb-1">
                Phone Number <span className="text-xs font-normal text-slate-400">(optional)</span>
              </label>
              <input
                id="nq_contact_phone"
                type="tel"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                disabled={submitting}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="nq_gst_no" className="block text-sm font-medium text-slate-700 mb-1">
                GSTIN <span className="text-xs font-normal text-slate-400">(optional)</span>
              </label>
              <input
                id="nq_gst_no"
                type="text"
                value={customerGstNo}
                onChange={(e) => setCustomerGstNo(e.target.value)}
                disabled={submitting}
                placeholder="e.g. 36AABCA1234B1Z2"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="nq_generator_id" className="block text-sm font-medium text-slate-700 mb-1">
                Generator <span className="text-xs font-normal text-slate-400">(optional)</span>
              </label>
              <select
                id="nq_generator_id"
                value={generatorId}
                onChange={(e) => setGeneratorId(e.target.value)}
                disabled={submitting || !customerId}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              >
                <option value="">None / Not linked to a specific generator</option>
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
          </div>
        </section>

        {/* Quotation Details */}
        <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
          <h3 className="text-base font-semibold text-slate-900">Quotation Details</h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label htmlFor="nq_quotation_no" className="block text-sm font-medium text-slate-700 mb-1">
                Quotation Number <span className="text-red-600">*</span>
              </label>
              <input
                id="nq_quotation_no"
                type="text"
                required
                value={quotationNo}
                onChange={(e) => setQuotationNo(e.target.value)}
                disabled={submitting}
                placeholder="e.g. YK/QTN-001-26/27"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              />
            </div>

            <div>
              <label htmlFor="nq_quote_date" className="block text-sm font-medium text-slate-700 mb-1">
                Quotation Date <span className="text-red-600">*</span>
              </label>
              <input
                id="nq_quote_date"
                type="date"
                required
                value={quoteDate}
                onChange={(e) => setQuoteDate(e.target.value)}
                disabled={submitting}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="nq_valid_until" className="block text-sm font-medium text-slate-700 mb-1">
                Valid Until
              </label>
              <input
                id="nq_valid_until"
                type="date"
                value={validUntil}
                onChange={(e) => setValidUntil(e.target.value)}
                disabled={submitting}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="nq_gst_type" className="block text-sm font-medium text-slate-700 mb-1">
                GST Type <span className="text-red-600">*</span>
              </label>
              <select
                id="nq_gst_type"
                value={gstType}
                onChange={(e) => setGstType(e.target.value as GstType)}
                disabled={submitting}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
              >
                <option value="intra_state">Intra-State (Telangana — CGST + SGST)</option>
                <option value="inter_state">Inter-State (Other State — IGST)</option>
              </select>
            </div>

            <div>
              <label htmlFor="nq_tax_rate" className="block text-sm font-medium text-slate-700 mb-1">
                GST Rate (%) <span className="text-red-600">*</span>
              </label>
              <input
                id="nq_tax_rate"
                type="number"
                step="any"
                min="0"
                required
                value={taxRate}
                onChange={(e) => setTaxRate(e.target.value)}
                disabled={submitting}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="nq_status" className="block text-sm font-medium text-slate-700 mb-1">
                Status
              </label>
              <select
                id="nq_status"
                value={status}
                onChange={(e) => setStatus(e.target.value as QuotationStatus)}
                disabled={submitting}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
              >
                {EDITABLE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s.charAt(0).toUpperCase() + s.slice(1)}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-1 lg:col-span-1">
              <label htmlFor="nq_payment_terms" className="block text-sm font-medium text-slate-700 mb-1">
                Payment Terms
              </label>
              <input
                id="nq_payment_terms"
                type="text"
                value={paymentTerms}
                onChange={(e) => setPaymentTerms(e.target.value)}
                disabled={submitting}
                placeholder="e.g. 100% in advance / Net 15 days"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="nq_remarks" className="block text-sm font-medium text-slate-700 mb-1">
                Remarks
              </label>
              <input
                id="nq_remarks"
                type="text"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                disabled={submitting}
                placeholder="Delivery timeline, warranty notes, or work scope..."
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
              />
            </div>
          </div>
        </section>

        {/* Quotation Items */}
        <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Quotation Items</h3>
              <p className="text-xs text-slate-500">
                Enter custom spare parts/services or select from the Materials Catalog. Total Value
                = Qty × Amount (Before GST).
              </p>
            </div>
            <button
              type="button"
              onClick={handleAddItem}
              disabled={submitting}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              + Add Item
            </button>
          </div>

          <div className="space-y-3">
            {items.map((item, idx) => {
              const q = Number(item.qty)
              const inclusivePrice = Number(item.unit_price)
              const hasValidPrice =
                item.unit_price.trim() !== '' && !Number.isNaN(inclusivePrice) && inclusivePrice >= 0
              const preGst = hasValidPrice
                ? toPreGstUnitPrice(inclusivePrice, parsedTaxRateNum)
                : 0
              const calc =
                !Number.isNaN(q) && q > 0 && hasValidPrice
                  ? computeLineItemTotals(q, preGst, parsedTaxRateNum)
                  : { amountBeforeGst: 0, totalValue: 0, taxAmount: 0 }

              return (
                <div
                  key={item.key}
                  className="rounded-md border border-slate-200 bg-slate-50 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-600">Item #{idx + 1}</span>
                    {items.length > 1 && (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleRemoveItem(item.key)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:text-red-800 cursor-pointer"
                      >
                        <TrashIcon className="h-3.5 w-3.5" />
                        <span>Delete Item</span>
                      </button>
                    )}
                  </div>

                  {materials.length > 0 && (
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Quick-fill from Materials Catalog (Optional)
                      </label>
                      <select
                        value={item.material_id}
                        onChange={(e) => handlePickMaterial(item.key, e.target.value)}
                        disabled={submitting}
                        className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                      >
                        <option value="">Custom item (enter manually)</option>
                        {materials.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} (Stock: {Number(m.stock_quantity ?? 0)} · ₹
                            {formatINR(m.default_price)})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-5">
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Item Name / Description <span className="text-red-600">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        aria-label={`Item ${idx + 1} Name`}
                        value={item.name}
                        onChange={(e) => handleUpdateItem(item.key, 'name', e.target.value)}
                        disabled={submitting}
                        placeholder="e.g. Air Filter / Engine Overhaul Labour"
                        className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                      />
                    </div>

                    <div className="sm:col-span-4">
                      <label className="block text-xs font-medium text-slate-700 mb-1">Part No.</label>
                      <input
                        type="text"
                        aria-label={`Item ${idx + 1} Part No.`}
                        value={item.part_no}
                        onChange={(e) => handleUpdateItem(item.key, 'part_no', e.target.value)}
                        disabled={submitting}
                        placeholder="e.g. 00611571H1"
                        className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                      />
                    </div>

                    <div className="sm:col-span-3">
                      <label className="block text-xs font-medium text-slate-700 mb-1">HSN</label>
                      <input
                        type="text"
                        aria-label={`Item ${idx + 1} HSN`}
                        value={item.hsn}
                        onChange={(e) => handleUpdateItem(item.key, 'hsn', e.target.value)}
                        disabled={submitting}
                        placeholder="e.g. 84212300"
                        className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                      />
                    </div>

                    <div className="sm:col-span-3">
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Qty <span className="text-red-600">*</span>
                      </label>
                      <input
                        type="number"
                        step="any"
                        min="0.01"
                        required
                        aria-label={`Item ${idx + 1} Qty`}
                        value={item.qty}
                        onChange={(e) => handleUpdateItem(item.key, 'qty', e.target.value)}
                        disabled={submitting}
                        className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                      />
                    </div>

                    <div className="sm:col-span-4">
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Unit Price (INR) <span className="text-red-600">*</span>
                      </label>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        required
                        aria-label={`Item ${idx + 1} Unit Price`}
                        value={item.unit_price}
                        onChange={(e) => handleUpdateItem(item.key, 'unit_price', e.target.value)}
                        disabled={submitting}
                        placeholder="0.00"
                        className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                      />
                      {hasValidPrice && (
                        <p className="mt-1 text-[11px] text-slate-500">
                          Amount (Before GST): ₹{formatINR(calc.amountBeforeGst)} · Total Value: ₹
                          {formatINR(calc.totalValue)}
                        </p>
                      )}
                    </div>

                    <div className="sm:col-span-5 flex flex-col justify-end pb-1">
                      <div className="rounded-md border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2">
                        <span>
                          Total Value:{' '}
                          <strong className="text-slate-900">₹{formatINR(calc.totalValue)}</strong>
                        </span>
                        <span>
                          GST ({parsedTaxRateNum}%):{' '}
                          <strong className="text-slate-900">₹{formatINR(calc.taxAmount)}</strong>
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>

          <div className="flex justify-start pt-1">
            <button
              type="button"
              data-testid="nq-add-item-bottom-btn"
              onClick={handleAddItem}
              disabled={submitting}
              className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              + Add Item
            </button>
          </div>

          {/* Live GST Summary */}
          <div className="rounded-md border border-slate-200 bg-slate-50 p-4">
            <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
              <div>
                <dt className="text-xs text-slate-500">Total Amount Before Tax</dt>
                <dd className="font-semibold text-slate-900">₹ {formatINR(liveSummary.subtotal)}</dd>
              </div>
              {gstType === 'intra_state' ? (
                <div>
                  <dt className="text-xs text-slate-500">
                    CGST ({parsedTaxRateNum / 2}%) + SGST ({parsedTaxRateNum / 2}%)
                  </dt>
                  <dd className="text-slate-800">
                    ₹ {formatINR(liveSummary.cgst)} + ₹ {formatINR(liveSummary.sgst)}
                  </dd>
                </div>
              ) : (
                <div>
                  <dt className="text-xs text-slate-500">IGST ({parsedTaxRateNum}%)</dt>
                  <dd className="text-slate-800">₹ {formatINR(liveSummary.igst)}</dd>
                </div>
              )}
              <div>
                <dt className="text-xs text-slate-500">Total Tax</dt>
                <dd className="font-medium text-slate-900">₹ {formatINR(liveSummary.totalTax)}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Grand Total</dt>
                <dd className="font-bold text-slate-900">₹ {formatINR(liveSummary.grandTotal)}</dd>
              </div>
            </dl>
          </div>
        </section>

        {/* Editable Terms & Conditions */}
        <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Terms &amp; Conditions</h3>
              <p className="text-xs text-slate-500">
                Customize terms for this quotation. Numbering is applied automatically in the PDF.
              </p>
            </div>
            <button
              type="button"
              onClick={handleAddTerm}
              disabled={submitting}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              + Add Condition
            </button>
          </div>

          <div className="space-y-2.5">
            {terms.map((term, idx) => (
              <div key={term.key} className="flex items-start gap-2.5">
                <span className="pt-2 text-xs font-semibold text-slate-500 w-6 shrink-0 text-right">
                  {idx + 1}.
                </span>
                <input
                  type="text"
                  aria-label={`Condition ${idx + 1}`}
                  value={term.text}
                  onChange={(e) => handleUpdateTerm(term.key, e.target.value)}
                  disabled={submitting}
                  placeholder="Enter term or condition..."
                  className="flex-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                />
                <button
                  type="button"
                  aria-label={`Delete Condition ${idx + 1}`}
                  onClick={() => handleRemoveTerm(term.key)}
                  disabled={submitting}
                  className="mt-1 inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 cursor-pointer shrink-0"
                >
                  <TrashIcon className="h-3.5 w-3.5" />
                  <span>Delete</span>
                </button>
              </div>
            ))}
          </div>

          <div className="flex justify-start pt-1">
            <button
              type="button"
              data-testid="nq-add-condition-bottom-btn"
              onClick={handleAddTerm}
              disabled={submitting}
              className="rounded-md border border-slate-300 bg-white px-3.5 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              + Add Condition
            </button>
          </div>
        </section>

        <div className="flex items-center justify-end gap-3">
          <Link
            to={isEditing && id ? `/admin/quotations/${id}` : '/admin/quotations'}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-md bg-slate-900 px-5 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            {submitting
              ? 'Saving...'
              : isEditing
                ? 'Save Quotation Changes'
                : 'Create Normal Quotation'}
          </button>
        </div>
      </form>
    </div>
  )
}
