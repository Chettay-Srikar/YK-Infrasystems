import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { supabase } from '../../lib/supabase'
import { sortCustomersBySerial } from '../../lib/customerSort'
import { getTodayIST } from '../../lib/date'
import { toInclusiveUnitPrice } from '../../lib/documentPricing'
import {
  buildDcRecipientAddress,
  computeDcLineTotal,
  DEFAULT_DC_NOTE,
  formatDcAmount,
  isChallanNoDuplicate,
  previewNextChallanNo,
} from '../../lib/deliveryChallan'
import { getQuotationType, parseNormalQuotationSnapshot } from '../../lib/normalQuotation'
import type {
  Customer,
  DeliveryChallan,
  DeliveryChallanItem,
  Material,
  Quotation,
  QuotationItem,
} from '../../types/database'
import { TrashIcon } from '../../components/DeleteActionButton'
import { SignaturePad } from '../../components/SignaturePad'

interface DcItemDraft {
  key: string
  material_id: string
  part_no: string
  description: string
  unit_price_mrp: string
  quantity: string
}

function createEmptyDcItem(): DcItemDraft {
  return {
    key: crypto.randomUUID(),
    material_id: '',
    part_no: '',
    description: '',
    unit_price_mrp: '',
    quantity: '1',
  }
}

function formatDcError(error: { code?: string; message?: string; details?: string }): string {
  const combined = `${error.message ?? ''} ${error.details ?? ''}`.toLowerCase()
  if (error.code === '23505' && combined.includes('challan_no')) {
    return 'A Delivery Challan with this number already exists. Please enter a unique DC number.'
  }
  if (error.code === '23514') {
    if (combined.includes('quantity')) return 'Item quantity must be greater than 0.'
    if (combined.includes('unit_price_mrp')) return 'Unit price must be 0 or greater.'
    return 'One or more numeric values violate database constraints.'
  }
  if (error.code === '42501') {
    return 'You do not have permission to save Delivery Challans.'
  }
  return error.message || 'Failed to save Delivery Challan.'
}

