import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import type {
  AmcContractView,
  ContractStatus,
  Customer,
  Generator,
  Profile,
} from '../types/database'

interface ContractFormModalProps {
  contract?: AmcContractView | null
  initialCustomerId?: string
  onClose: () => void
  onSaved: () => void
}

const CONTRACT_STATUSES: ContractStatus[] = ['active', 'renewed', 'cancelled']

function termsToText(terms: unknown): string {
  if (Array.isArray(terms)) {
    return terms.map((item) => String(item)).join('\n')
  }
  return ''
}

function textToTerms(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
}

function formatContractError(error: { code?: string; message?: string; details?: string }): string {
  if (error.code === '23P01') {
    return 'This generator already has an overlapping non-cancelled AMC contract during the selected date range.'
  }
  if (error.code === '23505') {
    return 'A contract with this contract number already exists.'
  }
  if (error.code === '23514') {
    const msg = `${error.message ?? ''} ${error.details ?? ''}`.toLowerCase()
    if (msg.includes('visits_count')) {
      return 'Visits count must be greater than 0.'
    }
    return 'End date must be after start date.'
  }
  if (error.code === '42501') {
    return 'You do not have permission to save this contract.'
  }
  return error.message || 'Failed to save contract. Please try again.'
}

export function ContractFormModal({
  contract,
  initialCustomerId,
  onClose,
  onSaved,
}: ContractFormModalProps) {
  const isEditing = Boolean(contract)

  const [customers, setCustomers] = useState<Customer[]>([])
  const [generators, setGenerators] = useState<Generator[]>([])
  const [workers, setWorkers] = useState<Profile[]>([])
  const [loadingRefs, setLoadingRefs] = useState(true)
  const [refError, setRefError] = useState<string | null>(null)

  const [contractNo, setContractNo] = useState(contract?.contract_no ?? '')
  const [customerId, setCustomerId] = useState(contract?.customer_id ?? initialCustomerId ?? '')
  const [generatorId, setGeneratorId] = useState(contract?.generator_id ?? '')
  const [startDate, setStartDate] = useState(contract?.start_date ?? '')
  const [endDate, setEndDate] = useState(contract?.end_date ?? '')
  const [amount, setAmount] = useState(
    contract !== undefined && contract !== null ? String(contract.amount) : ''
  )
  const [visitsCount, setVisitsCount] = useState(
    contract !== undefined && contract !== null ? String(contract.visits_count) : ''
  )
  const [defaultWorkerId, setDefaultWorkerId] = useState(contract?.default_worker_id ?? '')
  const [status, setStatus] = useState<ContractStatus>(contract?.status ?? 'active')
  const [termsText, setTermsText] = useState(termsToText(contract?.terms))

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true

    async function loadReferences() {
      setLoadingRefs(true)
      setRefError(null)

      const [custRes, genRes, workerRes] = await Promise.all([
        supabase.from('customers').select('id, name, customer_code').order('name', { ascending: true }),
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
      ])

      if (!active) return

      if (custRes.error || genRes.error || workerRes.error) {
        setRefError(
          custRes.error?.message ||
            genRes.error?.message ||
            workerRes.error?.message ||
            'Failed to load form options.'
        )
      } else {
        setCustomers((custRes.data ?? []) as Customer[])
        setGenerators((genRes.data ?? []) as Generator[])
        setWorkers((workerRes.data ?? []) as Profile[])
      }

      setLoadingRefs(false)
    }

    void loadReferences()
    return () => {
      active = false
    }
  }, [])

  const customerGenerators = generators.filter((g) => g.customer_id === customerId)

  function handleCustomerChange(nextCustomerId: string) {
    setCustomerId(nextCustomerId)
    // Prevent selecting a generator belonging to a different customer
    if (!generators.some((g) => g.id === generatorId && g.customer_id === nextCustomerId)) {
      setGeneratorId('')
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)

    if (!customerId) {
      setError('Please select a customer.')
      return
    }
    if (!generatorId) {
      setError('Please select a generator for this customer.')
      return
    }
    const validGen = generators.some((g) => g.id === generatorId && g.customer_id === customerId)
    if (!validGen) {
      setError('Selected generator does not belong to the selected customer.')
      return
    }
    if (!startDate || !endDate) {
      setError('Start date and end date are required.')
      return
    }
    if (endDate <= startDate) {
      setError('End date must be after start date.')
      return
    }

    const parsedAmount = Number(amount)
    if (amount.trim() === '' || Number.isNaN(parsedAmount) || parsedAmount < 0) {
      setError('Please enter a valid contract amount (0 or greater).')
      return
    }

    const parsedVisits = Number(visitsCount)
    if (!Number.isInteger(parsedVisits) || parsedVisits <= 0) {
      setError('Visits count must be a whole number greater than 0.')
      return
    }

    const basePayload: Record<string, unknown> = {
      customer_id: customerId,
      generator_id: generatorId,
      start_date: startDate,
      end_date: endDate,
      amount: parsedAmount,
      visits_count: parsedVisits,
      default_worker_id: defaultWorkerId || null,
      status,
      terms: textToTerms(termsText),
    }

    const trimmedContractNo = contractNo.trim()
    if (trimmedContractNo) {
      basePayload.contract_no = trimmedContractNo
    }

    setSubmitting(true)

    if (isEditing && contract) {
      const { error: updateError } = await supabase
        .from('amc_contracts')
        .update(basePayload)
        .eq('id', contract.id)

      setSubmitting(false)

      if (updateError) {
        setError(formatContractError(updateError))
        return
      }

      onSaved()
    } else {
      const { error: insertError } = await supabase.from('amc_contracts').insert(basePayload)

      setSubmitting(false)

      if (insertError) {
        setError(formatContractError(insertError))
        return
      }

      onSaved()
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-lg bg-white border border-slate-200 shadow-lg">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h3 className="text-lg font-semibold text-slate-900">
            {isEditing ? `Edit Contract ${contract?.contract_no ?? ''}` : 'Create AMC Contract'}
          </h3>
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
          <div className="p-6 text-center text-sm text-slate-600">Loading form options...</div>
        ) : refError ? (
          <div className="p-6 space-y-4">
            <div className="rounded-md border border-red-200 bg-red-50 p-3.5 text-sm text-red-700">
              {refError}
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            {error && (
              <div
                role="alert"
                className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
              >
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="contract_no" className="block text-sm font-medium text-slate-700 mb-1">
                  Contract No
                </label>
                <input
                  id="contract_no"
                  type="text"
                  value={contractNo}
                  onChange={(e) => setContractNo(e.target.value)}
                  disabled={submitting}
                  placeholder="Auto-generated if left blank (e.g. AMC-0001)"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
                />
              </div>

              <div>
                <label htmlFor="status" className="block text-sm font-medium text-slate-700 mb-1">
                  Status <span className="text-red-600">*</span>
                </label>
                <select
                  id="status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as ContractStatus)}
                  disabled={submitting}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
                >
                  {CONTRACT_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s.charAt(0).toUpperCase() + s.slice(1)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="customer_id" className="block text-sm font-medium text-slate-700 mb-1">
                  Customer <span className="text-red-600">*</span>
                </label>
                <select
                  id="customer_id"
                  required
                  value={customerId}
                  onChange={(e) => handleCustomerChange(e.target.value)}
                  disabled={submitting}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
                >
                  <option value="">Select customer...</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.customer_code ? `${c.customer_code} — ${c.name}` : c.name}
                    </option>
                  ))}
                </select>
              </div>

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
                        ? 'No generators for this customer'
                        : 'Select generator...'}
                  </option>
                  {customerGenerators.map((g) => {
                    const label = [
                      g.manufacturer,
                      g.model,
                      g.kva ? `${g.kva} kVA` : null,
                      g.serial_number ? `S/N: ${g.serial_number}` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')
                    return (
                      <option key={g.id} value={g.id}>
                        {label || g.id}
                      </option>
                    )
                  })}
                </select>
              </div>

              <div>
                <label htmlFor="start_date" className="block text-sm font-medium text-slate-700 mb-1">
                  Start Date <span className="text-red-600">*</span>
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
                  End Date <span className="text-red-600">*</span>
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
                <label htmlFor="amount" className="block text-sm font-medium text-slate-700 mb-1">
                  Contract Amount <span className="text-red-600">*</span>
                </label>
                <input
                  id="amount"
                  type="number"
                  step="any"
                  min="0"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  disabled={submitting}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
                />
              </div>

              <div>
                <label htmlFor="visits_count" className="block text-sm font-medium text-slate-700 mb-1">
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

              <div className="sm:col-span-2">
                <label
                  htmlFor="default_worker_id"
                  className="block text-sm font-medium text-slate-700 mb-1"
                >
                  Default Assigned Worker (Optional)
                </label>
                <select
                  id="default_worker_id"
                  value={defaultWorkerId}
                  onChange={(e) => setDefaultWorkerId(e.target.value)}
                  disabled={submitting}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
                >
                  <option value="">Unassigned</option>
                  {workers.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.full_name || w.phone || w.id}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="terms" className="block text-sm font-medium text-slate-700 mb-1">
                  Terms (one per line)
                </label>
                <textarea
                  id="terms"
                  rows={3}
                  value={termsText}
                  onChange={(e) => setTermsText(e.target.value)}
                  disabled={submitting}
                  placeholder="Enter contract terms, one item per line..."
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'Saving...' : isEditing ? 'Save Changes' : 'Create Contract'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
