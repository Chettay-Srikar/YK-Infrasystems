import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { supabase } from '../../lib/supabase'
import { sortCustomersBySerial } from '../../lib/customerSort'
import { formatINR } from '../../lib/currency'
import { toInclusiveUnitPrice, toPreGstUnitPrice } from '../../lib/documentPricing'
import { encodeInvoiceItemDescription, parseInvoiceItemMeta } from '../../lib/invoiceItemMeta'
import { isInvoiceNoDuplicate, previewNextInvoiceNo } from '../../lib/invoiceNumber'
import {
  encodeInvoiceRemarksWithTerms,
  parseInvoiceTermsAndRemarks,
  resolveDefaultInvoiceTerms,
} from '../../lib/invoiceTerms'
import type {
  AmcContractView,
  CompanySettings,
  Customer,
  DeliveryChallan,
  DeliveryChallanItem,
  Generator,
  GstType,
  InvoiceItem,
  InvoiceStatus,
  Material,
  RepairInvoice,
  VisitView,
} from '../../types/database'
import { StatusBadge } from '../../components/StatusBadge'
import { TrashIcon } from '../../components/DeleteActionButton'

interface ItemDraft {
  key: string
  material_id: string
  name: string
  part_no: string
  hsn: string
  description: string
  quantity: string
  unit: string
  unit_price: string
}

interface TermDraft {
  key: string
  text: string
}

const FORM_STATUSES: InvoiceStatus[] = ['draft', 'submitted']

function inferGstType(state: string | null | undefined): GstType {
  const normalized = (state ?? '').trim().toLowerCase()
  if (!normalized || normalized === 'telangana' || normalized === 'ts' || normalized === 'tg') {
    return 'intra_state'
  }
  return 'inter_state'
}

function createEmptyItem(): ItemDraft {
  return {
    key: crypto.randomUUID(),
    material_id: '',
    name: '',
    part_no: '',
    hsn: '',
    description: '',
    quantity: '1',
    unit: 'nos',
    unit_price: '',
  }
}

function formatInvoiceError(error: { code?: string; message?: string; details?: string }): string {
  const msg = (error.message ?? '').toLowerCase()
  if (msg.includes('approved invoices are immutable')) {
    return 'Approved invoices are frozen and cannot be modified.'
  }
  if (error.code === '23505' && `${error.message ?? ''} ${error.details ?? ''}`.toLowerCase().includes('invoice_no')) {
    return 'An invoice with this Invoice Number already exists. Please enter a unique Invoice Number.'
  }
  if (error.code === '23514') {
    if (msg.includes('quantity')) return 'Item quantity must be greater than 0.'
    if (msg.includes('unit_price')) return 'Item unit price must be 0 or greater.'
    if (msg.includes('labour_charges')) return 'Labour charges must be 0 or greater.'
    if (msg.includes('additional_charges')) return 'Additional charges must be 0 or greater.'
    return 'One or more numeric values violate database constraints.'
  }
  if (error.code === '42501') {
    return 'You do not have permission to save repair invoices.'
  }
  return error.message || 'Failed to save repair invoice. Please try again.'
}

