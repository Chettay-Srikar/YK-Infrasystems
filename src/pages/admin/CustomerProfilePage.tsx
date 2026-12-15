import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import type {
  AmcContractView,
  Customer,
  Generator,
  GeneratorFormInput,
  Payment,
  Quotation,
  RepairInvoice,
  VisitView,
} from '../../types/database'
import { formatINR } from '../../lib/currency'
import { formatIndianDate } from '../../lib/date'
import { CustomerFormModal } from '../../components/CustomerFormModal'
import { ContractFormModal } from '../../components/ContractFormModal'
import { StatusBadge } from '../../components/StatusBadge'
import { ConfirmDeleteModal } from '../../components/ConfirmDeleteModal'
import { DeleteActionButton } from '../../components/DeleteActionButton'
import {
  deleteContractSafely,
  deleteCustomerSafely,
  deleteGeneratorSafely,
  deleteQuotationSafely,
  deleteRepairInvoiceSafely,
  getContractDeleteRestriction,
  getQuotationDeleteRestriction,
  getRepairInvoiceDeleteRestriction,
} from '../../lib/safeDelete'
import { useToast } from '../../context/ToastContext'

type ContractHistoryCategory =
  | 'all'
  | 'current'
  | 'expiring_soon'
  | 'expired'
  | 'renewed'
  | 'cancelled'

const emptyGeneratorForm: GeneratorFormInput = {
  manufacturer: '',
  model: '',
  kva: '',
  serial_number: '',
  installation_date: '',
}

