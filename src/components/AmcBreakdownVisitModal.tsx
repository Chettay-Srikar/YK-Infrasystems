import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { getTodayIST } from '../lib/date'
import { sortCustomersBySerial } from '../lib/customerSort'
import {
  createWorkerNonAmcVisitNotification,
  emitNonAmcVisitsUpdated,
  formatWorkerDisplayName,
} from '../lib/nonAmcVisits'
import { formatGeneratorLabel } from './operations/operationsTypes'
import type {
  AmcContractView,
  Customer,
  Generator,
  NonAmcVisit,
  NonAmcVisitPriority,
  Profile,
} from '../types/database'

interface AmcBreakdownVisitModalProps {
  onClose: () => void
  onSaved: (visit: NonAmcVisit, message: string) => void
}

function buildSiteAddress(c: Customer | null | undefined): string {
  if (!c) return ''
  const parts = [c.site_location, c.address, c.state, c.pincode]
    .map((p) => (p ?? '').trim())
    .filter(Boolean)
  return Array.from(new Set(parts)).join(', ')
}

export function AmcBreakdownVisitModal({ onClose, onSaved }: AmcBreakdownVisitModalProps) {
  const [customers, setCustomers] = useState<Customer[]>([])
  const [contracts, setContracts] = useState<AmcContractView[]>([])
  const [generators, setGenerators] = useState<Generator[]>([])
  const [workers, setWorkers] = useState<Profile[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [customerId, setCustomerId] = useState('')
  const [contractId, setContractId] = useState('')
  const [generatorId, setGeneratorId] = useState('')
  const [assignedWorkerId, setAssignedWorkerId] = useState('')
  const [scheduledDate, setScheduledDate] = useState(getTodayIST())
  const [scheduledTime, setScheduledTime] = useState('')
  const [priority, setPriority] = useState<NonAmcVisitPriority>('urgent')
  const [complaintDescription, setComplaintDescription] = useState('')

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadRefs = useCallback(async () => {
    setLoading(true)
    setLoadError(null)

    const [custRes, contractRes, genRes, workerRes] = await Promise.all([
      supabase
        .from('customers')
        .select('id, customer_code, name, phone, address, state, pincode, site_location')
        .order('name', { ascending: true }),
      supabase
        .from('v_contracts')
        .select('*')
        .order('contract_no', { ascending: true }),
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

    if (custRes.error || contractRes.error || genRes.error || workerRes.error) {
      setLoadError(
        custRes.error?.message ||
          contractRes.error?.message ||
          genRes.error?.message ||
          workerRes.error?.message ||
          'Failed to load AMC scheduling options.'
      )
    } else {
      setCustomers(sortCustomersBySerial((custRes.data ?? []) as Customer[]))
      setContracts((contractRes.data ?? []) as AmcContractView[])
      setGenerators((genRes.data ?? []) as Generator[])
      setWorkers((workerRes.data ?? []) as Profile[])
    }

    setLoading(false)
  }, [])

  useEffect(() => {
    void loadRefs()
  }, [loadRefs])

  // Only active or expiring_soon AMC contracts are eligible
  const activeContracts = useMemo(
    () =>
      contracts.filter(
        (c) => c.effective_status === 'active' || c.effective_status === 'expiring_soon'
      ),
    [contracts]
  )

  const amcCustomers = useMemo(() => {
    const activeCustIds = new Set(activeContracts.map((c) => c.customer_id))
    return customers.filter((c) => activeCustIds.has(c.id))
  }, [customers, activeContracts])

  const customerContracts = useMemo(
    () => activeContracts.filter((c) => c.customer_id === customerId),
    [activeContracts, customerId]
  )

  const selectedContract = useMemo(
    () => activeContracts.find((c) => c.id === contractId) ?? null,
    [activeContracts, contractId]
  )

  const contractGenerator = useMemo(
    () =>
      selectedContract
        ? generators.find((g) => g.id === selectedContract.generator_id) ?? null
        : null,
    [generators, selectedContract]
  )

  function handleCustomerChange(nextCustomerId: string) {
    setCustomerId(nextCustomerId)
    const matching = activeContracts.filter((c) => c.customer_id === nextCustomerId)
    if (matching.length === 1) {
      setContractId(matching[0].id)
      setGeneratorId(matching[0].generator_id)
      if (!assignedWorkerId && matching[0].default_worker_id) {
        setAssignedWorkerId(matching[0].default_worker_id)
      }
    } else {
      setContractId('')
      setGeneratorId('')
    }
  }

  function handleContractChange(nextContractId: string) {
    setContractId(nextContractId)
    const match = activeContracts.find((c) => c.id === nextContractId)
    if (match) {
      setGeneratorId(match.generator_id)
      if (!assignedWorkerId && match.default_worker_id) {
        setAssignedWorkerId(match.default_worker_id)
      }
    } else {
      setGeneratorId('')
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (submitting) return
    setError(null)

    if (!customerId) {
      setError('Please select an AMC customer.')
      return
    }
    if (!contractId || !selectedContract) {
      setError('Please select an active AMC contract.')
      return
    }
    if (selectedContract.customer_id !== customerId) {
      setError('Selected AMC contract does not belong to the selected customer.')
      return
    }
    if (!generatorId || generatorId !== selectedContract.generator_id) {
      setError('Selected generator must match the selected AMC contract.')
      return
    }
    if (!assignedWorkerId) {
      setError('Please assign a worker.')
      return
    }
    if (!scheduledDate) {
      setError('Scheduled date is required.')
      return
    }

    const cust = customers.find((c) => c.id === customerId) ?? null
    const siteAddr = buildSiteAddress(cust) || cust?.name || 'Customer Site'

    setSubmitting(true)

    const { data, error: insertErr } = await supabase
      .from('non_amc_visits')
      .insert({
        customer_id: customerId,
        contract_id: contractId,
        generator_id: generatorId,
        assigned_worker_id: assignedWorkerId,
        complaint_description: complaintDescription.trim() || null,
        site_address: siteAddr,
        scheduled_date: scheduledDate,
        scheduled_time: scheduledTime.trim() || null,
        priority,
        visit_type: 'emergency_breakdown',
        status: 'assigned',
      })
      .select('*')
      .single()

    setSubmitting(false)

    if (insertErr || !data) {
      setError(insertErr?.message || 'Failed to schedule AMC breakdown visit.')
      return
    }

    const saved = data as NonAmcVisit

    await createWorkerNonAmcVisitNotification({
      workerId: assignedWorkerId,
      visitId: saved.id,
      visitCode: saved.visit_code,
      customerName: cust?.name || 'AMC Customer',
      complaint: saved.complaint_description,
      scheduledDate: saved.scheduled_date,
      scheduledTime: saved.scheduled_time,
      kind: 'assigned',
      isAmcBreakdown: true,
    })

    emitNonAmcVisitsUpdated()
    onSaved(saved, `AMC Emergency Breakdown ${saved.visit_code} scheduled and worker notified.`)
  }

  return (
    <div
      data-testid="amc-breakdown-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto"
    >
      <div className="w-full max-w-2xl rounded-lg border border-slate-200 bg-white shadow-xl overflow-hidden my-4">
        <div className="border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-3 bg-red-50/70">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">
              Schedule AMC Emergency Breakdown
            </h3>
            <p className="text-xs text-slate-600">
              Assigns a database-numbered <span className="font-semibold">BD-AMC-XXX</span> visit
              without altering regular AMC preventive visits.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Close
          </button>
        </div>

        <div className="p-6">
          {loading ? (
            <p className="text-sm text-slate-600 text-center py-6">Loading active AMC contracts...</p>
          ) : loadError ? (
            <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              {loadError}
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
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
                  <label
                    htmlFor="bd_modal_customer"
                    className="block text-sm font-medium text-slate-700 mb-1"
                  >
                    AMC Customer <span className="text-red-600">*</span>
                  </label>
                  <select
                    id="bd_modal_customer"
                    required
                    value={customerId}
                    onChange={(e) => handleCustomerChange(e.target.value)}
                    disabled={submitting}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                  >
                    <option value="">Select AMC customer...</option>
                    {amcCustomers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                        {c.customer_code ? ` (${c.customer_code})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="bd_modal_contract"
                    className="block text-sm font-medium text-slate-700 mb-1"
                  >
                    Active AMC Contract <span className="text-red-600">*</span>
                  </label>
                  <select
                    id="bd_modal_contract"
                    required
                    value={contractId}
                    onChange={(e) => handleContractChange(e.target.value)}
                    disabled={submitting || !customerId}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
                  >
                    <option value="">
                      {customerId ? 'Select active contract...' : 'Select customer first'}
                    </option>
                    {customerContracts.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.contract_no} ({c.effective_status === 'expiring_soon' ? 'Expiring Soon' : 'Active'})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="bd_modal_generator"
                    className="block text-sm font-medium text-slate-700 mb-1"
                  >
                    Generator <span className="text-red-600">*</span>
                  </label>
                  <select
                    id="bd_modal_generator"
                    required
                    value={generatorId}
                    onChange={(e) => setGeneratorId(e.target.value)}
                    disabled={submitting || !selectedContract}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
                  >
                    {contractGenerator ? (
                      <option value={contractGenerator.id}>
                        {formatGeneratorLabel(contractGenerator)}
                      </option>
                    ) : (
                      <option value="">Linked automatically from contract</option>
                    )}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="bd_modal_worker"
                    className="block text-sm font-medium text-slate-700 mb-1"
                  >
                    Assigned Worker <span className="text-red-600">*</span>
                  </label>
                  <select
                    id="bd_modal_worker"
                    required
                    value={assignedWorkerId}
                    onChange={(e) => setAssignedWorkerId(e.target.value)}
                    disabled={submitting}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                  >
                    <option value="">Select technician...</option>
                    {workers.map((w) => (
                      <option key={w.id} value={w.id}>
                        {formatWorkerDisplayName(w)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label
                    htmlFor="bd_modal_date"
                    className="block text-sm font-medium text-slate-700 mb-1"
                  >
                    Scheduled Date <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="bd_modal_date"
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
                    htmlFor="bd_modal_time"
                    className="block text-sm font-medium text-slate-700 mb-1"
                  >
                    Scheduled Time <span className="text-slate-400 font-normal">(Optional)</span>
                  </label>
                  <input
                    id="bd_modal_time"
                    type="time"
                    value={scheduledTime}
                    onChange={(e) => setScheduledTime(e.target.value)}
                    disabled={submitting}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="bd_modal_priority"
                    className="block text-sm font-medium text-slate-700 mb-1"
                  >
                    Priority <span className="text-red-600">*</span>
                  </label>
                  <select
                    id="bd_modal_priority"
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as NonAmcVisitPriority)}
                    disabled={submitting}
                    className="w-full rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm font-semibold text-red-800 focus:border-red-500 focus:outline-none"
                  >
                    <option value="urgent">URGENT</option>
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="bd_modal_complaint"
                  className="block text-sm font-medium text-slate-700 mb-1"
                >
                  Complaint Description{' '}
                  <span className="text-xs font-normal text-slate-500">(Optional)</span>
                </label>
                <textarea
                  id="bd_modal_complaint"
                  rows={3}
                  value={complaintDescription}
                  onChange={(e) => setComplaintDescription(e.target.value)}
                  disabled={submitting}
                  placeholder="Optional: brief description of reported breakdown issue..."
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2 border-t border-slate-200">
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
                  className="rounded-md bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800 disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? 'Scheduling...' : 'Schedule Breakdown Visit'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