export function RepairInvoiceFormPage() {
  const { id } = useParams<{ id: string }>()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { user } = useAuth()

  const isEditing = Boolean(id)
  const preselectedCustomerId = searchParams.get('customerId') ?? ''
  const preselectedVisitId = searchParams.get('visitId') ?? ''
  const preselectedDcId = searchParams.get('fromDc') ?? ''

  const [customers, setCustomers] = useState<Customer[]>([])
  const [generators, setGenerators] = useState<Generator[]>([])
  const [contracts, setContracts] = useState<AmcContractView[]>([])
  const [visits, setVisits] = useState<VisitView[]>([])
  const [materials, setMaterials] = useState<Material[]>([])
  const [existingInvoice, setExistingInvoice] = useState<RepairInvoice | null>(null)
  const [nextInvoiceNoPreview, setNextInvoiceNoPreview] = useState<string>('')
  const [prefilledDcNo, setPrefilledDcNo] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  // Form state
  const [invoiceNo, setInvoiceNo] = useState('')
  const [customerSearch, setCustomerSearch] = useState('')
  const [customerId, setCustomerId] = useState(preselectedCustomerId)
  const [generatorId, setGeneratorId] = useState('')
  const [visitId, setVisitId] = useState(preselectedVisitId)
  const [contractId, setContractId] = useState('')
  const [repairDescription, setRepairDescription] = useState('')
  const [technicianRemarks, setTechnicianRemarks] = useState('')
  const [additionalCharges, setAdditionalCharges] = useState('0')
  const [gstType, setGstType] = useState<GstType>('intra_state')
  const [taxRate, setTaxRate] = useState('18')
  const [status, setStatus] = useState<InvoiceStatus>('draft')
  const [items, setItems] = useState<ItemDraft[]>([createEmptyItem()])
  const [defaultTerms, setDefaultTerms] = useState<string[]>([])
  const [terms, setTerms] = useState<TermDraft[]>([])

  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [partialCreatedId, setPartialCreatedId] = useState<string | null>(null)

  const loadData = useCallback(async () => {
    setLoading(true)
    setLoadError(null)

    const [custRes, genRes, contractRes, visitRes, matRes, companyRes] = await Promise.all([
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
      supabase.from('v_contracts').select('*').order('created_at', { ascending: false }),
      supabase.from('v_visits').select('*').order('scheduled_date', { ascending: false }),
      supabase
        .from('materials')
        .select('*')
        .eq('is_active', true)
        .order('name', { ascending: true }),
      supabase.from('company_settings').select('*').eq('id', 1).maybeSingle(),
    ])

    if (custRes.error || genRes.error || contractRes.error || visitRes.error) {
      setLoadError(
        custRes.error?.message ||
          genRes.error?.message ||
          contractRes.error?.message ||
          visitRes.error?.message ||
          'Failed to load form options.'
      )
      setLoading(false)
      return
    }

    const loadedCustomers = sortCustomersBySerial((custRes.data ?? []) as Customer[])
    const loadedGenerators = (genRes.data ?? []) as Generator[]
    const loadedContracts = (contractRes.data ?? []) as AmcContractView[]
    const loadedVisits = (visitRes.data ?? []) as VisitView[]
    const loadedMaterials = (matRes.data ?? []) as Material[]
    const loadedCompany = (companyRes.data as CompanySettings | null) ?? null
    const resolvedDefaults = resolveDefaultInvoiceTerms(loadedCompany)
    setDefaultTerms(resolvedDefaults)

    setCustomers(loadedCustomers)
    setGenerators(loadedGenerators)
    setContracts(loadedContracts)
    setVisits(loadedVisits)
    setMaterials(loadedMaterials)

    if (isEditing && id) {
      const [invRes, itemsRes] = await Promise.all([
        supabase.from('repair_invoices').select('*').eq('id', id).maybeSingle(),
        supabase.from('invoice_items').select('*').eq('invoice_id', id),
      ])

      if (invRes.error || itemsRes.error) {
        setLoadError(invRes.error?.message || itemsRes.error?.message || 'Failed to load invoice.')
        setLoading(false)
        return
      }

      if (!invRes.data) {
        setLoadError('Repair invoice not found.')
        setLoading(false)
        return
      }

      const inv = invRes.data as RepairInvoice
      const invItems = (itemsRes.data ?? []) as InvoiceItem[]
      const parsedTermsAndRemarks = parseInvoiceTermsAndRemarks(inv, loadedCompany)

      setExistingInvoice(inv)
      setInvoiceNo(inv.invoice_no ?? '')
      setCustomerId(inv.customer_id)
      setGeneratorId(inv.generator_id ?? '')
      setVisitId(inv.visit_id ?? '')
      setContractId(inv.contract_id ?? '')
      setRepairDescription(inv.repair_description ?? '')
      setTechnicianRemarks(parsedTermsAndRemarks.remarks)
      setTerms(
        parsedTermsAndRemarks.terms.map((text) => ({
          key: crypto.randomUUID(),
          text,
        }))
      )
      setAdditionalCharges(String(inv.additional_charges))
      setGstType(inv.gst_type)
      setTaxRate(String(inv.tax_rate))
      setStatus(inv.status === 'submitted' ? 'submitted' : 'draft')
      setItems(
        invItems.length > 0
          ? invItems.map((it) => {
              const meta = parseInvoiceItemMeta(it)
              return {
                key: it.id,
                material_id: it.material_id ?? '',
                name: it.name,
                part_no: meta.partNo,
                hsn: meta.hsn,
                description: meta.notes,
                quantity: String(it.quantity),
                unit: it.unit || 'nos',
                unit_price: String(toInclusiveUnitPrice(Number(it.unit_price), Number(inv.tax_rate))),
              }
            })
          : []
      )
    } else {
      const nextNo = await previewNextInvoiceNo()
      setNextInvoiceNoPreview(nextNo)
      setInvoiceNo(nextNo)
      setTerms(
        resolvedDefaults.map((text) => ({
          key: crypto.randomUUID(),
          text,
        }))
      )

      if (preselectedDcId) {
        const [dcRes, dcItemsRes] = await Promise.all([
          supabase.from('delivery_challans').select('*').eq('id', preselectedDcId).maybeSingle(),
          supabase
            .from('delivery_challan_items')
            .select('*')
            .eq('delivery_challan_id', preselectedDcId)
            .order('sort_order', { ascending: true }),
        ])

        if (!dcRes.error && dcRes.data) {
          const dc = dcRes.data as DeliveryChallan
          const dcItems = (dcItemsRes.data ?? []) as DeliveryChallanItem[]
          setPrefilledDcNo(dc.challan_no)
          setCustomerId(dc.customer_id)
          setRepairDescription(`Delivery Challan #${dc.challan_no}`)
          const cust = loadedCustomers.find((c) => c.id === dc.customer_id)
          if (cust) {
            setGstType(inferGstType(cust.state))
          }
          if (dcItems.length > 0) {
            setItems(
              dcItems.map((it) => {
                const normPart = (it.part_no ?? '').trim().toLowerCase()
                const normDesc = it.description.trim().toLowerCase()
                const matchedMat =
                  (normPart
                    ? loadedMaterials.find((m) => (m.part_no ?? '').trim().toLowerCase() === normPart)
                    : undefined) ??
                  loadedMaterials.find((m) => m.name.trim().toLowerCase() === normDesc)
                return {
                  key: crypto.randomUUID(),
                  material_id: matchedMat?.id ?? '',
                  name: it.description,
                  part_no: it.part_no ?? matchedMat?.part_no ?? '',
                  hsn: matchedMat?.hsn ?? '',
                  description: '',
                  quantity: String(it.quantity),
                  unit: matchedMat?.unit || 'nos',
                  unit_price: String(it.unit_price_mrp),
                }
              })
            )
          }
        }
      } else if (preselectedVisitId) {
        const targetVisit = loadedVisits.find((v) => v.id === preselectedVisitId)
        if (targetVisit) {
          const targetContract = loadedContracts.find((c) => c.id === targetVisit.contract_id)
          if (targetContract) {
            setCustomerId(targetContract.customer_id)
            setGeneratorId(targetContract.generator_id)
            setContractId(targetContract.id)
            setVisitId(targetVisit.id)
            const cust = loadedCustomers.find((c) => c.id === targetContract.customer_id)
            if (cust) setGstType(inferGstType(cust.state))
          }
        }
      } else if (preselectedCustomerId) {
        const cust = loadedCustomers.find((c) => c.id === preselectedCustomerId)
        if (cust) {
          setCustomerId(cust.id)
          setGstType(inferGstType(cust.state))
        }
      }
    }

    setLoading(false)
  }, [id, isEditing, preselectedCustomerId, preselectedVisitId, preselectedDcId])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const contractMap = useMemo(() => {
    const map = new Map<string, AmcContractView>()
    for (const c of contracts) map.set(c.id, c)
    return map
  }, [contracts])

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

  const customerVisits = useMemo(() => {
    if (!customerId) return []
    return visits.filter((v) => contractMap.get(v.contract_id)?.customer_id === customerId)
  }, [visits, contractMap, customerId])

  function handleSelectCustomer(nextCustomerId: string) {
    setCustomerId(nextCustomerId)

    if (!generators.some((g) => g.id === generatorId && g.customer_id === nextCustomerId)) {
      setGeneratorId('')
    }

    const currentVisitContract = visitId
      ? contractMap.get(visits.find((v) => v.id === visitId)?.contract_id ?? '')
      : null
    if (!currentVisitContract || currentVisitContract.customer_id !== nextCustomerId) {
      setVisitId('')
      setContractId('')
    }

    const cust = customers.find((c) => c.id === nextCustomerId)
    if (cust) {
      setGstType(inferGstType(cust.state))
    }
  }

  function handleSelectVisit(nextVisitId: string) {
    setVisitId(nextVisitId)
    if (!nextVisitId) {
      setContractId('')
      return
    }
    const v = visits.find((row) => row.id === nextVisitId)
    const c = v ? contractMap.get(v.contract_id) : undefined
    if (c) {
      setContractId(c.id)
      if (!generatorId) {
        setGeneratorId(c.generator_id)
      }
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
          unit: mat.unit || 'nos',
          unit_price: String(mat.default_price),
        }
      })
    )
  }

  function handleUpdateItem(
    key: string,
    field: 'name' | 'part_no' | 'hsn' | 'description' | 'quantity' | 'unit_price',
    value: string
  ) {
    setItems((prev) => prev.map((it) => (it.key === key ? { ...it, [field]: value } : it)))
  }

  function handleAddItem() {
    setItems((prev) => [...prev, createEmptyItem()])
  }

  function handleRemoveItem(key: string) {
    setItems((prev) => prev.filter((it) => it.key !== key))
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

    if (!isEditing && partialCreatedId) {
      setFormError(
        'A draft repair invoice header was already created. Open the created draft to finish saving line items instead of submitting a duplicate.'
      )
      return
    }

    if (existingInvoice?.status === 'approved') {
      setFormError('Approved invoices are immutable and cannot be modified.')
      return
    }

    if (!customerId) {
      setFormError('Please select a customer.')
      return
    }

    const trimmedInvoiceNo = invoiceNo.trim()
    if (!trimmedInvoiceNo) {
      setFormError('Invoice Number is required.')
      return
    }

    if (generatorId && !generators.some((g) => g.id === generatorId && g.customer_id === customerId)) {
      setFormError('Selected generator does not belong to the selected customer.')
      return
    }

    const preservedLabour = isEditing && existingInvoice ? Number(existingInvoice.labour_charges ?? 0) : 0

    const parsedAdditional = Number(additionalCharges)
    if (additionalCharges.trim() === '' || Number.isNaN(parsedAdditional) || parsedAdditional < 0) {
      setFormError('Additional charges must be 0 or greater.')
      return
    }

    const parsedTaxRate = Number(taxRate)
    if (taxRate.trim() === '' || Number.isNaN(parsedTaxRate) || parsedTaxRate < 0) {
      setFormError('Tax rate must be 0 or greater.')
      return
    }

    const preparedItems: {
      material_id: string | null
      name: string
      description: string | null
      quantity: number
      unit: string
      unit_price: number
    }[] = []

    for (let i = 0; i < items.length; i += 1) {
      const it = items[i]
      const name = it.name.trim()
      const qty = Number(it.quantity)
      const unit = it.unit.trim() || 'nos'
      const price = Number(it.unit_price)

      if (!name) {
        setFormError(`Line item #${i + 1}: item name is required.`)
        return
      }
      if (it.quantity.trim() === '' || Number.isNaN(qty) || qty <= 0) {
        setFormError(`Line item #${i + 1}: quantity must be greater than 0.`)
        return
      }
      if (it.unit_price.trim() === '' || Number.isNaN(price) || price < 0) {
        setFormError(`Line item #${i + 1}: unit price must be 0 or greater.`)
        return
      }

      const preGstPrice = toPreGstUnitPrice(price, parsedTaxRate)

      preparedItems.push({
        material_id: it.material_id || null,
        name,
        description: encodeInvoiceItemDescription(it.part_no, it.hsn, it.description),
        quantity: qty,
        unit,
        unit_price: preGstPrice,
      })
    }

    if (preparedItems.length === 0 && preservedLabour === 0 && parsedAdditional === 0) {
      setFormError('Add at least one line item or enter additional charges.')
      return
    }

    setSubmitting(true)

    const invoiceNoChanged = !isEditing || trimmedInvoiceNo !== (existingInvoice?.invoice_no ?? '').trim()
    if (invoiceNoChanged) {
      const duplicate = await isInvoiceNoDuplicate(trimmedInvoiceNo, isEditing ? id : undefined)
      if (duplicate) {
        setSubmitting(false)
        setFormError(
          `Invoice number "${trimmedInvoiceNo}" already exists. Please enter a unique invoice number.`
        )
        return
      }
    }

    // Header payload — sends user-confirmed invoice_no; DB triggers compute materials_total, subtotal, cgst, sgst, igst, total
    const headerPayload = {
      invoice_no: trimmedInvoiceNo,
      customer_id: customerId,
      generator_id: generatorId || null,
      visit_id: visitId || null,
      contract_id: contractId || null,
      repair_description: repairDescription.trim() || null,
      technician_remarks: encodeInvoiceRemarksWithTerms(
        technicianRemarks,
        terms.map((t) => t.text),
        defaultTerms
      ),
      labour_charges: preservedLabour,
      additional_charges: parsedAdditional,
      tax_rate: parsedTaxRate,
      gst_type: gstType,
      status,
    }

    if (isEditing && id) {
      const { error: updateHeaderError } = await supabase
        .from('repair_invoices')
        .update(headerPayload)
        .eq('id', id)

      if (updateHeaderError) {
        setSubmitting(false)
        setFormError(formatInvoiceError(updateHeaderError))
        return
      }

      const { error: deleteItemsError } = await supabase
        .from('invoice_items')
        .delete()
        .eq('invoice_id', id)

      if (deleteItemsError) {
        setSubmitting(false)
        setFormError(formatInvoiceError(deleteItemsError))
        return
      }

      if (preparedItems.length > 0) {
        const { error: insertItemsError } = await supabase.from('invoice_items').insert(
          preparedItems.map((it) => ({
            invoice_id: id,
            ...it,
          }))
        )

        if (insertItemsError) {
          setSubmitting(false)
          setFormError(formatInvoiceError(insertItemsError))
          return
        }
      }

      setSubmitting(false)
      navigate(`/admin/repair-invoices/${id}`)
    } else {
      const { data: created, error: insertHeaderError } = await supabase
        .from('repair_invoices')
        .insert({
          ...headerPayload,
          created_by: user?.id ?? null,
        })
        .select('id')
        .single()

      if (insertHeaderError || !created) {
        setSubmitting(false)
        setFormError(
          insertHeaderError
            ? formatInvoiceError(insertHeaderError)
            : 'Failed to create repair invoice.'
        )
        return
      }

      const newInvoiceId = (created as { id: string }).id

      if (preparedItems.length > 0) {
        const { error: insertItemsError } = await supabase.from('invoice_items').insert(
          preparedItems.map((it) => ({
            invoice_id: newInvoiceId,
            ...it,
          }))
        )

        if (insertItemsError) {
          setSubmitting(false)
          setPartialCreatedId(newInvoiceId)
          setFormError(
            `Partial save: Invoice header was created, but saving line items failed (${formatInvoiceError(insertItemsError)}). Open the created draft below to add line items without creating a duplicate.`
          )
          return
        }
      }

      setSubmitting(false)
      navigate(`/admin/repair-invoices/${newInvoiceId}`)
    }
  }

  if (loading) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
        <p className="text-sm text-slate-600">Loading repair invoice form...</p>
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="space-y-4">
        <Link to="/admin/repair-invoices" className="text-sm text-slate-600 hover:text-slate-900">
          ← Back to Repair Invoices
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

  if (existingInvoice && existingInvoice.status === 'approved') {
    return (
      <div className="space-y-4">
        <Link
          to={`/admin/repair-invoices/${existingInvoice.id}`}
          className="text-sm text-slate-600 hover:text-slate-900"
        >
          ← Back to Invoice {existingInvoice.invoice_no ?? ''}
        </Link>
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-6 space-y-2">
          <h2 className="text-lg font-semibold text-amber-900">Approved Invoice Is Immutable</h2>
          <p className="text-sm text-amber-800">
            Invoice <span className="font-medium">{existingInvoice.invoice_no}</span> is approved
            and frozen by the database. It cannot be edited.
          </p>
          <div className="pt-2">
            <Link
              to={`/admin/repair-invoices/${existingInvoice.id}`}
              className="inline-block rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
            >
              View Invoice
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
          to={isEditing && id ? `/admin/repair-invoices/${id}` : '/admin/repair-invoices'}
          className="text-sm text-slate-600 hover:text-slate-900"
        >
          ← {isEditing ? 'Back to Invoice Details' : 'Back to Repair Invoices'}
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h2 className="text-xl font-semibold text-slate-900">
            {isEditing
              ? `Edit Repair Invoice ${existingInvoice?.invoice_no ?? ''}`
              : 'Create Repair Invoice'}
          </h2>
          {!isEditing && nextInvoiceNoPreview && (
            <span
              data-testid="next-invoice-no-preview"
              className="rounded-md border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700"
            >
              Invoice No: {nextInvoiceNoPreview}
            </span>
          )}
          {existingInvoice && <StatusBadge status={existingInvoice.status} />}
        </div>
        <p className="text-sm text-slate-600">
          Sequential financial-year invoice numbers (e.g. 001/26-27) are assigned automatically on
          creation. Line totals, subtotal, GST, and grand total are computed by Supabase triggers.
        </p>
      </div>

      {prefilledDcNo && (
        <div
          data-testid="prefilled-from-dc-banner"
          className="rounded-md border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm text-blue-900"
        >
          Prefilled from Delivery Challan <strong>#{prefilledDcNo}</strong>. Review customer,
          items, unit prices, and GST settings before saving.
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
              to={`/admin/repair-invoices/${partialCreatedId}/edit`}
              className="inline-block rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
            >
              Open Created Invoice Draft →
            </Link>
          )}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Customer, Generator & Linked Visit */}
        <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
          <h3 className="text-base font-semibold text-slate-900">
            Customer, Generator & Service Link
          </h3>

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
              <dl className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-2">
                <div>
                  <dt className="text-xs text-slate-500">Name</dt>
                  <dd className="font-medium text-slate-900">{selectedCustomer.name}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Phone</dt>
                  <dd className="text-slate-800">{selectedCustomer.phone || '—'}</dd>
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="generator_id"
                className="block text-sm font-medium text-slate-700 mb-1"
              >
                Generator (Optional)
              </label>
              <select
                id="generator_id"
                value={generatorId}
                onChange={(e) => setGeneratorId(e.target.value)}
                disabled={submitting || !customerId}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              >
                <option value="">
                  {!customerId
                    ? 'Select a customer first'
                    : customerGenerators.length === 0
                      ? 'No generators for this customer'
                      : 'None / Select generator...'}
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

            <div>
              <label htmlFor="visit_id" className="block text-sm font-medium text-slate-700 mb-1">
                Linked Service Visit (Optional)
              </label>
              <select
                id="visit_id"
                value={visitId}
                onChange={(e) => handleSelectVisit(e.target.value)}
                disabled={submitting || !customerId}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              >
                <option value="">
                  {!customerId
                    ? 'Select a customer first'
                    : customerVisits.length === 0
                      ? 'No visits found for this customer'
                      : 'None / Standalone Repair'}
                </option>
                {customerVisits.map((v) => {
                  const c = contractMap.get(v.contract_id)
                  return (
                    <option key={v.id} value={v.id}>
                      {c ? `${c.contract_no} · ` : ''}Visit #{v.visit_no} ({v.scheduled_date} ·{' '}
                      {v.effective_status})
                    </option>
                  )
                })}
              </select>
            </div>
          </div>
        </section>

        {/* Repair Details, Charges & GST */}
        <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
          <h3 className="text-base font-semibold text-slate-900">Invoice Details, Charges &amp; GST</h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="invoice_no"
                className="block text-sm font-medium text-slate-700 mb-1"
              >
                Invoice Number <span className="text-red-600">*</span>
              </label>
              <input
                id="invoice_no"
                type="text"
                required
                value={invoiceNo}
                onChange={(e) => setInvoiceNo(e.target.value)}
                disabled={submitting}
                placeholder="e.g. 001/26-27"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              />
              <p className="mt-1 text-xs text-slate-500">
                Auto-populated with the next sequential number. You may edit it manually if needed.
              </p>
            </div>

            <div>
              <label
                htmlFor="additional_charges"
                className="block text-sm font-medium text-slate-700 mb-1"
              >
                Additional Charges (INR) <span className="text-red-600">*</span>
              </label>
              <input
                id="additional_charges"
                type="number"
                step="any"
                min="0"
                required
                value={additionalCharges}
                onChange={(e) => setAdditionalCharges(e.target.value)}
                disabled={submitting}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="repair_description"
                className="block text-sm font-medium text-slate-700 mb-1"
              >
                Repair Description
              </label>
              <textarea
                id="repair_description"
                rows={3}
                value={repairDescription}
                onChange={(e) => setRepairDescription(e.target.value)}
                disabled={submitting}
                placeholder="Summary of repair / breakdown issue and work carried out..."
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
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
              <label htmlFor="status" className="block text-sm font-medium text-slate-700 mb-1">
                Workflow Status
              </label>
              <select
                id="status"
                value={status}
                onChange={(e) => setStatus(e.target.value as InvoiceStatus)}
                disabled={submitting}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              >
                {FORM_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s.charAt(0).toUpperCase() + s.slice(1)}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="technician_remarks"
                className="block text-sm font-medium text-slate-700 mb-1"
              >
                Notes / Technician Remarks
              </label>
              <textarea
                id="technician_remarks"
                rows={2}
                value={technicianRemarks}
                onChange={(e) => setTechnicianRemarks(e.target.value)}
                disabled={submitting}
                placeholder="Additional notes, observations, or warranty remarks..."
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              />
            </div>
          </div>
        </section>

        {/* Spare Parts / Materials Line Items */}
        <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Spare Parts & Material Items
              </h3>
              <p className="text-xs text-slate-500">
                Select from the materials catalog or enter custom repair items (
                <Link to="/admin/materials" className="underline hover:text-slate-800">
                  Manage Catalog
                </Link>
                )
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

          {items.length === 0 ? (
            <p className="text-sm text-slate-500">
              No spare parts added. Click &ldquo;+ Add Item&rdquo; to include materials, or save with
              labour / additional charges only.
            </p>
          ) : (
            <div className="space-y-3">
              {items.map((item, idx) => (
                <div
                  key={item.key}
                  className="rounded-md border border-slate-200 bg-slate-50 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-600">Item #{idx + 1}</span>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleRemoveItem(item.key)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:text-red-800 cursor-pointer"
                    >
                      <TrashIcon className="h-3.5 w-3.5" />
                      <span>Delete Item</span>
                    </button>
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
                        Item Name <span className="text-red-600">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        aria-label={`Item ${idx + 1} Name`}
                        value={item.name}
                        onChange={(e) => handleUpdateItem(item.key, 'name', e.target.value)}
                        disabled={submitting}
                        placeholder="e.g. Air Filter / AVR Module"
                        className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                      />
                    </div>

                    <div className="sm:col-span-4">
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Part No.
                      </label>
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
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        HSN
                      </label>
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
                        value={item.quantity}
                        onChange={(e) => handleUpdateItem(item.key, 'quantity', e.target.value)}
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
                      {item.unit_price.trim() !== '' &&
                        !Number.isNaN(Number(item.unit_price)) &&
                        Number(item.unit_price) >= 0 &&
                        (() => {
                          const preGst = toPreGstUnitPrice(
                            Number(item.unit_price),
                            Number(taxRate) || 0
                          )
                          const qtyVal = Number(item.quantity)
                          const unitPriceVal = Number(item.unit_price)
                          const totalAmountVal =
                            !Number.isNaN(qtyVal) && qtyVal > 0
                              ? Math.round(qtyVal * unitPriceVal * 100) / 100
                              : 0
                          const lineTotalVal =
                            !Number.isNaN(qtyVal) && qtyVal > 0
                              ? Math.round(qtyVal * preGst * 100) / 100
                              : 0
                          return (
                            <p className="mt-1 text-[11px] text-slate-500">
                              Total Amount: ₹{formatINR(totalAmountVal)} · Amount (Before GST): ₹
                              {formatINR(preGst)} · Total Value: ₹{formatINR(lineTotalVal)}
                            </p>
                          )
                        })()}
                    </div>

                    <div className="sm:col-span-5">
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Item Description (Optional)
                      </label>
                      <input
                        type="text"
                        aria-label={`Item ${idx + 1} Description`}
                        value={item.description}
                        onChange={(e) => handleUpdateItem(item.key, 'description', e.target.value)}
                        disabled={submitting}
                        placeholder="Additional specification or notes..."
                        className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Dynamic Bottom Add Item Button (always positioned after the last item) */}
          <div className="flex justify-start pt-1">
            <button
              type="button"
              data-testid="add-item-bottom-btn"
              onClick={handleAddItem}
              disabled={submitting}
              className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              + Add Item
            </button>
          </div>

          <div className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
            Line totals, Materials Total, Subtotal, CGST / SGST or IGST, and Grand Total are
            calculated automatically by Supabase database triggers on save.
          </div>

          {isEditing && existingInvoice && (
            <div className="rounded-md border border-slate-200 bg-white p-4 text-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">
                Current Saved Totals (Database-Calculated)
              </p>
              <dl className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div>
                  <dt className="text-xs text-slate-500">Materials</dt>
                  <dd className="text-slate-800">{formatINR(existingInvoice.materials_total)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Subtotal</dt>
                  <dd className="font-medium text-slate-900">{formatINR(existingInvoice.subtotal)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">CGST / SGST</dt>
                  <dd className="text-slate-800">
                    {formatINR(existingInvoice.cgst)} / {formatINR(existingInvoice.sgst)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">IGST</dt>
                  <dd className="text-slate-800">{formatINR(existingInvoice.igst)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Grand Total</dt>
                  <dd className="font-semibold text-slate-900">₹ {formatINR(existingInvoice.total)}</dd>
                </div>
              </dl>
            </div>
          )}
        </section>

        {/* Editable Terms & Conditions (per-invoice) */}
        <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Terms &amp; Conditions</h3>
              <p className="text-xs text-slate-500">
                Customize terms for this specific invoice. Changes here only affect this invoice and
                will not modify other invoices.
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

          {terms.length === 0 ? (
            <p className="text-sm text-slate-500">
              No terms configured for this invoice. Click &ldquo;+ Add Condition&rdquo; to add one.
            </p>
          ) : (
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
                    className="flex-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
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
          )}

          <div className="flex justify-start pt-1">
            <button
              type="button"
              data-testid="add-condition-bottom-btn"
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
            to={isEditing && id ? `/admin/repair-invoices/${id}` : '/admin/repair-invoices'}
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
                ? 'Save Invoice Changes'
                : 'Create Repair Invoice'}
          </button>
        </div>
      </form>
    </div>
  )
}
