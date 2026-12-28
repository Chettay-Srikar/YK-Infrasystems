import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { sortCustomersBySerial } from '../../lib/customerSort'
import { daysSinceDate, formatIndianDate, getTodayIST } from '../../lib/date'
import { formatINR } from '../../lib/currency'
import type {
  AmcContractView,
  CompanySettings,
  Customer,
  Generator,
  GstType,
  Quotation,
  QuotationItem,
  QuotationStatus,
} from '../../types/database'
import { StatusBadge } from '../../components/StatusBadge'
import { TrashIcon } from '../../components/DeleteActionButton'
import { isQuotationNoDuplicate, previewNextAmcQuotationNo } from '../../lib/normalQuotation'
import { buildDefaultQuotationTerms } from '../../lib/ykQuotationDefaults'

function addDays(yyyyMmDd: string, days: number): string {
  const ms = Date.parse(`${yyyyMmDd}T00:00:00Z`) + days * 24 * 60 * 60 * 1000
  const d = new Date(ms)
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(
    d.getUTCDate()
  ).padStart(2, '0')}`
}

interface ItemDraft {
  key: string
  description: string
  amount: string
}

const EDITABLE_STATUSES: QuotationStatus[] = ['draft', 'sent', 'rejected', 'expired']

function termsToText(terms: unknown): string {
  if (Array.isArray(terms)) {
    return terms.map((t) => String(t)).join('\n')
  }
  return ''
}

function textToTerms(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
}

function inferGstType(state: string | null | undefined): GstType {
  const normalized = (state ?? '').trim().toLowerCase()
  if (!normalized || normalized === 'telangana' || normalized === 'ts' || normalized === 'tg') {
    return 'intra_state'
  }
  return 'inter_state'
}

function formatQuotationError(error: { code?: string; message?: string; details?: string }): string {
  const msg = (error.message ?? '').toLowerCase()
  if (msg.includes('approved quotations are frozen')) {
    return 'This quotation is approved and frozen. Create a new version instead.'
  }
  if (error.code === '23514') {
    if (msg.includes('visits_count')) return 'Visits count must be greater than 0.'
    if (msg.includes('amount')) return 'Item amounts must be 0 or greater.'
    return 'End date must be after start date.'
  }
  if (error.code === '23505') {
    return 'A quotation with this number and version already exists.'
  }
  if (error.code === '42501') {
    return 'You do not have permission to save quotations.'
  }
  return error.message || 'Failed to save quotation. Please try again.'
}

function createEmptyItem(): ItemDraft {
  return {
    key: crypto.randomUUID(),
    description: '',
    amount: '',
  }
}

export function QuotationFormPage() {
  const { id } = useParams<{ id: string }>()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()

  const isEditing = Boolean(id)
  const preselectedCustomerId = searchParams.get('customerId') ?? ''
  const renewFromContractId = searchParams.get('renewFromContractId') ?? ''

  const [customers, setCustomers] = useState<Customer[]>([])
  const [generators, setGenerators] = useState<Generator[]>([])
  const [existingQuotation, setExistingQuotation] = useState<Quotation | null>(null)
  const [renewSourceContract, setRenewSourceContract] = useState<AmcContractView | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  // Form state
  const [quotationNo, setQuotationNo] = useState('')
  const [customerSearch, setCustomerSearch] = useState('')
  const [customerId, setCustomerId] = useState(preselectedCustomerId)
  const [generatorId, setGeneratorId] = useState('')
  const [quoteDate, setQuoteDate] = useState(getTodayIST())
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [durationMonths, setDurationMonths] = useState('12')
  const [visitsCount, setVisitsCount] = useState('')
  const [contactPerson, setContactPerson] = useState('')
  const [contactPhone, setContactPhone] = useState('')
  const [gstType, setGstType] = useState<GstType>('intra_state')
  const [taxRate, setTaxRate] = useState('18')
  const [status, setStatus] = useState<QuotationStatus>('draft')
  const [termsText, setTermsText] = useState('')
  const [items, setItems] = useState<ItemDraft[]>([createEmptyItem()])

  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [partialCreatedId, setPartialCreatedId] = useState<string | null>(null)

  const loadData = useCallback(async () => {
    setLoading(true)
    setLoadError(null)

    const [custRes, genRes, settingsRes] = await Promise.all([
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
      supabase.from('company_settings').select('*').eq('id', 1).maybeSingle(),
    ])

    if (custRes.error || genRes.error) {
      setLoadError(custRes.error?.message || genRes.error?.message || 'Failed to load form options.')
      setLoading(false)
      return
    }

    const loadedCustomers = sortCustomersBySerial((custRes.data ?? []) as Customer[])
    const loadedGenerators = (genRes.data ?? []) as Generator[]
    const settings = (settingsRes.data as CompanySettings | null) ?? null

    setCustomers(loadedCustomers)
    setGenerators(loadedGenerators)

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

      setExistingQuotation(q)
      setQuotationNo(q.quotation_no ?? '')
      setCustomerId(q.customer_id)
      setGeneratorId(q.generator_id ?? '')
      setQuoteDate(q.quote_date)
      setStartDate(q.start_date)
      setEndDate(q.end_date)
      setDurationMonths(String(q.duration_months))
      setVisitsCount(String(q.visits_count))
      setContactPerson(q.contact_person ?? '')
      setContactPhone(q.contact_phone ?? '')
      setGstType(q.gst_type)
      setTaxRate(String(q.tax_rate))
      setStatus(q.status)
      setTermsText(termsToText(q.terms))
      setItems(
        qItems.length > 0
          ? qItems.map((it) => ({
            key: it.id,
            description: it.description,
            amount: String(it.amount),
          }))
          : [createEmptyItem()]
      )
    } else if (renewFromContractId) {
      const nextNo = await previewNextAmcQuotationNo()
      setQuotationNo(nextNo)
      const { data: srcData, error: srcError } = await supabase
        .from('v_contracts')
        .select('*')
        .eq('id', renewFromContractId)
        .maybeSingle()

      if (srcError) {
        setLoadError(srcError.message || 'Failed to load contract for renewal quotation.')
        setLoading(false)
        return
      }

      const src = (srcData as AmcContractView | null) ?? null
      setRenewSourceContract(src)

      if (src) {
        const cust = loadedCustomers.find((c) => c.id === src.customer_id)
        const gen = loadedGenerators.find((g) => g.id === src.generator_id)

        setCustomerId(src.customer_id)
        setGeneratorId(src.generator_id)

        if (cust) {
          setContactPerson(cust.contact_person ?? '')
          setContactPhone(cust.phone ?? '')
          setGstType(inferGstType(cust.state))
        }

        const prevDurationDays = Math.max(1, daysSinceDate(src.start_date, src.end_date))
        const nextStart = addDays(src.end_date, 1)
        const nextEnd = addDays(nextStart, prevDurationDays)
        const nextMonths = Math.max(1, Math.round(prevDurationDays / 30.4375))

        setStartDate(nextStart)
        setEndDate(nextEnd)
        setDurationMonths(String(nextMonths))
        setVisitsCount(String(src.visits_count))

        const srcTerms = termsToText(src.terms)
        if (srcTerms.trim().length > 0) {
          setTermsText(srcTerms)
        } else if (settings?.default_terms) {
          setTermsText(termsToText(settings.default_terms))
        }

        const genLabel = gen
          ? [
            gen.manufacturer,
            gen.model,
            gen.kva !== null && gen.kva !== undefined ? `${gen.kva} kVA` : null,
          ]
            .filter(Boolean)
            .join(' ') || 'Generator'
          : 'Generator'

        setItems([
          {
            key: crypto.randomUUID(),
            description: `AMC Renewal for ${genLabel} (Previous Contract: ${src.contract_no})`,
            amount: String(src.amount),
          },
        ])
      } else if (settings?.default_terms) {
        setTermsText(termsToText(settings.default_terms))
      }
    } else {
      setRenewSourceContract(null)
      const nextNo = await previewNextAmcQuotationNo()
      setQuotationNo(nextNo)
      // Prepopulate defaults for a new quotation
      const configuredDefaultTerms = settings?.default_terms
        ? termsToText(settings.default_terms)
        : ''
      if (configuredDefaultTerms.trim().length > 0) {
        setTermsText(configuredDefaultTerms)
      } else {
        setTermsText(buildDefaultQuotationTerms(12, 12).join('\n'))
      }

      if (preselectedCustomerId) {
        const cust = loadedCustomers.find((c) => c.id === preselectedCustomerId)
        if (cust) {
          setCustomerId(cust.id)
          setContactPerson(cust.contact_person ?? '')
          setContactPhone(cust.phone ?? '')
          setGstType(inferGstType(cust.state))
        }
      }
    }

    setLoading(false)
  }, [id, isEditing, preselectedCustomerId, renewFromContractId])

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

  function handleSelectCustomer(nextCustomerId: string) {
    setCustomerId(nextCustomerId)

    // Reset generator if it does not belong to the newly selected customer
    if (!generators.some((g) => g.id === generatorId && g.customer_id === nextCustomerId)) {
      setGeneratorId('')
    }

    const cust = customers.find((c) => c.id === nextCustomerId)
    if (cust) {
      setContactPerson(cust.contact_person ?? '')
      setContactPhone(cust.phone ?? '')
      setGstType(inferGstType(cust.state))
    }
  }

  function handleUpdateItem(key: string, field: 'description' | 'amount', value: string) {
    setItems((prev) => prev.map((it) => (it.key === key ? { ...it, [field]: value } : it)))
  }

  function handleAddItem() {
    setItems((prev) => [...prev, createEmptyItem()])
  }

  function handleRemoveItem(key: string) {
    setItems((prev) => (prev.length > 1 ? prev.filter((it) => it.key !== key) : prev))
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (submitting) return
    setFormError(null)

    if (!isEditing && partialCreatedId) {
      setFormError(
        'A draft quotation header was already created. Open the created draft to finish saving line items instead of submitting a duplicate.'
      )
      return
    }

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

    if (!generatorId) {
      setFormError('Please select a generator for this customer.')
      return
    }

    if (!generators.some((g) => g.id === generatorId && g.customer_id === customerId)) {
      setFormError('Selected generator does not belong to the selected customer.')
      return
    }

    if (!quoteDate || !startDate || !endDate) {
      setFormError('Quotation date, start date, and end date are required.')
      return
    }

    if (endDate <= startDate) {
      setFormError('End date must be after start date.')
      return
    }

    const parsedDuration = Number(durationMonths)
    if (!Number.isInteger(parsedDuration) || parsedDuration <= 0) {
      setFormError('Duration (months) must be a whole number greater than 0.')
      return
    }

    const parsedVisits = Number(visitsCount)
    if (!Number.isInteger(parsedVisits) || parsedVisits <= 0) {
      setFormError('Number of visits must be a whole number greater than 0.')
      return
    }

    const parsedTaxRate = Number(taxRate)
    if (taxRate.trim() === '' || Number.isNaN(parsedTaxRate) || parsedTaxRate < 0) {
      setFormError('Tax rate must be a valid non-negative number.')
      return
    }

    if (items.length === 0) {
      setFormError('Please add at least one quotation item.')
      return
    }

    const preparedItems: { sort_order: number; description: string; amount: number }[] = []
    for (let i = 0; i < items.length; i += 1) {
      const desc = items[i].description.trim()
      const amtStr = items[i].amount.trim()
      const amt = Number(amtStr)
      if (!desc) {
        setFormError(`Line item #${i + 1}: description is required.`)
        return
      }
      if (amtStr === '' || Number.isNaN(amt) || amt < 0) {
        setFormError(`Line item #${i + 1}: enter a valid non-negative amount.`)
        return
      }
      preparedItems.push({
        sort_order: i + 1,
        description: desc,
        amount: amt,
      })
    }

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

    // Header payload — sends user-confirmed quotation_no; DB triggers compute subtotal, cgst, sgst, igst, total
    const headerPayload = {
      quotation_no: trimmedQuotationNo,
      customer_id: customerId,
      generator_id: generatorId,
      quote_date: quoteDate,
      start_date: startDate,
      end_date: endDate,
      duration_months: parsedDuration,
      visits_count: parsedVisits,
      contact_person: contactPerson.trim() || null,
      contact_phone: contactPhone.trim() || null,
      tax_rate: parsedTaxRate,
      gst_type: gstType,
      status,
      terms: textToTerms(termsText),
    }

    if (isEditing && id) {
      const { error: updateHeaderError } = await supabase
        .from('quotations')
        .update(headerPayload)
        .eq('id', id)

      if (updateHeaderError) {
        setSubmitting(false)
        setFormError(formatQuotationError(updateHeaderError))
        return
      }

      const { error: deleteItemsError } = await supabase
        .from('quotation_items')
        .delete()
        .eq('quotation_id', id)

      if (deleteItemsError) {
        setSubmitting(false)
        setFormError(formatQuotationError(deleteItemsError))
        return
      }

      const { error: insertItemsError } = await supabase.from('quotation_items').insert(
        preparedItems.map((it) => ({
          quotation_id: id,
          sort_order: it.sort_order,
          description: it.description,
          amount: it.amount,
        }))
      )

      setSubmitting(false)

      if (insertItemsError) {
        setFormError(formatQuotationError(insertItemsError))
        return
      }

      navigate(`/admin/quotations/${id}`)
    } else {
      const { data: created, error: insertHeaderError } = await supabase
        .from('quotations')
        .insert(headerPayload)
        .select('id')
        .single()

      if (insertHeaderError || !created) {
        setSubmitting(false)
        setFormError(
          insertHeaderError
            ? formatQuotationError(insertHeaderError)
            : 'Failed to create quotation.'
        )
        return
      }

      const newQuotationId = (created as { id: string }).id

      const { error: insertItemsError } = await supabase.from('quotation_items').insert(
        preparedItems.map((it) => ({
          quotation_id: newQuotationId,
          sort_order: it.sort_order,
          description: it.description,
          amount: it.amount,
        }))
      )

      setSubmitting(false)

      if (insertItemsError) {
        setPartialCreatedId(newQuotationId)
        setFormError(
          `Partial save: Quotation header was created, but saving line items failed (${formatQuotationError(insertItemsError)}). Open the created draft below to add line items without creating a duplicate.`
        )
        return
      }

      navigate(`/admin/quotations/${newQuotationId}`)
    }
  }

  if (loading) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
        <p className="text-sm text-slate-600">Loading quotation form...</p>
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
            Quotation <span className="font-medium">{existingQuotation.quotation_no}</span> (v
            {existingQuotation.version}) is approved and locked by the database. To make changes,
            open the quotation details page and use <strong>Create New Version</strong>.
          </p>
          <div className="pt-2">
            <Link
              to={`/admin/quotations/${existingQuotation.id}`}
              className="inline-block rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
            >
              View Quotation
            </Link>
          </div>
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
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h2 className="text-xl font-semibold text-slate-900">
            {isEditing && existingQuotation
              ? `Edit Quotation ${existingQuotation.quotation_no} (v${existingQuotation.version})`
              : renewSourceContract
                ? 'Create Renewal Quotation'
                : 'Create Quotation'}
          </h2>
          {existingQuotation && <StatusBadge status={existingQuotation.status} />}
        </div>
        <p className="text-sm text-slate-600">
          Quotation number and GST totals (subtotal, CGST/SGST/IGST, grand total) are generated
          automatically by the database.
        </p>
      </div>

      {!isEditing && renewSourceContract && (
        <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-950 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <p className="font-semibold">
              Creating Renewal Quotation for {renewSourceContract.contract_no}
            </p>
            <p className="text-xs text-indigo-800 mt-0.5">
              Previous period: {formatIndianDate(renewSourceContract.start_date)} to{' '}
              {formatIndianDate(renewSourceContract.end_date)} · Visits:{' '}
              {renewSourceContract.visits_count} · Previous Amount: ₹{' '}
              {formatINR(renewSourceContract.amount)}
            </p>
          </div>
          <Link
            to={`/admin/contracts/${renewSourceContract.id}`}
            className="text-xs font-semibold text-indigo-800 underline whitespace-nowrap"
          >
            View Previous Contract →
          </Link>
        </div>
      )}

      {formError && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 space-y-2"
        >
          <p>{formError}</p>
          {partialCreatedId && (
            <Link
              to={`/admin/quotations/${partialCreatedId}/edit`}
              className="inline-block rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
            >
              Open Created Quotation Draft →
            </Link>
          )}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Customer & Generator Selection */}
        <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
          <h3 className="text-base font-semibold text-slate-900">Customer & Generator</h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="customer_search"
                className="block text-sm font-medium text-slate-700 mb-1"
              >
                Search Customer
              </label>
              <input
                id="customer_search"
                type="search"
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                disabled={submitting}
                placeholder="Filter by name, code, phone, GST..."
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              />
            </div>

            <div>
              <label htmlFor="customer_id" className="block text-sm font-medium text-slate-700 mb-1">
                Customer <span className="text-red-600">*</span>
              </label>
              <select
                id="customer_id"
                required
                value={customerId}
                onChange={(e) => handleSelectCustomer(e.target.value)}
                disabled={submitting}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              >
                <option value="">Select customer...</option>
                {filteredCustomers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.customer_code ? `${c.customer_code} — ${c.name}` : c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {selectedCustomer && (
            <div className="rounded-md border border-slate-200 bg-slate-50 p-4 text-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">
                Selected Customer Details
              </p>
              <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-2">
                <div>
                  <dt className="text-xs text-slate-500">Name</dt>
                  <dd className="font-medium text-slate-900">{selectedCustomer.name}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Customer Code</dt>
                  <dd className="text-slate-800">{selectedCustomer.customer_code || '—'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Contact Person</dt>
                  <dd className="text-slate-800">{selectedCustomer.contact_person || '—'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Phone</dt>
                  <dd className="text-slate-800">{selectedCustomer.phone || '—'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Email</dt>
                  <dd className="text-slate-800">{selectedCustomer.email || '—'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">GST No</dt>
                  <dd className="text-slate-800">{selectedCustomer.gst_no || '—'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">State</dt>
                  <dd className="text-slate-800">{selectedCustomer.state || '—'}</dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs text-slate-500">Address</dt>
                  <dd className="text-slate-800">
                    {[selectedCustomer.address, selectedCustomer.state, selectedCustomer.pincode]
                      .filter(Boolean)
                      .join(', ') || '—'}
                  </dd>
                </div>
              </dl>
            </div>
          )}

          <div>
            <label htmlFor="generator_id" className="block text-sm font-medium text-slate-700 mb-1">
              Generator <span className="text-red-600">*</span>
            </label>
            <select
              id="generator_id"
              required
              value={generatorId}
              onChange={(e) => setGeneratorId(e.target.value)}
              disabled={submitting || !customerId}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
            >
              <option value="">
                {!customerId
                  ? 'Select a customer first'
                  : customerGenerators.length === 0
                    ? 'No generators found for this customer'
                    : 'Select generator...'}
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
                    .join(' · ') || g.id}
                </option>
              ))}
            </select>
          </div>
        </section>

        {/* Quotation Details */}
        <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
          <h3 className="text-base font-semibold text-slate-900">Quotation & AMC Period Details</h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label htmlFor="quotation_no" className="block text-sm font-medium text-slate-700 mb-1">
                Quotation Number <span className="text-red-600">*</span>
              </label>
              <input
                id="quotation_no"
                type="text"
                required
                value={quotationNo}
                onChange={(e) => setQuotationNo(e.target.value)}
                disabled={submitting}
                placeholder="e.g. YK/AMC-001-26/27"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              />
            </div>

            <div>
              <label htmlFor="quote_date" className="block text-sm font-medium text-slate-700 mb-1">
                Quotation Date <span className="text-red-600">*</span>
              </label>
              <input
                id="quote_date"
                type="date"
                required
                value={quoteDate}
                onChange={(e) => setQuoteDate(e.target.value)}
                disabled={submitting}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              />
            </div>

            <div>
              <label htmlFor="status" className="block text-sm font-medium text-slate-700 mb-1">
                Status <span className="text-red-600">*</span>
              </label>
              <select
                id="status"
                value={status}
                onChange={(e) => setStatus(e.target.value as QuotationStatus)}
                disabled={submitting}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              >
                {EDITABLE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s.charAt(0).toUpperCase() + s.slice(1)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="start_date" className="block text-sm font-medium text-slate-700 mb-1">
                Service Start Date <span className="text-red-600">*</span>
              </label>
              <input
                id="start_date"
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                disabled={submitting}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              />
            </div>

            <div>
              <label htmlFor="end_date" className="block text-sm font-medium text-slate-700 mb-1">
                Service End Date <span className="text-red-600">*</span>
              </label>
              <input
                id="end_date"
                type="date"
                required
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                disabled={submitting}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="duration_months"
                className="block text-sm font-medium text-slate-700 mb-1"
              >
                Duration (Months) <span className="text-red-600">*</span>
              </label>
              <input
                id="duration_months"
                type="number"
                min="1"
                step="1"
                required
                value={durationMonths}
                onChange={(e) => setDurationMonths(e.target.value)}
                disabled={submitting}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="visits_count"
                className="block text-sm font-medium text-slate-700 mb-1"
              >
                Number of Visits <span className="text-red-600">*</span>
              </label>
              <input
                id="visits_count"
                type="number"
                min="1"
                step="1"
                required
                value={visitsCount}
                onChange={(e) => setVisitsCount(e.target.value)}
                disabled={submitting}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              />
            </div>

            <div>
              <label htmlFor="gst_type" className="block text-sm font-medium text-slate-700 mb-1">
                GST Type <span className="text-red-600">*</span>
              </label>
              <select
                id="gst_type"
                value={gstType}
                onChange={(e) => setGstType(e.target.value as GstType)}
                disabled={submitting}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              >
                <option value="intra_state">Intra-State (Telangana — CGST + SGST)</option>
                <option value="inter_state">Inter-State (Other State — IGST)</option>
              </select>
            </div>

            <div>
              <label htmlFor="tax_rate" className="block text-sm font-medium text-slate-700 mb-1">
                Tax Rate (%) <span className="text-red-600">*</span>
              </label>
              <input
                id="tax_rate"
                type="number"
                step="any"
                min="0"
                required
                value={taxRate}
                onChange={(e) => setTaxRate(e.target.value)}
                disabled={submitting}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="contact_person"
                className="block text-sm font-medium text-slate-700 mb-1"
              >
                Attention / Contact Person
              </label>
              <input
                id="contact_person"
                type="text"
                value={contactPerson}
                onChange={(e) => setContactPerson(e.target.value)}
                disabled={submitting}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="contact_phone"
                className="block text-sm font-medium text-slate-700 mb-1"
              >
                Contact Phone
              </label>
              <input
                id="contact_phone"
                type="tel"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                disabled={submitting}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              />
            </div>
          </div>
        </section>

        {/* Quotation Line Items */}
        <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Quotation Line Items</h3>
              <p className="text-xs text-slate-500">
                Enter each service, AMC scope, spare part, or charge description and its line amount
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
            {items.map((item, idx) => (
              <div
                key={item.key}
                className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start rounded-md border border-slate-200 bg-slate-50 p-3"
              >
                <div className="sm:col-span-1 text-xs font-semibold text-slate-500 pt-2">
                  #{idx + 1}
                </div>

                <div className="sm:col-span-7">
                  <label
                    htmlFor={`desc_${item.key}`}
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Description <span className="text-red-600">*</span>
                  </label>
                  <textarea
                    id={`desc_${item.key}`}
                    rows={2}
                    required
                    value={item.description}
                    onChange={(e) => handleUpdateItem(item.key, 'description', e.target.value)}
                    disabled={submitting}
                    placeholder="e.g. Comprehensive AMC charges for 125 kVA DG Set (periodic preventive maintenance)"
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label
                    htmlFor={`amt_${item.key}`}
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Amount (INR) <span className="text-red-600">*</span>
                  </label>
                  <input
                    id={`amt_${item.key}`}
                    type="number"
                    step="any"
                    min="0"
                    required
                    value={item.amount}
                    onChange={(e) => handleUpdateItem(item.key, 'amount', e.target.value)}
                    disabled={submitting}
                    placeholder="0.00"
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
                  />
                </div>

                <div className="sm:col-span-1 flex sm:justify-end sm:pt-6">
                  <button
                    type="button"
                    disabled={submitting || items.length <= 1}
                    title={
                      items.length <= 1
                        ? 'At least one quotation line item is required'
                        : `Delete line item #${idx + 1}`
                    }
                    onClick={() => handleRemoveItem(item.key)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:text-red-800 disabled:text-slate-400 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <TrashIcon className="h-3.5 w-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
            Financial totals (Subtotal, CGST, SGST / IGST, and Grand Total) are computed by
            Supabase database triggers upon saving and displayed on the quotation details & PDF.
          </div>

          {isEditing && existingQuotation && (
            <div className="rounded-md border border-slate-200 bg-white p-4 text-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">
                Current Saved Totals (Database-Calculated)
              </p>
              <dl className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div>
                  <dt className="text-xs text-slate-500">Subtotal</dt>
                  <dd className="font-medium text-slate-900">
                    {Number(existingQuotation.subtotal).toLocaleString('en-IN', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">CGST</dt>
                  <dd className="text-slate-800">
                    {Number(existingQuotation.cgst).toLocaleString('en-IN', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">SGST</dt>
                  <dd className="text-slate-800">
                    {Number(existingQuotation.sgst).toLocaleString('en-IN', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">IGST</dt>
                  <dd className="text-slate-800">
                    {Number(existingQuotation.igst).toLocaleString('en-IN', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Grand Total</dt>
                  <dd className="font-semibold text-slate-900">
                    {Number(existingQuotation.total).toLocaleString('en-IN', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </dd>
                </div>
              </dl>
            </div>
          )}
        </section>

        {/* Terms & Conditions */}
        <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Terms & Conditions</h3>
            <p className="text-xs text-slate-500">
              Enter one term per line (validity, payment terms, scope exclusions). Numbering is
              applied automatically in the quotation PDF.
            </p>
          </div>
          <textarea
            id="terms"
            rows={6}
            value={termsText}
            onChange={(e) => setTermsText(e.target.value)}
            disabled={submitting}
            placeholder={'Quotation validity: 30 days from quotation date.\nPayment terms: 100% advance / within 15 days of invoice.\nSpare parts & consumables charged extra as actuals.'}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
          />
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
                : 'Create Quotation'}
          </button>
        </div>
      </form>
    </div>
  )
}