function toNull(value: string): string | null {
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

export function CustomerProfilePage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { showToast } = useToast()

  const [customer, setCustomer] = useState<Customer | null>(null)
  const [generators, setGenerators] = useState<Generator[]>([])
  const [contracts, setContracts] = useState<AmcContractView[]>([])
  const [contractVisits, setContractVisits] = useState<Pick<VisitView, 'id' | 'contract_id' | 'effective_status'>[]>([])
  const [contractCategory, setContractCategory] = useState<ContractHistoryCategory>('all')
  const [quotations, setQuotations] = useState<Quotation[]>([])
  const [repairInvoices, setRepairInvoices] = useState<RepairInvoice[]>([])
  const [payments, setPayments] = useState<Payment[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [editOpen, setEditOpen] = useState(false)
  const [contractModalOpen, setContractModalOpen] = useState(false)
  const [showAddGenerator, setShowAddGenerator] = useState(false)
  const [genForm, setGenForm] = useState<GeneratorFormInput>(emptyGeneratorForm)
  const [genSubmitting, setGenSubmitting] = useState(false)
  const [genError, setGenError] = useState<string | null>(null)

  const [pendingDelete, setPendingDelete] = useState<
    | { kind: 'customer'; recordName: string; restrictedReason: string | null }
    | { kind: 'generator'; gen: Generator; recordName: string; restrictedReason: string | null }
    | { kind: 'contract'; contract: AmcContractView; recordName: string; restrictedReason: string | null }
    | { kind: 'quotation'; quotation: Quotation; recordName: string; restrictedReason: string | null }
    | { kind: 'invoice'; invoice: RepairInvoice; recordName: string; restrictedReason: string | null }
    | null
  >(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)

  const fetchProfileData = useCallback(async () => {
    if (!id) {
      setError('Invalid customer ID.')
      setLoading(false)
      return
    }

    setLoading(true)
    setError(null)

    const [customerRes, generatorsRes, contractsRes, quotationsRes, invoicesRes, paymentsRes] =
      await Promise.all([
        supabase
          .from('customers')
          .select(
            'id, customer_code, name, contact_person, phone, email, address, state, pincode, gst_no, site_location'
          )
          .eq('id', id)
          .maybeSingle(),
        supabase
          .from('generators')
          .select('id, customer_id, manufacturer, model, kva, serial_number, installation_date')
          .eq('customer_id', id)
          .order('installation_date', { ascending: false }),
        supabase
          .from('v_contracts')
          .select('*')
          .eq('customer_id', id)
          .order('start_date', { ascending: false }),
        supabase
          .from('quotations')
          .select('*')
          .eq('customer_id', id)
          .order('quote_date', { ascending: false })
          .order('created_at', { ascending: false }),
        supabase
          .from('repair_invoices')
          .select('*')
          .eq('customer_id', id)
          .order('created_at', { ascending: false }),
        supabase
          .from('payments')
          .select('*')
          .eq('customer_id', id)
          .order('paid_on', { ascending: false }),
      ])

    if (customerRes.error) {
      setError(customerRes.error.message)
      setCustomer(null)
      setGenerators([])
      setContracts([])
      setQuotations([])
      setRepairInvoices([])
      setPayments([])
      setLoading(false)
      return
    }

    if (!customerRes.data) {
      setError('Customer not found.')
      setCustomer(null)
      setGenerators([])
      setContracts([])
      setQuotations([])
      setRepairInvoices([])
      setPayments([])
      setLoading(false)
      return
    }

    if (
      generatorsRes.error ||
      contractsRes.error ||
      quotationsRes.error ||
      invoicesRes.error ||
      paymentsRes.error
    ) {
      setError(
        generatorsRes.error?.message ||
        contractsRes.error?.message ||
        quotationsRes.error?.message ||
        invoicesRes.error?.message ||
        paymentsRes.error?.message ||
        'Failed to load data.'
      )
      setCustomer(customerRes.data as Customer)
      setGenerators([])
      setContracts([])
      setQuotations([])
      setRepairInvoices([])
      setPayments([])
      setLoading(false)
      return
    }

    const loadedContracts = (contractsRes.data ?? []) as AmcContractView[]

    let loadedVisits: Pick<VisitView, 'id' | 'contract_id' | 'effective_status'>[] = []
    if (loadedContracts.length > 0) {
      const contractIds = loadedContracts.map((c) => c.id)
      const { data: visitsData } = await supabase
        .from('v_visits')
        .select('id, contract_id, effective_status')
        .in('contract_id', contractIds)
      loadedVisits = (visitsData ?? []) as Pick<VisitView, 'id' | 'contract_id' | 'effective_status'>[]
    }

    setCustomer(customerRes.data as Customer)
    setGenerators((generatorsRes.data ?? []) as Generator[])
    setContracts(loadedContracts)
    setContractVisits(loadedVisits)
    setQuotations((quotationsRes.data ?? []) as Quotation[])
    setRepairInvoices((invoicesRes.data ?? []) as RepairInvoice[])
    setPayments((paymentsRes.data ?? []) as Payment[])
    setLoading(false)
  }, [id])

  useEffect(() => {
    void fetchProfileData()
  }, [fetchProfileData])

  function updateGenField(field: keyof GeneratorFormInput, value: string) {
    setGenForm((prev) => ({ ...prev, [field]: value }))
  }

  async function handleAddGenerator(e: FormEvent) {
    e.preventDefault()
    if (!id) return
    setGenError(null)

    let parsedKva: number | null = null
    if (genForm.kva.trim() !== '') {
      const n = Number(genForm.kva)
      if (Number.isNaN(n) || n <= 0) {
        setGenError('kVA must be a positive number.')
        return
      }
      parsedKva = n
    }

    setGenSubmitting(true)

    const { error: insertError } = await supabase.from('generators').insert({
      customer_id: id,
      manufacturer: toNull(genForm.manufacturer),
      model: toNull(genForm.model),
      kva: parsedKva,
      serial_number: toNull(genForm.serial_number),
      installation_date: toNull(genForm.installation_date),
    })

    setGenSubmitting(false)

    if (insertError) {
      if (insertError.code === '23505') {
        setGenError('A generator with this serial number already exists.')
      } else {
        setGenError(insertError.message)
      }
      return
    }

    setGenForm(emptyGeneratorForm)
    setShowAddGenerator(false)
    void fetchProfileData()
  }

  const generatorById = useMemo(() => {
    const map = new Map<string, Generator>()
    for (const g of generators) map.set(g.id, g)
    return map
  }, [generators])

  const contractById = useMemo(() => {
    const map = new Map<string, AmcContractView>()
    for (const c of contracts) map.set(c.id, c)
    return map
  }, [contracts])

  const renewedSourceIds = useMemo(() => {
    const set = new Set<string>()
    for (const c of contracts) {
      if (c.renewed_from) set.add(c.renewed_from)
    }
    return set
  }, [contracts])

  const visitStatsByContract = useMemo(() => {
    const map = new Map<string, { total: number; completed: number }>()
    for (const v of contractVisits) {
      const cur = map.get(v.contract_id) ?? { total: 0, completed: 0 }
      cur.total += 1
      if (v.effective_status === 'completed') cur.completed += 1
      map.set(v.contract_id, cur)
    }
    return map
  }, [contractVisits])

  const contractCategoryCounts = useMemo(() => {
    const counts: Record<ContractHistoryCategory, number> = {
      all: contracts.length,
      current: 0,
      expiring_soon: 0,
      expired: 0,
      renewed: 0,
      cancelled: 0,
    }
    for (const c of contracts) {
      const isRenewed = c.status === 'renewed' || renewedSourceIds.has(c.id)
      if (c.effective_status === 'cancelled') {
        counts.cancelled += 1
      } else if (isRenewed) {
        counts.renewed += 1
      } else if (c.effective_status === 'active') {
        counts.current += 1
      } else if (c.effective_status === 'expiring_soon') {
        counts.expiring_soon += 1
      } else if (c.effective_status === 'expired') {
        counts.expired += 1
      }
    }
    return counts
  }, [contracts, renewedSourceIds])

  const filteredContracts = useMemo(() => {
    if (contractCategory === 'all') return contracts
    return contracts.filter((c) => {
      const isRenewed = c.status === 'renewed' || renewedSourceIds.has(c.id)
      if (contractCategory === 'cancelled') return c.effective_status === 'cancelled'
      if (contractCategory === 'renewed') return isRenewed && c.effective_status !== 'cancelled'
      if (isRenewed) return false
      if (contractCategory === 'current') return c.effective_status === 'active'
      if (contractCategory === 'expiring_soon') return c.effective_status === 'expiring_soon'
      if (contractCategory === 'expired') return c.effective_status === 'expired'
      return true
    })
  }, [contracts, contractCategory, renewedSourceIds])

  const customerDeleteRestriction = useMemo(() => {
    if (!customer) return null
    const parts: string[] = []
    if (generators.length > 0) parts.push(`${generators.length} ${generators.length === 1 ? 'generator' : 'generators'}`)
    if (contracts.length > 0) parts.push(`${contracts.length} AMC ${contracts.length === 1 ? 'contract' : 'contracts'}`)
    if (quotations.length > 0) parts.push(`${quotations.length} ${quotations.length === 1 ? 'quotation' : 'quotations'}`)
    if (repairInvoices.length > 0) parts.push(`${repairInvoices.length} repair ${repairInvoices.length === 1 ? 'invoice' : 'invoices'}`)
    if (payments.length > 0) parts.push(`${payments.length} ${payments.length === 1 ? 'payment' : 'payments'}`)
    if (parts.length === 0) return null
    return `Cannot delete customer "${customer.name}" because dependent records exist (${parts.join(', ')}). Remove dependent records first to preserve historical and financial data.`
  }, [customer, generators.length, contracts.length, quotations.length, repairInvoices.length, payments.length])

  function getGenRestriction(gen: Generator): string | null {
    const cCount = contracts.filter((c) => c.generator_id === gen.id).length
    const qCount = quotations.filter((q) => q.generator_id === gen.id).length
    const iCount = repairInvoices.filter((i) => i.generator_id === gen.id).length
    const parts: string[] = []
    if (cCount > 0) parts.push(`${cCount} AMC ${cCount === 1 ? 'contract' : 'contracts'}`)
    if (qCount > 0) parts.push(`${qCount} ${qCount === 1 ? 'quotation' : 'quotations'}`)
    if (iCount > 0) parts.push(`${iCount} repair ${iCount === 1 ? 'invoice' : 'invoices'}`)
    if (parts.length === 0) return null
    return `Cannot delete this generator because it is linked to ${parts.join(', ')}.`
  }

  async function handleConfirmProfileDelete() {
    if (!pendingDelete || deleting || !customer) return
    setDeleting(true)
    setDeleteError(null)

    let result
    if (pendingDelete.kind === 'customer') {
      result = await deleteCustomerSafely(customer.id, customer.name)
    } else if (pendingDelete.kind === 'generator') {
      result = await deleteGeneratorSafely(pendingDelete.gen.id, pendingDelete.recordName)
    } else if (pendingDelete.kind === 'contract') {
      result = await deleteContractSafely(pendingDelete.contract)
    } else if (pendingDelete.kind === 'quotation') {
      result = await deleteQuotationSafely(pendingDelete.quotation)
    } else {
      result = await deleteRepairInvoiceSafely(pendingDelete.invoice)
    }

    setDeleting(false)

    if (!result.ok) {
      setDeleteError(result.message)
      if (!result.restricted) {
        showToast(result.message, 'error')
      }
      return
    }

    const wasCustomer = pendingDelete.kind === 'customer'
    setPendingDelete(null)
    showToast(result.message, 'success')

    if (wasCustomer) {
      navigate('/admin/customers')
    } else {
      void fetchProfileData()
    }
  }

  if (loading) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
        <p className="text-sm text-slate-600">Loading customer profile...</p>
      </div>
    )
  }

  if (error || !customer) {
    return (
      <div className="space-y-4">
        <Link to="/admin/customers" className="text-sm text-slate-600 hover:text-slate-900">
          ← Back to Customers
        </Link>
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 flex items-center justify-between gap-4">
          <p className="text-sm text-red-700">{error || 'Customer not found.'}</p>
          <button
            type="button"
            onClick={() => void fetchProfileData()}
            className="rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <Link to="/admin/customers" className="text-sm text-slate-600 hover:text-slate-900">
          ← Back to Customers
        </Link>
        <div className="mt-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold text-slate-900">{customer.name}</h2>
            {customer.customer_code && (
              <p className="text-sm text-slate-500">Code: {customer.customer_code}</p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setEditOpen(true)}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Edit Customer
            </button>
            <DeleteActionButton
              variant="button"
              label="Delete Customer"
              recordLabel={customer.name}
              restrictedReason={customerDeleteRestriction}
              onClick={() => {
                setDeleteError(null)
                setPendingDelete({
                  kind: 'customer',
                  recordName: customer.name,
                  restrictedReason: customerDeleteRestriction,
                })
              }}
            />
          </div>
        </div>
      </div>

      {/* Customer Details */}
      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <h3 className="text-base font-semibold text-slate-900 mb-4">Customer Details</h3>
        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-sm">
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Customer Code
            </dt>
            <dd className="mt-1 text-slate-900">{customer.customer_code || '—'}</dd>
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
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Email</dt>
            <dd className="mt-1 text-slate-900">{customer.email || '—'}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">GST No</dt>
            <dd className="mt-1 text-slate-900">{customer.gst_no || '—'}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Site Location
            </dt>
            <dd className="mt-1 text-slate-900">{customer.site_location || '—'}</dd>
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Address</dt>
            <dd className="mt-1 text-slate-900">
              {[customer.address, customer.state, customer.pincode].filter(Boolean).join(', ') ||
                '—'}
            </dd>
          </div>
        </dl>
      </section>

      {/* Generators Section */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h3 className="text-base font-semibold text-slate-900">Generators</h3>
          <button
            type="button"
            onClick={() => {
              setGenError(null)
              setShowAddGenerator((prev) => !prev)
            }}
            className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 cursor-pointer"
          >
            {showAddGenerator ? 'Cancel' : 'Add Generator'}
          </button>
        </div>

        {showAddGenerator && (
          <form
            onSubmit={handleAddGenerator}
            className="border-b border-slate-200 bg-slate-50 px-6 py-4 space-y-4"
          >
            {genError && (
              <div
                role="alert"
                className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
              >
                {genError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              <div>
                <label htmlFor="manufacturer" className="block text-xs font-medium text-slate-700 mb-1">
                  Manufacturer
                </label>
                <input
                  id="manufacturer"
                  type="text"
                  value={genForm.manufacturer}
                  onChange={(e) => updateGenField('manufacturer', e.target.value)}
                  disabled={genSubmitting}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="model" className="block text-xs font-medium text-slate-700 mb-1">
                  Model
                </label>
                <input
                  id="model"
                  type="text"
                  value={genForm.model}
                  onChange={(e) => updateGenField('model', e.target.value)}
                  disabled={genSubmitting}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="kva" className="block text-xs font-medium text-slate-700 mb-1">
                  kVA
                </label>
                <input
                  id="kva"
                  type="number"
                  step="any"
                  min="0"
                  value={genForm.kva}
                  onChange={(e) => updateGenField('kva', e.target.value)}
                  disabled={genSubmitting}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="serial_number" className="block text-xs font-medium text-slate-700 mb-1">
                  Serial Number
                </label>
                <input
                  id="serial_number"
                  type="text"
                  value={genForm.serial_number}
                  onChange={(e) => updateGenField('serial_number', e.target.value)}
                  disabled={genSubmitting}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="installation_date" className="block text-xs font-medium text-slate-700 mb-1">
                  Installation Date
                </label>
                <input
                  id="installation_date"
                  type="date"
                  value={genForm.installation_date}
                  onChange={(e) => updateGenField('installation_date', e.target.value)}
                  disabled={genSubmitting}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={genSubmitting}
                className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                {genSubmitting ? 'Saving...' : 'Save Generator'}
              </button>
            </div>
          </form>
        )}

        {generators.length === 0 ? (
          <div className="p-6 text-center">
            <p className="text-sm text-slate-600">No generators added for this customer yet.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Manufacturer</th>
                  <th className="px-4 py-3">Model</th>
                  <th className="px-4 py-3">kVA</th>
                  <th className="px-4 py-3">Serial Number</th>
                  <th className="px-4 py-3">Installation Date</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {generators.map((gen) => {
                  const genName =
                    [
                      gen.manufacturer,
                      gen.model,
                      gen.kva !== null && gen.kva !== undefined ? `${gen.kva} kVA` : null,
                      gen.serial_number ? `(${gen.serial_number})` : null,
                    ]
                      .filter(Boolean)
                      .join(' ') || 'Generator'
                  const restriction = getGenRestriction(gen)
                  return (
                    <tr key={gen.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 text-slate-900 font-medium">
                        {gen.manufacturer || '—'}
                      </td>
                      <td className="px-4 py-3 text-slate-700">{gen.model || '—'}</td>
                      <td className="px-4 py-3 text-slate-700">
                        {gen.kva !== null && gen.kva !== undefined ? gen.kva : '—'}
                      </td>
                      <td className="px-4 py-3 text-slate-700">{gen.serial_number || '—'}</td>
                      <td className="px-4 py-3 text-slate-700">{gen.installation_date || '—'}</td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <DeleteActionButton
                          recordLabel={genName}
                          restrictedReason={restriction}
                          onClick={() => {
                            setDeleteError(null)
                            setPendingDelete({
                              kind: 'generator',
                              gen,
                              recordName: genName,
                              restrictedReason: restriction,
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

      {/* AMC Contracts */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 px-6 py-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">AMC Contract History</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Categorized AMC lifecycle including current, expiring, expired, and renewed contracts.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setContractModalOpen(true)}
            className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 cursor-pointer self-start sm:self-auto"
          >
            Create Contract
          </button>
        </div>

        {contracts.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-slate-50/70 px-6 py-3">
            {(
              [
                { key: 'all', label: 'All' },
                { key: 'current', label: 'Current' },
                { key: 'expiring_soon', label: 'Expiring Soon' },
                { key: 'expired', label: 'Expired' },
                { key: 'renewed', label: 'Renewed' },
                { key: 'cancelled', label: 'Cancelled' },
              ] as const
            ).map((tab) => {
              const active = contractCategory === tab.key
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setContractCategory(tab.key)}
                  className={`rounded-full px-3 py-1 text-xs font-medium cursor-pointer border ${active
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                >
                  {tab.label} ({contractCategoryCounts[tab.key]})
                </button>
              )
            })}
          </div>
        )}

        {contracts.length === 0 ? (
          <div className="p-6 text-center">
            <p className="text-sm text-slate-600">No AMC contracts for this customer yet.</p>
          </div>
        ) : filteredContracts.length === 0 ? (
          <div className="p-6 text-center">
            <p className="text-sm text-slate-600">No contracts in this category.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Contract No</th>
                  <th className="px-4 py-3">Generator</th>
                  <th className="px-4 py-3">Duration</th>
                  <th className="px-4 py-3">Visit Completion</th>
                  <th className="px-4 py-3">AMC Amount</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredContracts.map((c) => {
                  const gen = generatorById.get(c.generator_id)
                  const genLabel = gen
                    ? [
                      gen.manufacturer,
                      gen.model,
                      gen.kva !== null && gen.kva !== undefined ? `${gen.kva} kVA` : null,
                    ]
                      .filter(Boolean)
                      .join(' ') || 'Generator'
                    : '—'
                  const stats = visitStatsByContract.get(c.id) ?? { total: 0, completed: 0 }
                  const isRenewed =
                    c.effective_status !== 'cancelled' &&
                    (c.status === 'renewed' || renewedSourceIds.has(c.id))
                  const parentContract = c.renewed_from ? contractById.get(c.renewed_from) : null
                  const completionPct =
                    stats.total > 0 ? Math.round((stats.completed / stats.total) * 100) : 0

                  return (
                    <tr key={c.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-medium text-slate-900">
                        <Link
                          to={`/admin/contracts/${c.id}`}
                          className="underline decoration-slate-300 hover:decoration-slate-900"
                        >
                          {c.contract_no}
                        </Link>
                        {parentContract && (
                          <div className="text-xs font-normal text-indigo-700 mt-0.5">
                            Renewal of {parentContract.contract_no}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        <div>{genLabel}</div>
                        {gen?.serial_number && (
                          <div className="text-xs text-slate-500">S/N: {gen.serial_number}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-700 whitespace-nowrap text-xs">
                        {formatIndianDate(c.start_date)} – {formatIndianDate(c.end_date)}
                      </td>
                      <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                        {stats.total > 0 ? (
                          <div>
                            <span className="font-medium text-slate-900">
                              {stats.completed} / {stats.total}
                            </span>{' '}
                            <span className="text-xs text-slate-500">({completionPct}%)</span>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-500">
                            0 / {c.visits_count} planned
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-900 whitespace-nowrap font-medium">
                        ₹ {formatINR(c.amount)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <StatusBadge status={isRenewed ? 'renewed' : c.effective_status} />
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap space-x-3">
                        <Link
                          to={`/admin/contracts/${c.id}`}
                          className="text-slate-700 hover:text-slate-900 font-medium"
                        >
                          View
                        </Link>
                        {(() => {
                          const cRestriction = getContractDeleteRestriction(c, {
                            visitCount: stats.total,
                            hasChildRenewal: renewedSourceIds.has(c.id),
                          })
                          return (
                            <DeleteActionButton
                              recordLabel={c.contract_no}
                              restrictedReason={cRestriction}
                              onClick={() => {
                                setDeleteError(null)
                                setPendingDelete({
                                  kind: 'contract',
                                  contract: c,
                                  recordName: c.contract_no,
                                  restrictedReason: cRestriction,
                                })
                              }}
                            />
                          )
                        })()}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Quotations */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h3 className="text-base font-semibold text-slate-900">Quotations</h3>
          <Link
            to={`/admin/quotations/new?customerId=${customer.id}`}
            className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
          >
            Create Quotation
          </Link>
        </div>
        {quotations.length === 0 ? (
          <div className="p-6 text-center">
            <p className="text-sm text-slate-600">No quotations for this customer yet.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Quotation No</th>
                  <th className="px-4 py-3">Quote Date</th>
                  <th className="px-4 py-3">Service Period</th>
                  <th className="px-4 py-3">Total (INR)</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {quotations.map((q) => (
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
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap text-xs">
                      {q.start_date} to {q.end_date}
                    </td>
                    <td className="px-4 py-3 text-slate-900 whitespace-nowrap">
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
                      {q.status !== 'approved' && (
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
                      {(() => {
                        const qRestriction = getQuotationDeleteRestriction(q)
                        const qLabel = `${q.quotation_no} (v${q.version})`
                        return (
                          <DeleteActionButton
                            recordLabel={qLabel}
                            restrictedReason={qRestriction}
                            onClick={() => {
                              setDeleteError(null)
                              setPendingDelete({
                                kind: 'quotation',
                                quotation: q,
                                recordName: qLabel,
                                restrictedReason: qRestriction,
                              })
                            }}
                          />
                        )
                      })()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Repair Invoices */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h3 className="text-base font-semibold text-slate-900">Repair Invoices</h3>
          <Link
            to={`/admin/repair-invoices/new?customerId=${customer.id}`}
            className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
          >
            Create Repair Invoice
          </Link>
        </div>
        {repairInvoices.length === 0 ? (
          <div className="p-6 text-center">
            <p className="text-sm text-slate-600">No repair invoices for this customer yet.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Invoice No</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Total (INR)</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {repairInvoices.map((inv) => (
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
                      {(inv.approved_at || inv.created_at).slice(0, 10)}
                    </td>
                    <td className="px-4 py-3 text-slate-900 whitespace-nowrap">
                      ₹ {formatINR(inv.total)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <StatusBadge status={inv.status} />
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
                      {(() => {
                        const invPayCount = payments.filter((p) => p.invoice_id === inv.id).length
                        const invRestriction = getRepairInvoiceDeleteRestriction(inv, invPayCount)
                        const invLabel = inv.invoice_no || 'Draft Repair Invoice'
                        return (
                          <DeleteActionButton
                            recordLabel={invLabel}
                            restrictedReason={invRestriction}
                            onClick={() => {
                              setDeleteError(null)
                              setPendingDelete({
                                kind: 'invoice',
                                invoice: inv,
                                recordName: invLabel,
                                restrictedReason: invRestriction,
                              })
                            }}
                          />
                        )
                      })()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Payments History */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h3 className="text-base font-semibold text-slate-900">Payments History</h3>
          <Link
            to="/admin/payments?tab=ledger"
            className="text-sm font-medium text-slate-700 hover:text-slate-900 underline"
          >
            View Global Ledger
          </Link>
        </div>
        {payments.length === 0 ? (
          <div className="p-6 text-center">
            <p className="text-sm text-slate-600">No payments recorded for this customer yet.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Payment Date</th>
                  <th className="px-4 py-3">Linked Record</th>
                  <th className="px-4 py-3">Mode</th>
                  <th className="px-4 py-3">Reference</th>
                  <th className="px-4 py-3 text-right">Amount (INR)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {payments.map((p) => {
                  const inv = p.invoice_id
                    ? repairInvoices.find((r) => r.id === p.invoice_id)
                    : undefined
                  const contract = p.contract_id
                    ? contracts.find((c) => c.id === p.contract_id)
                    : undefined
                  return (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 text-slate-900 whitespace-nowrap">{p.paid_on}</td>
                      <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                        {p.invoice_id ? (
                          <Link
                            to={`/admin/repair-invoices/${p.invoice_id}`}
                            className="underline decoration-slate-300 hover:decoration-slate-900"
                          >
                            {inv?.invoice_no || 'Repair Invoice'}
                          </Link>
                        ) : p.contract_id ? (
                          <Link
                            to={`/admin/contracts/${p.contract_id}`}
                            className="underline decoration-slate-300 hover:decoration-slate-900"
                          >
                            {contract?.contract_no || 'AMC Contract'}
                          </Link>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-700">{p.method || '—'}</td>
                      <td className="px-4 py-3 text-slate-700">{p.reference || '—'}</td>
                      <td className="px-4 py-3 text-right font-medium text-emerald-700 whitespace-nowrap">
                        ₹ {formatINR(p.amount)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {editOpen && (
        <CustomerFormModal
          customer={customer}
          onClose={() => setEditOpen(false)}
          onSaved={(updated) => {
            setCustomer(updated)
            setEditOpen(false)
          }}
        />
      )}

      {contractModalOpen && (
        <ContractFormModal
          initialCustomerId={customer.id}
          onClose={() => setContractModalOpen(false)}
          onSaved={() => {
            setContractModalOpen(false)
            void fetchProfileData()
          }}
        />
      )}

      <ConfirmDeleteModal
        open={Boolean(pendingDelete)}
        recordName={pendingDelete?.recordName ?? 'Record'}
        restrictedReason={pendingDelete?.restrictedReason ?? null}
        error={deleteError}
        deleting={deleting}
        onCancel={() => {
          setPendingDelete(null)
          setDeleteError(null)
        }}
        onConfirm={() => void handleConfirmProfileDelete()}
      />
    </div>
  )
}
