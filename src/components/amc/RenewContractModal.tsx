import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { formatWorkerDisplayName } from '../../lib/nonAmcVisits'
import { formatINR } from '../../lib/currency'
import { daysSinceDate, formatIndianDate } from '../../lib/date'
import type { AmcContractView, Customer, Generator, Profile, Quotation } from '../../types/database'
import { RenewalComparisonCard } from './RenewalComparisonCard'

interface RenewContractModalProps {
  oldContract: AmcContractView
  customer: Customer | null
  generator: Generator | null
  preselectedQuotationId?: string
  onClose: () => void
  onRenewed: (newContractId: string) => void
}

function addDays(yyyyMmDd: string, days: number): string {
  const ms = Date.parse(`${yyyyMmDd}T00:00:00Z`) + days * 24 * 60 * 60 * 1000
  const d = new Date(ms)
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(
    d.getUTCDate()
  ).padStart(2, '0')}`
}

function parseTerms(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  return raw.map((t) => String(t).trim()).filter((t) => t.length > 0)
}

function formatRenewError(error: { code?: string; message?: string }): string {
  if (error.code === '23P01') {
    return 'The new contract dates overlap with an existing non-cancelled AMC contract for this generator. Ensure the new start date is after the previous end date.'
  }
  if (error.code === '23514') {
    return 'End date must be after start date and visits count must be greater than 0.'
  }
  if (error.code === '42501') {
    return 'You do not have permission to create renewal contracts.'
  }
  return error.message || 'Failed to create renewal contract.'
}

export function RenewContractModal({
  oldContract,
  customer,
  generator,
  preselectedQuotationId = '',
  onClose,
  onRenewed,
}: RenewContractModalProps) {
  const prevDurationDays = Math.max(1, daysSinceDate(oldContract.start_date, oldContract.end_date))
  const defaultNewStart = addDays(oldContract.end_date, 1)
  const defaultNewEnd = addDays(defaultNewStart, prevDurationDays)

  const [approvedQuotations, setApprovedQuotations] = useState<Quotation[]>([])
  const [workers, setWorkers] = useState<Profile[]>([])
  const [loadingRefs, setLoadingRefs] = useState(true)

  const [selectedQuotationId, setSelectedQuotationId] = useState(preselectedQuotationId)
  const [startDate, setStartDate] = useState(defaultNewStart)
  const [endDate, setEndDate] = useState(defaultNewEnd)
  const [amount, setAmount] = useState(String(oldContract.amount))
  const [visitsCount, setVisitsCount] = useState(String(oldContract.visits_count))
  const [defaultWorkerId, setDefaultWorkerId] = useState(oldContract.default_worker_id ?? '')
  const [termsText, setTermsText] = useState(parseTerms(oldContract.terms).join('\n'))

  const [step, setStep] = useState<'edit' | 'confirm' | 'partial'>('edit')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [partialState, setPartialState] = useState<{
    newContractId: string
    oldUpdateFailed: boolean
    quotationLinkFailed: boolean
    issues: string[]
  } | null>(null)

  useEffect(() => {
    let active = true

    async function loadOptions() {
      setLoadingRefs(true)
      const [qRes, wRes] = await Promise.all([
        supabase
          .from('quotations')
          .select('*')
          .eq('customer_id', oldContract.customer_id)
          .eq('generator_id', oldContract.generator_id)
          .eq('status', 'approved')
          .is('converted_contract_id', null)
          .order('quote_date', { ascending: false }),
        supabase
          .from('profiles')
          .select('id, full_name, phone, role, is_active')
          .eq('role', 'worker')
          .eq('is_active', true)
          .order('full_name', { ascending: true }),
      ])

      if (!active) return

      const loadedQuotes = (qRes.data ?? []) as Quotation[]
      setApprovedQuotations(loadedQuotes)
      setWorkers((wRes.data ?? []) as Profile[])

      if (preselectedQuotationId) {
        const match = loadedQuotes.find((q) => q.id === preselectedQuotationId)
        if (match) {
          setStartDate(match.start_date)
          setEndDate(match.end_date)
          setAmount(String(match.total))
          setVisitsCount(String(match.visits_count))
          setTermsText(parseTerms(match.terms).join('\n'))
        }
      }

      setLoadingRefs(false)
    }

    void loadOptions()
    return () => {
      active = false
    }
  }, [oldContract.customer_id, oldContract.generator_id, preselectedQuotationId])

  function handleSelectQuotation(qId: string) {
    setSelectedQuotationId(qId)
    setError(null)
    const match = approvedQuotations.find((q) => q.id === qId)
    if (match) {
      setStartDate(match.start_date)
      setEndDate(match.end_date)
      setAmount(String(match.total))
      setVisitsCount(String(match.visits_count))
      setTermsText(parseTerms(match.terms).join('\n'))
    }
  }

  function handleProceedToConfirm(e: FormEvent) {
    e.preventDefault()
    setError(null)

    if (!startDate || !endDate) {
      setError('Start date and end date are required.')
      return
    }
    if (endDate <= startDate) {
      setError('End date must be after start date.')
      return
    }
    if (startDate <= oldContract.end_date) {
      setError(
        `New start date must be after the previous contract end date (${formatIndianDate(oldContract.end_date)}) to avoid overlap.`
      )
      return
    }

    const parsedAmt = Number(amount)
    if (amount.trim() === '' || Number.isNaN(parsedAmt) || parsedAmt < 0) {
      setError('Please enter a valid non-negative AMC amount.')
      return
    }

    const parsedVisits = Number(visitsCount)
    if (!Number.isInteger(parsedVisits) || parsedVisits <= 0) {
      setError('Visits count must be a whole number greater than 0.')
      return
    }

    setStep('confirm')
  }

  async function handleConfirmRenew() {
    if (submitting) return
    setSubmitting(true)
    setError(null)

    const termsList = termsText
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0)

    // 1. Insert the new renewed contract (DB auto-generates contract_no)
    const { data: created, error: insertError } = await supabase
      .from('amc_contracts')
      .insert({
        customer_id: oldContract.customer_id,
        generator_id: oldContract.generator_id,
        quotation_id: selectedQuotationId || null,
        renewed_from: oldContract.id,
        start_date: startDate,
        end_date: endDate,
        amount: Number(amount),
        visits_count: Number(visitsCount),
        default_worker_id: defaultWorkerId || null,
        terms: termsList,
        status: 'active',
      })
      .select('id')
      .single()

    if (insertError || !created) {
      setSubmitting(false)
      setStep('edit')
      setError(
        insertError ? formatRenewError(insertError) : 'Failed to create renewal contract.'
      )
      return
    }

    const newContractId = (created as { id: string }).id

    await runFollowUpUpdates(newContractId, true, Boolean(selectedQuotationId))
  }

  async function runFollowUpUpdates(
    newContractId: string,
    needOldUpdate: boolean,
    needQuotationLink: boolean
  ) {
    setSubmitting(true)
    setError(null)

    let oldUpdateFailed = false
    let quotationLinkFailed = false
    const issues: string[] = []

    // 2. Mark previous contract status = 'renewed'
    if (needOldUpdate) {
      const { error: oldUpdateError } = await supabase
        .from('amc_contracts')
        .update({ status: 'renewed' })
        .eq('id', oldContract.id)

      if (oldUpdateError) {
        oldUpdateFailed = true
        issues.push(
          `Could not mark previous contract ${oldContract.contract_no} as Renewed: ${oldUpdateError.message}`
        )
      }
    }

    // 3. Link approved quotation.converted_contract_id if selected (permitted by trg_quotation_a_lock)
    if (needQuotationLink && selectedQuotationId) {
      const { error: quoteLinkError } = await supabase
        .from('quotations')
        .update({ converted_contract_id: newContractId })
        .eq('id', selectedQuotationId)

      if (quoteLinkError) {
        quotationLinkFailed = true
        issues.push(
          `Could not link approved quotation to the new contract: ${quoteLinkError.message}`
        )
      }
    }

    setSubmitting(false)

    if (oldUpdateFailed || quotationLinkFailed) {
      setPartialState({
        newContractId,
        oldUpdateFailed,
        quotationLinkFailed,
        issues,
      })
      setStep('partial')
      return
    }

    onRenewed(newContractId)
  }

  const parsedNewTerms = termsText
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0)

  const selectedQuotation = approvedQuotations.find((q) => q.id === selectedQuotationId) ?? null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-lg bg-white border border-slate-200 shadow-lg">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">
              Renew AMC Contract — {oldContract.contract_no}
            </h3>
            <p className="text-xs text-slate-500">
              {customer?.name || 'Customer'} ·{' '}
              {generator
                ? [generator.manufacturer, generator.model, generator.kva ? `${generator.kva} kVA` : null]
                    .filter(Boolean)
                    .join(' · ')
                : 'Generator'}
            </p>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="text-sm text-slate-500 hover:text-slate-700 cursor-pointer"
          >
            Close
          </button>
        </div>

        <div className="p-6 space-y-5">
          {error && (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
            >
              {error}
            </div>
          )}

          {loadingRefs ? (
            <p className="text-sm text-slate-600 text-center py-6">Loading renewal options...</p>
          ) : step === 'partial' && partialState ? (
            <div className="space-y-4">
              <div
                role="alert"
                className="rounded-md border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 space-y-2"
              >
                <p className="font-semibold">
                  Partial Completion — New Renewal Contract Was Created
                </p>
                <p>
                  The new AMC contract has been created in the database (so do not re-create it),
                  but one or more follow-up linkage updates did not complete:
                </p>
                <ul className="list-disc pl-5 text-xs space-y-1">
                  {partialState.issues.map((msg, idx) => (
                    <li key={idx}>{msg}</li>
                  ))}
                </ul>
              </div>

              <div className="flex flex-wrap justify-end gap-3 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() =>
                    void runFollowUpUpdates(
                      partialState.newContractId,
                      partialState.oldUpdateFailed,
                      partialState.quotationLinkFailed
                    )
                  }
                  className="rounded-md border border-amber-400 bg-amber-50 px-4 py-2 text-sm font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? 'Retrying...' : 'Retry Follow-up Updates'}
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => onRenewed(partialState.newContractId)}
                  className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                >
                  Open New Contract
                </button>
              </div>
            </div>
          ) : step === 'confirm' ? (
            <div className="space-y-5">
              <div className="rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                <strong>Confirm Contract Renewal:</strong> Creating this renewal will generate a new
                active AMC contract linked via <code className="font-mono">renewed_from</code> and
                mark <strong>{oldContract.contract_no}</strong> as <strong>Renewed</strong>.
                {selectedQuotation && (
                  <>
                    {' '}
                    Approved quotation <strong>{selectedQuotation.quotation_no}</strong> will also be
                    linked to the new contract.
                  </>
                )}
              </div>

              <RenewalComparisonCard
                title="Review Renewal Changes Before Confirming"
                previous={{
                  contractNo: oldContract.contract_no,
                  startDate: oldContract.start_date,
                  endDate: oldContract.end_date,
                  amount: Number(oldContract.amount),
                  visitsCount: oldContract.visits_count,
                  terms: parseTerms(oldContract.terms),
                }}
                next={{
                  contractNo: 'New Contract (Auto)',
                  startDate,
                  endDate,
                  amount: Number(amount),
                  visitsCount: Number(visitsCount),
                  terms: parsedNewTerms,
                }}
              />

              <div className="flex justify-end gap-3 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setStep('edit')}
                  className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Back to Edit
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleConfirmRenew()}
                  className="rounded-md bg-emerald-700 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? 'Creating Renewal...' : 'Confirm & Create Renewed Contract'}
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleProceedToConfirm} className="space-y-5">
              {/* Optional Approved Renewal Quotation Link */}
              <div className="rounded-md border border-slate-200 bg-slate-50 p-4 space-y-2">
                <label
                  htmlFor="renew_quotation"
                  className="block text-sm font-medium text-slate-800"
                >
                  Link Approved Renewal Quotation (Optional)
                </label>
                {approvedQuotations.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No unconverted approved quotations found for this customer and generator. You
                    can still renew directly below, or create and approve a renewal quotation first.
                  </p>
                ) : (
                  <select
                    id="renew_quotation"
                    value={selectedQuotationId}
                    onChange={(e) => handleSelectQuotation(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    <option value="">Renew directly without linking a quotation</option>
                    {approvedQuotations.map((q) => (
                      <option key={q.id} value={q.id}>
                        {q.quotation_no} (v{q.version}) · {formatIndianDate(q.start_date)} to{' '}
                        {formatIndianDate(q.end_date)} · {q.visits_count} visits · Subtotal ₹
                        {formatINR(q.subtotal)} / Total ₹{formatINR(q.total)}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="renew_start" className="block text-sm font-medium text-slate-700 mb-1">
                    New Start Date <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="renew_start"
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                </div>

                <div>
                  <label htmlFor="renew_end" className="block text-sm font-medium text-slate-700 mb-1">
                    New End Date <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="renew_end"
                    type="date"
                    required
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                </div>

                <div>
                  <label htmlFor="renew_amount" className="block text-sm font-medium text-slate-700 mb-1">
                    New Contract Amount (INR) <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="renew_amount"
                    type="number"
                    step="any"
                    min="0"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                </div>

                <div>
                  <label htmlFor="renew_visits" className="block text-sm font-medium text-slate-700 mb-1">
                    Number of Visits <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="renew_visits"
                    type="number"
                    min="1"
                    step="1"
                    required
                    value={visitsCount}
                    onChange={(e) => setVisitsCount(e.target.value)}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="renew_worker" className="block text-sm font-medium text-slate-700 mb-1">
                    Default Worker (Optional)
                  </label>
                  <select
                    id="renew_worker"
                    value={defaultWorkerId}
                    onChange={(e) => setDefaultWorkerId(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    <option value="">Unassigned</option>
                    {workers.map((w) => (
                      <option key={w.id} value={w.id}>
                        {formatWorkerDisplayName(w)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="renew_terms" className="block text-sm font-medium text-slate-700 mb-1">
                    Terms (one per line)
                  </label>
                  <textarea
                    id="renew_terms"
                    rows={3}
                    value={termsText}
                    onChange={(e) => setTermsText(e.target.value)}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                </div>
              </div>

              <RenewalComparisonCard
                title="Live Comparison (Previous vs Proposed Renewal)"
                previous={{
                  contractNo: oldContract.contract_no,
                  startDate: oldContract.start_date,
                  endDate: oldContract.end_date,
                  amount: Number(oldContract.amount),
                  visitsCount: oldContract.visits_count,
                  terms: parseTerms(oldContract.terms),
                }}
                next={{
                  contractNo: 'Proposed Renewal',
                  startDate,
                  endDate,
                  amount: Number(amount) || 0,
                  visitsCount: Number(visitsCount) || 0,
                  terms: parsedNewTerms,
                }}
              />

              <div className="flex justify-end gap-3 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-md bg-slate-900 px-5 py-2 text-sm font-medium text-white hover:bg-slate-800 cursor-pointer"
                >
                  Review & Confirm Renewal
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
