import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { supabase } from '../../lib/supabase'
import { getTodayIST } from '../../lib/date'
import type { AmcContractView, Customer, Generator, VisitView } from '../../types/database'
import { StatusBadge } from '../../components/StatusBadge'

type VisitFilter = 'all' | 'today' | 'upcoming' | 'in_progress' | 'pending' | 'completed' | 'overdue'

const FILTER_OPTIONS: { key: VisitFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'today', label: 'Today' },
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'in_progress', label: 'In Progress' },
  { key: 'pending', label: 'Pending' },
  { key: 'completed', label: 'Completed' },
  { key: 'overdue', label: 'Overdue' },
]

function isValidFilter(val: string | null): val is VisitFilter {
  return FILTER_OPTIONS.some((f) => f.key === val)
}

export function WorkerVisitsPage() {
  const { user } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const initialParam = searchParams.get('filter')
  const [filter, setFilter] = useState<VisitFilter>(
    isValidFilter(initialParam) ? initialParam : 'all'
  )
  const [search, setSearch] = useState('')

  const [visits, setVisits] = useState<VisitView[]>([])
  const [contracts, setContracts] = useState<AmcContractView[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [generators, setGenerators] = useState<Generator[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const todayIST = getTodayIST()

  const fetchVisits = useCallback(async () => {
    if (!user?.id) return
    setLoading(true)
    setError(null)

    const [visitsRes, contractsRes, customersRes, generatorsRes] = await Promise.all([
      supabase
        .from('v_visits')
        .select('*')
        .eq('worker_id', user.id)
        .order('scheduled_date', { ascending: true })
        .order('visit_no', { ascending: true }),
      supabase.from('v_contracts').select('id, contract_no, customer_id, generator_id'),
      supabase.from('customers').select('id, name, site_location'),
      supabase
        .from('generators')
        .select('id, customer_id, manufacturer, model, kva, serial_number, installation_date'),
    ])

    if (visitsRes.error) {
      setError(visitsRes.error.message)
      setVisits([])
    } else {
      setVisits((visitsRes.data ?? []) as VisitView[])
      setContracts((contractsRes.data ?? []) as AmcContractView[])
      setCustomers((customersRes.data ?? []) as Customer[])
      setGenerators((generatorsRes.data ?? []) as Generator[])
    }

    setLoading(false)
  }, [user?.id])

  useEffect(() => {
    void fetchVisits()
  }, [fetchVisits])

  function handleSelectFilter(next: VisitFilter) {
    setFilter(next)
    if (next === 'all') {
      setSearchParams({}, { replace: true })
    } else {
      setSearchParams({ filter: next }, { replace: true })
    }
  }

  const contractMap = useMemo(() => {
    const map = new Map<string, AmcContractView>()
    for (const c of contracts) map.set(c.id, c)
    return map
  }, [contracts])

  const customerMap = useMemo(() => {
    const map = new Map<string, Customer>()
    for (const c of customers) map.set(c.id, c)
    return map
  }, [customers])

  const generatorMap = useMemo(() => {
    const map = new Map<string, Generator>()
    for (const g of generators) map.set(g.id, g)
    return map
  }, [generators])

  const filteredVisits = useMemo(() => {
    const q = search.trim().toLowerCase()

    return visits.filter((v) => {
      switch (filter) {
        case 'today':
          if (v.scheduled_date !== todayIST || v.effective_status === 'completed') return false
          break
        case 'upcoming':
          if (v.scheduled_date <= todayIST || v.effective_status === 'completed') return false
          break
        case 'in_progress':
          if (v.effective_status !== 'in_progress') return false
          break
        case 'pending':
          if (v.effective_status !== 'pending') return false
          break
        case 'completed':
          if (v.effective_status !== 'completed') return false
          break
        case 'overdue':
          if (v.effective_status !== 'overdue') return false
          break
        case 'all':
        default:
          break
      }

      if (q) {
        const contract = contractMap.get(v.contract_id)
        const cust = contract ? customerMap.get(contract.customer_id) : undefined
        const gen = contract ? generatorMap.get(contract.generator_id) : undefined
        const fields = [
          cust?.name,
          cust?.site_location,
          contract?.contract_no,
          gen?.manufacturer,
          gen?.model,
          gen?.serial_number,
          `visit #${v.visit_no}`,
        ]
        if (!fields.some((f) => f && f.toLowerCase().includes(q))) return false
      }

      return true
    })
  }, [visits, filter, search, todayIST, contractMap, customerMap, generatorMap])

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold text-slate-900">My Visits</h2>
        <p className="text-sm text-slate-600">Visits assigned to you</p>
      </div>

      {/* Simple mobile-friendly search */}
      <input
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search customer, contract no, generator model, serial..."
        className="w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
      />

      {/* Simple mobile-friendly filter pills */}
      <div className="flex flex-wrap gap-2">
        {FILTER_OPTIONS.map((opt) => (
          <button
            key={opt.key}
            type="button"
            onClick={() => handleSelectFilter(opt.key)}
            className={`rounded-md px-3 py-2 text-xs sm:text-sm font-medium border cursor-pointer ${
              filter === opt.key
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">Loading your visits...</p>
        </div>
      ) : error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 flex items-center justify-between gap-4">
          <p className="text-sm text-red-700">Failed to load visits: {error}</p>
          <button
            type="button"
            onClick={() => void fetchVisits()}
            className="rounded-md border border-red-300 bg-white px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : visits.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">No visits are assigned to you yet.</p>
        </div>
      ) : filteredVisits.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">No visits match this filter.</p>
          {filter !== 'all' && (
            <button
              type="button"
              onClick={() => handleSelectFilter('all')}
              className="mt-3 rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Show All Visits
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredVisits.map((visit) => {
            const contract = contractMap.get(visit.contract_id)
            const cust = contract ? customerMap.get(contract.customer_id) : undefined
            const gen = contract ? generatorMap.get(contract.generator_id) : undefined

            return (
              <Link
                key={visit.id}
                to={`/worker/visits/${visit.id}`}
                className="block rounded-lg border border-slate-200 bg-white p-4 hover:border-slate-300"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-500">
                      {contract?.contract_no || 'AMC Contract'} · Visit #{visit.visit_no}
                    </p>
                    <h3 className="mt-0.5 text-base font-semibold text-slate-900 truncate">
                      {cust?.name || 'Customer'}
                    </h3>
                  </div>
                  <StatusBadge status={visit.effective_status} />
                </div>

                <dl className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
                  <div>
                    <dt className="inline text-slate-500">Date: </dt>
                    <dd className="inline font-medium text-slate-900">{visit.scheduled_date}</dd>
                  </div>
                  <div>
                    <dt className="inline text-slate-500">Site: </dt>
                    <dd className="inline text-slate-800">{cust?.site_location || '—'}</dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="inline text-slate-500">Generator: </dt>
                    <dd className="inline text-slate-800">
                      {gen
                        ? [
                            gen.manufacturer,
                            gen.model,
                            gen.kva !== null && gen.kva !== undefined ? `${gen.kva} kVA` : null,
                            gen.serial_number ? `S/N: ${gen.serial_number}` : null,
                          ]
                            .filter(Boolean)
                            .join(' · ') || '—'
                        : '—'}
                    </dd>
                  </div>
                </dl>

                {visit.pending_reason && visit.status === 'pending' && (
                  <p className="mt-2 rounded bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-xs text-amber-900">
                    Pending reason: {visit.pending_reason}
                  </p>
                )}
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}
