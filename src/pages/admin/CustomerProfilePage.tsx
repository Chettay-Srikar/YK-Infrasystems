import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import type {
  AmcContractView,
  Customer,
  Generator,
  GeneratorFormInput,
  Payment,
  Quotation,
  RepairInvoice,
} from '../../types/database'
import { formatINR } from '../../lib/currency'
import { CustomerFormModal } from '../../components/CustomerFormModal'
import { ContractFormModal } from '../../components/ContractFormModal'
import { StatusBadge } from '../../components/StatusBadge'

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

  const [customer, setCustomer] = useState<Customer | null>(null)
  const [generators, setGenerators] = useState<Generator[]>([])
  const [contracts, setContracts] = useState<AmcContractView[]>([])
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

    setCustomer(customerRes.data as Customer)
    setGenerators((generatorsRes.data ?? []) as Generator[])
    setContracts((contractsRes.data ?? []) as AmcContractView[])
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
          <button
            type="button"
            onClick={() => setEditOpen(true)}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer self-start sm:self-auto"
          >
            Edit Customer
          </button>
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
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {generators.map((gen) => (
                  <tr key={gen.id}>
                    <td className="px-4 py-3 text-slate-900 font-medium">
                      {gen.manufacturer || '—'}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{gen.model || '—'}</td>
                    <td className="px-4 py-3 text-slate-700">
                      {gen.kva !== null && gen.kva !== undefined ? gen.kva : '—'}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{gen.serial_number || '—'}</td>
                    <td className="px-4 py-3 text-slate-700">{gen.installation_date || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* AMC Contracts */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h3 className="text-base font-semibold text-slate-900">AMC Contracts</h3>
          <button
            type="button"
            onClick={() => setContractModalOpen(true)}
            className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 cursor-pointer"
          >
            Create Contract
          </button>
        </div>
        {contracts.length === 0 ? (
          <div className="p-6 text-center">
            <p className="text-sm text-slate-600">No AMC contracts for this customer yet.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Contract No</th>
                  <th className="px-4 py-3">Start Date</th>
                  <th className="px-4 py-3">End Date</th>
                  <th className="px-4 py-3">Visits</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {contracts.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-900">
                      <Link
                        to={`/admin/contracts/${c.id}`}
                        className="underline decoration-slate-300 hover:decoration-slate-900"
                      >
                        {c.contract_no}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">{c.start_date}</td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">{c.end_date}</td>
                    <td className="px-4 py-3 text-slate-700">{c.visits_count}</td>
                    <td className="px-4 py-3 text-slate-900 whitespace-nowrap">
                      {Number(c.amount).toLocaleString('en-IN', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <StatusBadge status={c.effective_status} />
                    </td>
                  </tr>
                ))}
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
                      <Link
                        to={`/admin/quotations/${q.id}/pdf`}
                        className="text-slate-700 hover:text-slate-900 font-medium"
                      >
                        PDF
                      </Link>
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
                      <Link
                        to={`/admin/repair-invoices/${inv.id}/pdf`}
                        className="text-slate-700 hover:text-slate-900 font-medium"
                      >
                        PDF
                      </Link>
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
    </div>
  )
}
