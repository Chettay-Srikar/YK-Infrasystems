import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { getYkLogoWidthForHeight, YK_LOGO_PATH } from '../../lib/branding'
import { formatIndianDate, formatTimestampIST, getTodayIST } from '../../lib/date'
import type {
  AmcContractView,
  CompanySettings,
  Customer,
  Generator,
  Profile,
  VisitView,
} from '../../types/database'
import { formatStatusLabel } from '../../components/StatusBadge'

interface DispatchRow {
  visit: VisitView
  contract: AmcContractView | null
  customer: Customer | null
  generator: Generator | null
  worker: Profile | null
}

export function DailyDispatchPrintPage() {
  const [searchParams] = useSearchParams()

  const todayIST = useMemo(() => getTodayIST(), [])
  const dispatchDate = searchParams.get('date') || todayIST
  const statusFilter = searchParams.get('status') || ''
  const workerFilter = searchParams.get('worker') || ''
  const customerFilter = searchParams.get('customer') || ''
  const generatorFilter = searchParams.get('generator') || ''
  const searchQuery = searchParams.get('q') || ''
  const includeOverdue =
    searchParams.get('includeOverdue') !== '0' && dispatchDate === todayIST

  const [company, setCompany] = useState<CompanySettings | null>(null)
  const [visits, setVisits] = useState<VisitView[]>([])
  const [contracts, setContracts] = useState<AmcContractView[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [generators, setGenerators] = useState<Generator[]>([])
  const [workers, setWorkers] = useState<Profile[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const generatedAt = useMemo(() => new Date().toISOString(), [])

  const fetchData = useCallback(async () => {
    setLoading(true)
    setError(null)

    const [companyRes, visitsRes, contractsRes, customersRes, generatorsRes, workersRes] =
      await Promise.all([
        supabase.from('company_settings').select('*').eq('id', 1).maybeSingle(),
        supabase
          .from('v_visits')
          .select('*')
          .order('scheduled_date', { ascending: true })
          .order('visit_no', { ascending: true }),
        supabase
          .from('v_contracts')
          .select('id, contract_no, customer_id, generator_id, start_date, end_date, effective_status'),
        supabase
          .from('customers')
          .select('id, customer_code, name, contact_person, phone, site_location'),
        supabase
          .from('generators')
          .select('id, customer_id, manufacturer, model, kva, serial_number'),
        supabase
          .from('profiles')
          .select('id, full_name, phone, role, is_active')
          .eq('role', 'worker'),
      ])

    if (
      visitsRes.error ||
      contractsRes.error ||
      customersRes.error ||
      generatorsRes.error ||
      workersRes.error
    ) {
      setError(
        visitsRes.error?.message ||
          contractsRes.error?.message ||
          customersRes.error?.message ||
          generatorsRes.error?.message ||
          workersRes.error?.message ||
          'Failed to load dispatch schedule.'
      )
    } else {
      setCompany((companyRes.data as CompanySettings | null) ?? null)
      setVisits((visitsRes.data ?? []) as VisitView[])
      setContracts((contractsRes.data ?? []) as AmcContractView[])
      setCustomers((customersRes.data ?? []) as Customer[])
      setGenerators((generatorsRes.data ?? []) as Generator[])
      setWorkers((workersRes.data ?? []) as Profile[])
    }

    setLoading(false)
  }, [])

  useEffect(() => {
    void fetchData()
  }, [fetchData])

  const dispatchRows = useMemo<DispatchRow[]>(() => {
    const contractMap = new Map(contracts.map((c) => [c.id, c]))
    const customerMap = new Map(customers.map((c) => [c.id, c]))
    const generatorMap = new Map(generators.map((g) => [g.id, g]))
    const workerMap = new Map(workers.map((w) => [w.id, w]))

    const q = searchQuery.trim().toLowerCase()

    return visits
      .map((visit) => {
        const contract = contractMap.get(visit.contract_id) ?? null
        const customer = contract ? customerMap.get(contract.customer_id) ?? null : null
        const generator = contract ? generatorMap.get(contract.generator_id) ?? null : null
        const worker = visit.worker_id ? workerMap.get(visit.worker_id) ?? null : null
        return { visit, contract, customer, generator, worker }
      })
      .filter(({ visit, contract, customer, generator, worker }) => {
        const matchesDate =
          visit.scheduled_date === dispatchDate ||
          (includeOverdue &&
            visit.effective_status === 'overdue' &&
            visit.status !== 'completed')
        if (!matchesDate) return false

        if (statusFilter && visit.effective_status !== statusFilter) return false
        if (workerFilter === '__unassigned__' && visit.worker_id !== null) return false
        if (workerFilter && workerFilter !== '__unassigned__' && visit.worker_id !== workerFilter) {
          return false
        }
        if (customerFilter && contract?.customer_id !== customerFilter) return false
        if (generatorFilter && contract?.generator_id !== generatorFilter) return false

        if (q) {
          const fields = [
            `visit #${visit.visit_no}`,
            String(visit.visit_no),
            visit.scheduled_date,
            visit.effective_status,
            visit.pending_reason,
            contract?.contract_no,
            customer?.name,
            customer?.site_location,
            generator?.manufacturer,
            generator?.model,
            generator?.serial_number,
            worker?.full_name,
          ]
          if (!fields.some((f) => f && f.toLowerCase().includes(q))) return false
        }

        return true
      })
      .sort((a, b) => {
        // Group cleanly by worker name (unassigned last), then scheduled date
        const wA = a.worker?.full_name || 'ZZZZ'
        const wB = b.worker?.full_name || 'ZZZZ'
        return (
          wA.localeCompare(wB) ||
          a.visit.scheduled_date.localeCompare(b.visit.scheduled_date) ||
          a.visit.visit_no - b.visit.visit_no
        )
      })
  }, [
    visits,
    contracts,
    customers,
    generators,
    workers,
    dispatchDate,
    includeOverdue,
    statusFilter,
    workerFilter,
    customerFilter,
    generatorFilter,
    searchQuery,
  ])

  const summary = useMemo(() => {
    return {
      total: dispatchRows.length,
      unassigned: dispatchRows.filter((r) => !r.visit.worker_id && r.visit.status !== 'completed')
        .length,
      inProgress: dispatchRows.filter((r) => r.visit.effective_status === 'in_progress').length,
      overdue: dispatchRows.filter(
        (r) => r.visit.effective_status === 'overdue' && r.visit.status !== 'completed'
      ).length,
      completed: dispatchRows.filter((r) => r.visit.effective_status === 'completed').length,
    }
  }, [dispatchRows])

  const activeFilterSummary = useMemo(() => {
    const parts: string[] = []
    if (statusFilter) parts.push(`Status: ${formatStatusLabel(statusFilter)}`)
    if (workerFilter === '__unassigned__') {
      parts.push('Worker: Unassigned')
    } else if (workerFilter) {
      const w = workers.find((x) => x.id === workerFilter)
      parts.push(`Worker: ${w?.full_name || w?.phone || workerFilter}`)
    }
    if (customerFilter) {
      const c = customers.find((x) => x.id === customerFilter)
      parts.push(`Customer: ${c?.name || customerFilter}`)
    }
    if (generatorFilter) {
      const g = generators.find((x) => x.id === generatorFilter)
      parts.push(`Generator: ${g?.serial_number || g?.model || generatorFilter}`)
    }
    if (searchQuery.trim()) parts.push(`Search: "${searchQuery.trim()}"`)
    return parts
  }, [statusFilter, workerFilter, customerFilter, generatorFilter, searchQuery, workers, customers, generators])

  return (
    <div className="space-y-4">
      {/* Screen-only Print Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3">
        <div className="flex items-center gap-3">
          <Link
            to="/admin/service-operations"
            className="text-sm font-medium text-slate-600 hover:text-slate-900"
          >
            ← Back to Service Operations
          </Link>
          <span className="text-xs text-slate-400">|</span>
          <span className="text-xs text-slate-600">
            A4 Dispatch Sheet for {formatIndianDate(dispatchDate)}
          </span>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => window.print()}
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
        >
          Print Dispatch Sheet
        </button>
      </div>

      {loading ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">Preparing dispatch sheet...</p>
        </div>
      ) : error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 flex items-center justify-between gap-4">
          <p className="text-sm text-red-700">{error}</p>
          <button
            type="button"
            onClick={() => void fetchData()}
            className="rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : (
        <article className="print-sheet mx-auto max-w-[210mm] rounded-lg border border-slate-200 bg-white p-6 sm:p-8 text-slate-900 shadow-sm">
          {/* Letterhead */}
          <header className="flex items-start justify-between gap-4 border-b-2 border-slate-900 pb-4">
            <div className="flex items-start gap-3">
              {company?.logo_url ? (
                <img
                  src={company.logo_url}
                  alt={company.company_name || 'YK Infra Systems Logo'}
                  className="h-12 w-auto object-contain"
                />
              ) : (
                <img
                  src={YK_LOGO_PATH}
                  alt={company?.company_name || 'YK Infra Systems Logo'}
                  width={getYkLogoWidthForHeight(44)}
                  height={44}
                  style={{ height: '44px', width: `${getYkLogoWidthForHeight(44)}px` }}
                  className="object-contain block"
                />
              )}
              <div>
                <h1 className="text-lg font-bold tracking-tight text-slate-900">
                  {company?.company_name || 'YK Infra Systems'}
                </h1>
                {company?.dealer_line && (
                  <p className="text-xs text-slate-600">{company.dealer_line}</p>
                )}
                {company?.address && (
                  <p className="text-[11px] text-slate-600 max-w-md mt-0.5">{company.address}</p>
                )}
                {company?.phone && (
                  <p className="text-[11px] text-slate-600">Phone: {company.phone}</p>
                )}
              </div>
            </div>

            <div className="text-right shrink-0">
              <p className="text-sm font-bold uppercase tracking-wide text-slate-900">
                Daily Service Dispatch Sheet
              </p>
              <p className="text-xs font-semibold text-slate-800 mt-1">
                Dispatch Date: {formatIndianDate(dispatchDate)}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Printed (IST): {formatTimestampIST(generatedAt)}
              </p>
            </div>
          </header>

          {/* Operational Summary Strip (minimal ink) */}
          <section className="mt-4 grid grid-cols-5 gap-2 border border-slate-300 rounded px-3 py-2 text-center text-xs">
            <div>
              <span className="block text-[10px] uppercase text-slate-500">Total Visits</span>
              <span className="font-bold text-slate-900">{summary.total}</span>
            </div>
            <div>
              <span className="block text-[10px] uppercase text-slate-500">Unassigned</span>
              <span className="font-bold text-slate-900">{summary.unassigned}</span>
            </div>
            <div>
              <span className="block text-[10px] uppercase text-slate-500">In Progress</span>
              <span className="font-bold text-slate-900">{summary.inProgress}</span>
            </div>
            <div>
              <span className="block text-[10px] uppercase text-slate-500">Overdue</span>
              <span className="font-bold text-slate-900">{summary.overdue}</span>
            </div>
            <div>
              <span className="block text-[10px] uppercase text-slate-500">Completed</span>
              <span className="font-bold text-slate-900">{summary.completed}</span>
            </div>
          </section>

          {activeFilterSummary.length > 0 && (
            <p className="mt-2 text-[11px] text-slate-600">
              <strong>Active Filters:</strong> {activeFilterSummary.join(' · ')}
            </p>
          )}
          {includeOverdue && (
            <p className="mt-1 text-[11px] text-slate-500">
              Includes visits scheduled for {formatIndianDate(dispatchDate)} plus active overdue
              visits from earlier dates.
            </p>
          )}

          {/* Dispatch Schedule Table */}
          {dispatchRows.length === 0 ? (
            <div className="mt-6 rounded border border-slate-200 p-8 text-center text-sm text-slate-600">
              No visits scheduled for this dispatch sheet with the selected filters.
            </div>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="print-table w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-y border-slate-900 bg-slate-50 text-[10px] font-semibold uppercase tracking-wide text-slate-700">
                    <th className="py-2 px-2">#</th>
                    <th className="py-2 px-2">Visit / Contract</th>
                    <th className="py-2 px-2">Customer, Site &amp; Contact</th>
                    <th className="py-2 px-2">Generator Details</th>
                    <th className="py-2 px-2">Technician</th>
                    <th className="py-2 px-2">Scheduled</th>
                    <th className="py-2 px-2">Status</th>
                    <th className="py-2 px-2 w-20">Sign / Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-300">
                  {dispatchRows.map((row, idx) => {
                    const { visit, contract, customer, generator, worker } = row
                    const makeModel = [generator?.manufacturer, generator?.model]
                      .filter(Boolean)
                      .join(' ')

                    return (
                      <tr key={visit.id} className="align-top">
                        <td className="py-2 px-2 text-slate-600">{idx + 1}</td>
                        <td className="py-2 px-2 whitespace-nowrap">
                          <div className="font-semibold text-slate-900">
                            Visit #{visit.visit_no}
                          </div>
                          <div className="text-[11px] text-slate-600">
                            {contract?.contract_no || '—'}
                          </div>
                        </td>
                        <td className="py-2 px-2">
                          <div className="font-semibold text-slate-900">
                            {customer?.name || '—'}
                          </div>
                          {customer?.site_location && (
                            <div className="text-[11px] text-slate-700">
                              Site: {customer.site_location}
                            </div>
                          )}
                          {(customer?.contact_person || customer?.phone) && (
                            <div className="text-[11px] text-slate-600">
                              {[customer.contact_person, customer.phone].filter(Boolean).join(' · ')}
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-2">
                          <div className="font-medium text-slate-900">{makeModel || '—'}</div>
                          <div className="text-[11px] text-slate-600">
                            {generator?.kva !== null && generator?.kva !== undefined
                              ? `${generator.kva} kVA`
                              : 'kVA —'}
                            {generator?.serial_number ? ` · S/N: ${generator.serial_number}` : ''}
                          </div>
                        </td>
                        <td className="py-2 px-2 whitespace-nowrap">
                          <div className="font-medium text-slate-900">
                            {worker ? worker.full_name || worker.phone || 'Assigned' : 'Unassigned'}
                          </div>
                          {worker?.phone && worker.full_name && (
                            <div className="text-[11px] text-slate-600">{worker.phone}</div>
                          )}
                        </td>
                        <td className="py-2 px-2 whitespace-nowrap text-slate-800">
                          {formatIndianDate(visit.scheduled_date)}
                        </td>
                        <td className="py-2 px-2 whitespace-nowrap font-medium text-slate-900">
                          {formatStatusLabel(visit.effective_status)}
                        </td>
                        <td className="py-2 px-2 border-l border-slate-200" />
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Print Footer / Supervisor Sign-off */}
          <footer className="print-avoid-break mt-8 pt-4 border-t border-slate-300 grid grid-cols-2 gap-8 text-xs text-slate-700">
            <div>
              <p className="font-medium">Prepared By (Service Coordinator):</p>
              <div className="mt-6 border-b border-slate-400 w-48" />
            </div>
            <div className="text-right">
              <p className="font-medium">Approved By (Field Supervisor):</p>
              <div className="mt-6 border-b border-slate-400 w-48 ml-auto" />
            </div>
          </footer>
        </article>
      )}
    </div>
  )
}