export function DeliveryChallanFormPage() {
  const { id } = useParams<{ id: string }>()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { showToast } = useToast()

  const isEditing = Boolean(id)
  const fromQuotationId = searchParams.get('fromQuotation') ?? ''
  const preselectedCustomerId = searchParams.get('customerId') ?? ''

  const [customers, setCustomers] = useState<Customer[]>([])
  const [materials, setMaterials] = useState<Material[]>([])
  const [prefilledQuotationNo, setPrefilledQuotationNo] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [challanNo, setChallanNo] = useState('')
  const [challanDate, setChallanDate] = useState(getTodayIST())
  const [customerSearch, setCustomerSearch] = useState('')
  const [customerId, setCustomerId] = useState(preselectedCustomerId)
  const [recipientName, setRecipientName] = useState('')
  const [recipientAddress, setRecipientAddress] = useState('')
  const [recipientGstin, setRecipientGstin] = useState('')
  const [yourRef, setYourRef] = useState('')
  const [note, setNote] = useState(DEFAULT_DC_NOTE)
  const [includeSignature, setIncludeSignature] = useState(false)
  const [signatureDataUrl, setSignatureDataUrl] = useState('')
  const [items, setItems] = useState<DcItemDraft[]>([createEmptyDcItem()])

  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const loadData = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    setPrefilledQuotationNo(null)

    const [custRes, matRes] = await Promise.all([
      supabase
        .from('customers')
        .select(
          'id, customer_code, name, contact_person, phone, email, address, state, pincode, gst_no, site_location'
        )
        .order('name', { ascending: true }),
      supabase
        .from('materials')
        .select('*')
        .eq('is_active', true)
        .order('name', { ascending: true }),
    ])

    if (custRes.error) {
      setLoadError(custRes.error.message || 'Failed to load customers.')
      setLoading(false)
      return
    }

    const loadedCustomers = sortCustomersBySerial((custRes.data ?? []) as Customer[])
    const loadedMaterials = (matRes.data ?? []) as Material[]
    setCustomers(loadedCustomers)
    setMaterials(loadedMaterials)

    if (isEditing && id) {
      const [dcRes, itemsRes] = await Promise.all([
        supabase.from('delivery_challans').select('*').eq('id', id).maybeSingle(),
        supabase
          .from('delivery_challan_items')
          .select('*')
          .eq('delivery_challan_id', id)
          .order('sort_order', { ascending: true }),
      ])

      if (dcRes.error || itemsRes.error) {
        setLoadError(dcRes.error?.message || itemsRes.error?.message || 'Failed to load Delivery Challan.')
        setLoading(false)
        return
      }
      if (!dcRes.data) {
        setLoadError('Delivery Challan not found.')
        setLoading(false)
        return
      }

      const dc = dcRes.data as DeliveryChallan
      const dcItems = (itemsRes.data ?? []) as DeliveryChallanItem[]

      setChallanNo(dc.challan_no)
      setChallanDate(dc.challan_date)
      setCustomerId(dc.customer_id)
      setRecipientName(dc.recipient_name)
      setRecipientAddress(dc.recipient_address)
      setRecipientGstin(dc.recipient_gstin ?? '')
      setYourRef(dc.your_ref ?? '')
      setNote(dc.note || DEFAULT_DC_NOTE)
      setIncludeSignature(Boolean(dc.signature_data_url))
      setSignatureDataUrl(dc.signature_data_url ?? '')
      setItems(
        dcItems.length > 0
          ? dcItems.map((it) => ({
              key: it.id,
              material_id: '',
              part_no: it.part_no ?? '',
              description: it.description,
              unit_price_mrp: String(it.unit_price_mrp),
              quantity: String(it.quantity),
            }))
          : [createEmptyDcItem()]
      )
    } else {
      const nextNo = await previewNextChallanNo()
      setChallanNo(nextNo)
      setChallanDate(getTodayIST())
      setNote(DEFAULT_DC_NOTE)
      setIncludeSignature(false)
      setSignatureDataUrl('')

      if (fromQuotationId) {
        const [qRes, qItemsRes] = await Promise.all([
          supabase.from('quotations').select('*').eq('id', fromQuotationId).maybeSingle(),
          supabase
            .from('quotation_items')
            .select('*')
            .eq('quotation_id', fromQuotationId)
            .order('sort_order', { ascending: true }),
        ])

        if (!qRes.error && qRes.data) {
          const q = qRes.data as Quotation
          const qItems = (qItemsRes.data ?? []) as QuotationItem[]
          const cust = loadedCustomers.find((c) => c.id === q.customer_id) ?? null
          const isNormal = getQuotationType(q) === 'normal'
          const snap = isNormal ? parseNormalQuotationSnapshot(q) : null

          setPrefilledQuotationNo(q.quotation_no)
          setCustomerId(q.customer_id)
          if (cust) {
            setRecipientName(cust.name)
            setRecipientAddress(buildDcRecipientAddress(cust))
            setRecipientGstin(snap?.customer_gst_no || cust.gst_no || '')
          } else if (snap?.customer_gst_no) {
            setRecipientGstin(snap.customer_gst_no)
          }
          setYourRef((q.contact_person ?? '').trim() || q.quotation_no)

          if (snap && snap.items.length > 0) {
            setItems(
              snap.items.map((it) => ({
                key: crypto.randomUUID(),
                material_id: it.material_id ?? '',
                part_no: it.part_no || '',
                description: it.name || it.description || '',
                unit_price_mrp: String(
                  toInclusiveUnitPrice(it.amount_before_gst, Number(it.tax_rate ?? q.tax_rate ?? 0))
                ),
                quantity: String(it.qty > 0 ? it.qty : 1),
              }))
            )
          } else if (qItems.length > 0) {
            setItems(
              qItems.map((it) => ({
                key: crypto.randomUUID(),
                material_id: '',
                part_no: '',
                description: it.description,
                unit_price_mrp: String(Number(it.amount ?? 0)),
                quantity: '1',
              }))
            )
          }
        }
      } else if (preselectedCustomerId) {
        const cust = loadedCustomers.find((c) => c.id === preselectedCustomerId)
        if (cust) {
          setCustomerId(cust.id)
          setRecipientName(cust.name)
          setRecipientAddress(buildDcRecipientAddress(cust))
          setRecipientGstin(cust.gst_no ?? '')
          if (cust.contact_person) setYourRef(cust.contact_person)
        }
      }
    }

    setLoading(false)
  }, [id, isEditing, fromQuotationId, preselectedCustomerId])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase()
    if (!q) return customers
    return customers.filter((c) =>
      [c.name, c.customer_code, c.phone, c.gst_no, c.site_location]
        .filter(Boolean)
        .some((f) => String(f).toLowerCase().includes(q))
    )
  }, [customers, customerSearch])

  function handleCustomerChange(nextCustomerId: string) {
    setCustomerId(nextCustomerId)
    const cust = customers.find((c) => c.id === nextCustomerId)
    if (cust) {
      setRecipientName(cust.name)
      setRecipientAddress(buildDcRecipientAddress(cust))
      setRecipientGstin(cust.gst_no ?? '')
      if (!yourRef.trim() && cust.contact_person) {
        setYourRef(cust.contact_person)
      }
    }
  }

  function handleMaterialPick(itemKey: string, materialId: string) {
    const mat = materials.find((m) => m.id === materialId)
    setItems((prev) =>
      prev.map((row) => {
        if (row.key !== itemKey) return row
        if (!mat) return { ...row, material_id: '' }
        return {
          ...row,
          material_id: mat.id,
          part_no: mat.part_no ?? row.part_no,
          description: mat.name,
          unit_price_mrp: String(mat.default_price ?? 0),
        }
      })
    )
  }

  function updateItem(itemKey: string, field: keyof DcItemDraft, value: string) {
    setItems((prev) =>
      prev.map((row) => (row.key === itemKey ? { ...row, [field]: value } : row))
    )
  }

  function removeItem(itemKey: string) {
    setItems((prev) => prev.filter((row) => row.key !== itemKey))
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (submitting) return
    setFormError(null)

    const trimmedNo = challanNo.trim()
    if (!trimmedNo) {
      setFormError('Delivery Challan number is required.')
      return
    }
    if (!challanDate) {
      setFormError('Delivery Challan date is required.')
      return
    }
    if (!customerId) {
      setFormError('Please select a customer.')
      return
    }
    if (!recipientName.trim()) {
      setFormError('Recipient name is required.')
      return
    }
    if (!recipientAddress.trim()) {
      setFormError('Recipient address is required.')
      return
    }

    const preparedItems: Array<{
      sort_order: number
      part_no: string | null
      description: string
      unit_price_mrp: number
      quantity: number
    }> = []

    for (let i = 0; i < items.length; i += 1) {
      const row = items[i]
      const desc = row.description.trim()
      const partNo = row.part_no.trim()
      const priceStr = row.unit_price_mrp.trim()
      const qtyStr = row.quantity.trim()

      // Skip completely empty rows
      if (!desc && !partNo && !priceStr) continue

      if (!desc) {
        setFormError(`Row ${i + 1}: Description is required.`)
        return
      }
      const parsedPrice = Number(priceStr || '0')
      const parsedQty = Number(qtyStr)
      if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
        setFormError(`Row ${i + 1}: Unit Price must be 0 or greater.`)
        return
      }
      if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
        setFormError(`Row ${i + 1}: Quantity must be greater than 0.`)
        return
      }

      preparedItems.push({
        sort_order: preparedItems.length + 1,
        part_no: partNo || null,
        description: desc,
        unit_price_mrp: parsedPrice,
        quantity: parsedQty,
      })
    }

    if (preparedItems.length === 0) {
      setFormError('Please add at least one item to the Delivery Challan.')
      return
    }

    setSubmitting(true)

    const duplicate = await isChallanNoDuplicate(trimmedNo, isEditing ? id : undefined)
    if (duplicate) {
      setSubmitting(false)
      setFormError(
        `Delivery Challan number "${trimmedNo}" already exists. Please enter a unique DC number.`
      )
      return
    }

    const headerPayload = {
      challan_no: trimmedNo,
      challan_date: challanDate,
      customer_id: customerId,
      recipient_name: recipientName.trim(),
      recipient_address: recipientAddress.trim(),
      recipient_gstin: recipientGstin.trim().toUpperCase() || null,
      your_ref: yourRef.trim() || null,
      note: note.trim() || DEFAULT_DC_NOTE,
      signature_data_url: includeSignature && signatureDataUrl ? signatureDataUrl : null,
    }

    if (isEditing && id) {
      const { error: updateErr } = await supabase
        .from('delivery_challans')
        .update({
          ...headerPayload,
          updated_at: new Date().toISOString(),
        })
        .eq('id', id)

      if (updateErr) {
        setSubmitting(false)
        setFormError(formatDcError(updateErr))
        return
      }

      const { error: delErr } = await supabase
        .from('delivery_challan_items')
        .delete()
        .eq('delivery_challan_id', id)

      if (delErr) {
        setSubmitting(false)
        setFormError(formatDcError(delErr))
        return
      }

      const { error: insErr } = await supabase.from('delivery_challan_items').insert(
        preparedItems.map((it) => ({
          delivery_challan_id: id,
          ...it,
        }))
      )

      setSubmitting(false)
      if (insErr) {
        setFormError(formatDcError(insErr))
        return
      }

      showToast(`Delivery Challan #${trimmedNo} updated.`, 'success')
      navigate(`/admin/delivery-challans/${id}`)
    } else {
      const { data: created, error: insHeaderErr } = await supabase
        .from('delivery_challans')
        .insert({
          ...headerPayload,
          created_by: user?.id ?? null,
        })
        .select('id')
        .single()

      if (insHeaderErr || !created) {
        setSubmitting(false)
        setFormError(
          insHeaderErr ? formatDcError(insHeaderErr) : 'Failed to create Delivery Challan.'
        )
        return
      }

      const newId = (created as { id: string }).id
      const { error: insItemsErr } = await supabase.from('delivery_challan_items').insert(
        preparedItems.map((it) => ({
          delivery_challan_id: newId,
          ...it,
        }))
      )

      setSubmitting(false)
      if (insItemsErr) {
        setFormError(
          `Delivery Challan header saved, but saving items failed: ${formatDcError(insItemsErr)}`
        )
        return
      }

      showToast(`Delivery Challan #${trimmedNo} created.`, 'success')
      navigate(`/admin/delivery-challans/${newId}`)
    }
  }

  if (loading) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
        <p className="text-sm text-slate-600">Loading Delivery Challan form...</p>
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="space-y-4">
        <Link to="/admin/delivery-challans" className="text-sm text-slate-600 hover:text-slate-900">
          ← Back to Delivery Challans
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

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div>
        <Link
          to={isEditing && id ? `/admin/delivery-challans/${id}` : '/admin/delivery-challans'}
          className="text-sm text-slate-600 hover:text-slate-900"
        >
          ← Back to {isEditing ? 'Delivery Challan Details' : 'Delivery Challans'}
        </Link>
        <h2 className="mt-2 text-xl font-semibold text-slate-900">
          {isEditing ? `Edit Delivery Challan #${challanNo}` : 'Create Delivery Challan'}
        </h2>
      </div>

      {prefilledQuotationNo && (
        <div className="rounded-md border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm text-blue-900">
          Prefilled from Quotation <strong>{prefilledQuotationNo}</strong>. Review the recipient
          details, unit prices, and quantities before saving.
        </div>
      )}

      {formError && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {formError}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Challan Details */}
        <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
          <h3 className="text-base font-semibold text-slate-900">Challan Details</h3>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="dc_challan_no" className="block text-sm font-medium text-slate-700 mb-1">
                DC Number <span className="text-red-600">*</span>
              </label>
              <input
                id="dc_challan_no"
                type="text"
                required
                value={challanNo}
                onChange={(e) => setChallanNo(e.target.value)}
                disabled={submitting}
                placeholder="e.g. 021"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold text-[#c11d1d] focus:border-slate-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="dc_challan_date" className="block text-sm font-medium text-slate-700 mb-1">
                Date <span className="text-red-600">*</span>
              </label>
              <input
                id="dc_challan_date"
                type="date"
                required
                value={challanDate}
                onChange={(e) => setChallanDate(e.target.value)}
                disabled={submitting}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="dc_your_ref" className="block text-sm font-medium text-slate-700 mb-1">
                YOUR REF
              </label>
              <input
                id="dc_your_ref"
                type="text"
                value={yourRef}
                onChange={(e) => setYourRef(e.target.value)}
                disabled={submitting}
                placeholder="Contact person / PO / Reference"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
              />
            </div>
          </div>
        </section>

        {/* Customer & Recipient */}
        <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
          <h3 className="text-base font-semibold text-slate-900">Customer / Recipient</h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="dc_customer_search" className="block text-sm font-medium text-slate-700 mb-1">
                Search Customer
              </label>
              <input
                id="dc_customer_search"
                type="search"
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                placeholder="Filter customers by name, code, GSTIN..."
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="dc_customer_id" className="block text-sm font-medium text-slate-700 mb-1">
                Customer <span className="text-red-600">*</span>
              </label>
              <select
                id="dc_customer_id"
                required
                value={customerId}
                onChange={(e) => handleCustomerChange(e.target.value)}
                disabled={submitting}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
              >
                <option value="">Select customer...</option>
                {filteredCustomers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.customer_code ? ` (${c.customer_code})` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="dc_recipient_name" className="block text-sm font-medium text-slate-700 mb-1">
                Recipient Name (To,) <span className="text-red-600">*</span>
              </label>
              <input
                id="dc_recipient_name"
                type="text"
                required
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
                disabled={submitting}
                placeholder="Company or recipient name"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="dc_recipient_gstin" className="block text-sm font-medium text-slate-700 mb-1">
                Recipient GSTIN
              </label>
              <input
                id="dc_recipient_gstin"
                type="text"
                value={recipientGstin}
                onChange={(e) => setRecipientGstin(e.target.value)}
                disabled={submitting}
                placeholder="Optional GSTIN"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm uppercase text-slate-900 focus:border-slate-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="dc_recipient_address" className="block text-sm font-medium text-slate-700 mb-1">
              Recipient Address <span className="text-red-600">*</span>
            </label>
            <textarea
              id="dc_recipient_address"
              rows={3}
              required
              value={recipientAddress}
              onChange={(e) => setRecipientAddress(e.target.value)}
              disabled={submitting}
              placeholder="Full delivery address..."
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
            />
          </div>
        </section>

        {/* Line Items */}
        <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Material / Items</h3>
            <p className="text-xs text-slate-500">
              Line totals are calculated from the unrounded unit price and displayed to 2 decimals.
              No tax or grand total row is printed on the Delivery Challan.
            </p>
          </div>

          <div className="space-y-4">
            {items.map((row, idx) => {
              const lineTotal = computeDcLineTotal(row.unit_price_mrp, row.quantity)
              return (
                <div
                  key={row.key}
                  className="rounded-md border border-slate-200 bg-slate-50/60 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Item #{String(idx + 1).padStart(2, '0')}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeItem(row.key)}
                      aria-label={`Remove Item ${idx + 1}`}
                      className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:text-red-900 cursor-pointer"
                    >
                      <TrashIcon className="h-3.5 w-3.5" />
                      <span>Remove</span>
                    </button>
                  </div>

                  {materials.length > 0 && (
                    <div>
                      <select
                        aria-label={`Item ${idx + 1} Material Preset`}
                        value={row.material_id}
                        onChange={(e) => handleMaterialPick(row.key, e.target.value)}
                        disabled={submitting}
                        className="w-full sm:w-80 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-slate-500 focus:outline-none"
                      >
                        <option value="">Custom item (enter manually)</option>
                        {materials.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                            {m.part_no ? ` — ${m.part_no}` : ''} (₹{m.default_price})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                    <div className="sm:col-span-3">
                      <label
                        htmlFor={`dc_part_${row.key}`}
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Part No.
                      </label>
                      <input
                        id={`dc_part_${row.key}`}
                        aria-label={`Item ${idx + 1} Part No.`}
                        type="text"
                        value={row.part_no}
                        onChange={(e) => updateItem(row.key, 'part_no', e.target.value)}
                        disabled={submitting}
                        placeholder="Part number"
                        className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                      />
                    </div>

                    <div className="sm:col-span-4">
                      <label
                        htmlFor={`dc_desc_${row.key}`}
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Description <span className="text-red-600">*</span>
                      </label>
                      <input
                        id={`dc_desc_${row.key}`}
                        aria-label={`Item ${idx + 1} Description`}
                        type="text"
                        required
                        value={row.description}
                        onChange={(e) => updateItem(row.key, 'description', e.target.value)}
                        disabled={submitting}
                        placeholder="Item description"
                        className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label
                        htmlFor={`dc_price_${row.key}`}
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Unit Price Rs. <span className="text-red-600">*</span>
                      </label>
                      <input
                        id={`dc_price_${row.key}`}
                        aria-label={`Item ${idx + 1} Unit Price`}
                        type="number"
                        step="any"
                        min="0"
                        required
                        value={row.unit_price_mrp}
                        onChange={(e) => updateItem(row.key, 'unit_price_mrp', e.target.value)}
                        disabled={submitting}
                        placeholder="0.00"
                        className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 text-right focus:border-slate-500 focus:outline-none"
                      />
                    </div>

                    <div className="sm:col-span-1">
                      <label
                        htmlFor={`dc_qty_${row.key}`}
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Qty. <span className="text-red-600">*</span>
                      </label>
                      <input
                        id={`dc_qty_${row.key}`}
                        aria-label={`Item ${idx + 1} Qty`}
                        type="number"
                        step="any"
                        min="0.001"
                        required
                        value={row.quantity}
                        onChange={(e) => updateItem(row.key, 'quantity', e.target.value)}
                        disabled={submitting}
                        className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 text-right focus:border-slate-500 focus:outline-none"
                      />
                    </div>

                    <div className="sm:col-span-2 text-right pb-2">
                      <p className="text-[11px] font-medium text-slate-500">Total Price Rs.</p>
                      <p className="text-sm font-semibold text-slate-900 tabular-nums">
                        {formatDcAmount(lineTotal)}
                      </p>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>

          <button
            type="button"
            data-testid="dc-add-item-btn"
            onClick={() => setItems((prev) => [...prev, createEmptyDcItem()])}
            disabled={submitting}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            + Add Item
          </button>
        </section>

        {/* Footer Note */}
        <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-2">
          <label htmlFor="dc_note" className="block text-sm font-medium text-slate-700">
            Footer Note
          </label>
          <input
            id="dc_note"
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            disabled={submitting}
            placeholder={DEFAULT_DC_NOTE}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
          />
        </section>

        {/* Optional Digital Signature (off by default) */}
        <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
          <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
            <input
              id="dc_include_signature"
              type="checkbox"
              checked={includeSignature}
              onChange={(e) => setIncludeSignature(e.target.checked)}
              disabled={submitting}
              className="h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-500"
            />
            <span className="text-sm font-medium text-slate-900">
              Include Digital Signature on this Delivery Challan
            </span>
          </label>
          <p className="text-xs text-slate-500">
            Optional and off by default. When enabled, the signature appears above{' '}
            <strong>Signature</strong> in the preview, print view, and PDF.
          </p>

          {includeSignature && (
            <div className="max-w-md pt-1">
              <SignaturePad
                label="Proprietor / Authorized Signature"
                value={signatureDataUrl}
                onChange={setSignatureDataUrl}
                disabled={submitting}
                testId="dc-signature-pad"
              />
            </div>
          )}
        </section>

        <div className="flex flex-wrap justify-end gap-3">
          <Link
            to={isEditing && id ? `/admin/delivery-challans/${id}` : '/admin/delivery-challans'}
            className="rounded-md border border-slate-300 bg-white px-5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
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
                ? 'Save Delivery Challan'
                : 'Create Delivery Challan'}
          </button>
        </div>
      </form>
    </div>
  )
}
