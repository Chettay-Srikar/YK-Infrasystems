import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { supabase } from '../../lib/supabase'
import { formatIndianDate, getTodayIST } from '../../lib/date'
import {
  formatNonAmcPriorityLabel,
  formatWorkerDisplayName,
  isActiveNonAmcVisit,
  sortNonAmcVisitsByUrgency,
  subscribeNonAmcVisitsUpdated,
} from '../../lib/nonAmcVisits'
import { formatGeneratorLabel } from '../../components/operations/operationsTypes'
import type {
  AmcContractView,
  Customer,
  Generator,
  NonAmcVisit,
  VisitView,
} from '../../types/database'
import { StatusBadge } from '../../components/StatusBadge'

export function WorkerHomePage() {
  const { profile, user, loading: authLoading } = useAuth()
  const [visits, setVisits] = useState<VisitView[]>([])
  const [nonAmcVisits, setNonAmcVisits] = useState<NonAmcVisit[]>([])
  const [contracts, setContracts] = useState<AmcContractView[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [generators, setGenerators] = useState<Generator[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const todayIST = getTodayIST()

  const fetchDashboard = useCallback(async () => {
    if (authLoading || !user?.id) return
    setLoading(true)
    setError(null)

    const [visitsRes, nonAmcRes, contractsRes, customersRes, generatorsRes] = await Promise.all([
      supabase
        .from('v_visits')
        .select('*')
        .eq('worker_id', user.id)
        .order('scheduled_date', { ascending: true }),
      supabase
        .from('non_amc_visits')
        .select('*')
        .eq('assigned_worker_id', user.id)
        .order('scheduled_date', { ascending: true }),
      supabase.from('v_contracts').select('id, contract_no, customer_id, generator_id'),
      supabase.from('customers').select('id, name, phone, address, site_location'),
      supabase.from('generators').select('id, manufacturer, model, kva, serial_number'),
    ])

    if (visitsRes.error) {
      setError(visitsRes.error.message)
      setVisits([])
    } else {
      setVisits((visitsRes.data ?? []) as VisitView[])
      setNonAmcVisits(
        !nonAmcRes.error && nonAmcRes.data ? (nonAmcRes.data as NonAmcVisit[]) : []
      )
      setContracts((contractsRes.data ?? []) as AmcContractView[])
      setCustomers((customersRes.data ?? []) as Customer[])
      setGenerators((generatorsRes.data ?? []) as Generator[])
    }

    setLoading(false)
  }, [authLoading, user?.id])

  useEffect(() => {
    if (authLoading || !user?.id) return
    void fetchDashboard()
  }, [authLoading, user?.id, fetchDashboard])

  useEffect(() => {
    if (authLoading || !user?.id) return
    return subscribeNonAmcVisitsUpdated(() => {
      void fetchDashboard()
    })
  }, [authLoading, user?.id, fetchDashboard])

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

  const activeNonAmcVisits = useMemo(
    () => sortNonAmcVisitsByUrgency(nonAmcVisits.filter(isActiveNonAmcVisit)),
    [nonAmcVisits]
  )

  const summary = useMemo(() => {
    const today =
      visits.filter((v) => v.scheduled_date === todayIST && v.effective_status !== 'completed')
        .length +
      nonAmcVisits.filter(
        (v) =>
          v.scheduled_date === todayIST && v.status !== 'completed' && v.status !== 'cancelled'
      ).length
    const upcoming =
      visits.filter((v) => v.scheduled_date > todayIST && v.effective_status !== 'completed')
        .length +
      nonAmcVisits.filter(
        (v) => v.scheduled_date > todayIST && v.status !== 'completed' && v.status !== 'cancelled'
      ).length
    const inProgress =
      visits.filter((v) => v.effective_status === 'in_progress').length +
      nonAmcVisits.filter((v) => v.status === 'in_progress').length
    const completed =
      visits.filter((v) => v.effective_status === 'completed').length +
      nonAmcVisits.filter((v) => v.status === 'completed').length
    const pending =
      visits.filter((v) => v.effective_status === 'pending').length +
      nonAmcVisits.filter(
        (v) => v.status === 'report_submitted' || v.status === 'under_admin_review'
      ).length
    const overdue =
      visits.filter((v) => v.effective_status === 'overdue').length +
      nonAmcVisits.filter(
        (v) =>
          v.scheduled_date < todayIST &&
          v.status !== 'completed' &&
          v.status !== 'cancelled' &&
          v.status !== 'report_submitted' &&
          v.status !== 'under_admin_review'
      ).length

    return { today, upcoming, inProgress, completed, pending, overdue }
  }, [visits, nonAmcVisits, todayIST])

  const activeFocusVisits = useMemo(() => {
    return visits
      .filter(
        (v) =>
          v.effective_status === 'in_progress' ||
          v.effective_status === 'overdue' ||
          (v.scheduled_date === todayIST && v.effective_status !== 'completed')
      )
      .slice(0, 5)
  }, [visits, todayIST])

  if (authLoading) {
    return <p className="text-sm text-slate-600">Loading...</p>
  }

  if (!profile) {
    return (
      <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        Unable to load your profile information.
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">
            Hello, {formatWorkerDisplayName(profile, 'Worker')}
          </h2>
          <p className="text-sm text-slate-600">Your maintenance visits summary ({todayIST})</p>
        </div>
        <Link
          to="/worker/visits"
          className="inline-flex justify-center rounded-md bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800"
        >
          View All My Visits
        </Link>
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
            onClick={() => void fetchDashboard()}
            className="rounded-md border border-red-300 bg-white px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : visits.length === 0 && activeNonAmcVisits.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-base font-medium text-slate-900">No visits assigned yet</p>
          <p className="mt-1 text-sm text-slate-600">
            Visits assigned to you will appear here once scheduled by the admin.
          </p>
        </div>
      ) : (
        <>
          {/* PRIORITY 1A: MY URGENT AMC-BREAKDOWN VISITS */}
          {activeNonAmcVisits.some((nav) => Boolean(nav.contract_id)) && (
            <section
              data-testid="worker-urgent-amc-breakdown-section"
              className="rounded-lg border-2 border-red-200 bg-red-50/50 p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-red-600" aria-hidden="true" />
                  <h3 className="text-sm font-bold uppercase tracking-wide text-red-800">
                    MY URGENT AMC-BREAKDOWN VISITS (
                    {activeNonAmcVisits.filter((nav) => Boolean(nav.contract_id)).length})
                  </h3>
                </div>
                <span className="rounded bg-red-600 px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                  URGENT
                </span>
              </div>

              <div className="space-y-3">
                {activeNonAmcVisits
                  .filter((nav) => Boolean(nav.contract_id))
                  .map((nav) => {
                    const cust = customerMap.get(nav.customer_id)
                    const gen = nav.generator_id ? generatorMap.get(nav.generator_id) ?? null : null
                    return (
                      <Link
                        key={nav.id}
                        to={`/worker/non-amc-visits/${nav.id}`}
                        className="block rounded-lg border border-red-200 bg-white p-4 hover:border-red-400 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="rounded bg-orange-600 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">
                                Emergency Breakdown
                              </span>
                              <span className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">
                                URGENT
                              </span>
                              <span className="text-xs font-semibold text-slate-700">
                                {nav.visit_code}
                              </span>
                            </div>
                            <p className="mt-1 text-base font-semibold text-slate-900">
                              {cust?.name || 'Customer'}
                            </p>
                            {cust?.phone && (
                              <p className="text-xs text-slate-600">Phone: {cust.phone}</p>
                            )}
                          </div>
                          <StatusBadge status={nav.status} />
                        </div>

                        {nav.complaint_description && (
                          <p className="text-sm text-slate-800 font-medium line-clamp-2">
                            {nav.complaint_description}
                          </p>
                        )}

                        <div className="text-xs text-slate-600 space-y-0.5">
                          <p>Generator: {formatGeneratorLabel(gen)}</p>
                          <p>
                            Site:{' '}
                            {nav.site_address ||
                              cust?.site_location ||
                              cust?.address ||
                              'Not specified'}
                          </p>
                          <p className="font-medium text-slate-700">
                            Scheduled: {formatIndianDate(nav.scheduled_date)}
                            {nav.scheduled_time ? ` · ${nav.scheduled_time}` : ''} · URGENT —
                            AMC-BREAKDOWN
                          </p>
                        </div>
                      </Link>
                    )
                  })}
              </div>
            </section>
          )}

          {/* PRIORITY 1B: MY URGENT NON-AMC VISITS (Always Above Regular AMC Visits) */}
          {activeNonAmcVisits.some((nav) => !nav.contract_id) && (
            <section
              data-testid="worker-urgent-non-amc-section"
              className="rounded-lg border-2 border-red-200 bg-red-50/50 p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-red-600" aria-hidden="true" />
                  <h3 className="text-sm font-bold uppercase tracking-wide text-red-800">
                    MY URGENT NON-AMC VISITS (
                    {activeNonAmcVisits.filter((nav) => !nav.contract_id).length})
                  </h3>
                </div>
                <span className="rounded bg-red-600 px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                  URGENT
                </span>
              </div>

              <div className="space-y-3">
                {activeNonAmcVisits
                  .filter((nav) => !nav.contract_id)
                  .map((nav) => {
                    const cust = customerMap.get(nav.customer_id)
                    const gen = nav.generator_id ? generatorMap.get(nav.generator_id) ?? null : null
                    return (
                      <Link
                        key={nav.id}
                        to={`/worker/non-amc-visits/${nav.id}`}
                        className="block rounded-lg border border-red-200 bg-white p-4 hover:border-red-400 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">
                                URGENT
                              </span>
                              <span className="text-xs font-semibold text-slate-700">
                                {nav.visit_code}
                              </span>
                            </div>
                            <p className="mt-1 text-base font-semibold text-slate-900">
                              {cust?.name || 'Customer'}
                            </p>
                            {cust?.phone && (
                              <p className="text-xs text-slate-600">Phone: {cust.phone}</p>
                            )}
                          </div>
                          <StatusBadge status={nav.status} />
                        </div>

                        {nav.complaint_description && (
                          <p className="text-sm text-slate-800 font-medium line-clamp-2">
                            {nav.complaint_description}
                          </p>
                        )}

                        <div className="text-xs text-slate-600 space-y-0.5">
                          <p>Generator: {formatGeneratorLabel(gen)}</p>
                          <p>
                            Site:{' '}
                            {nav.site_address ||
                              cust?.site_location ||
                              cust?.address ||
                              'Not specified'}
                          </p>
                          <p className="font-medium text-slate-700">
                            Scheduled: {formatIndianDate(nav.scheduled_date)}
                            {nav.scheduled_time ? ` · ${nav.scheduled_time}` : ''} ·{' '}
                            {formatNonAmcPriorityLabel(nav.priority)}
                          </p>
                        </div>
                      </Link>
                    )
                  })}
              </div>
            </section>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
            <Link
              to="/worker/visits?filter=today"
              className="block rounded-lg border border-slate-200 bg-white p-4 hover:border-slate-300"
            >
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Today&apos;s Visits
              </p>
              <p className="mt-1.5 text-2xl font-semibold text-slate-900">{summary.today}</p>
            </Link>

            <Link
              to="/worker/visits?filter=upcoming"
              className="block rounded-lg border border-slate-200 bg-white p-4 hover:border-slate-300"
            >
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Upcoming</p>
              <p className="mt-1.5 text-2xl font-semibold text-blue-700">{summary.upcoming}</p>
            </Link>

            <Link
              to="/worker/visits?filter=in_progress"
              className="block rounded-lg border border-slate-200 bg-white p-4 hover:border-slate-300"
            >
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                In Progress
              </p>
              <p className="mt-1.5 text-2xl font-semibold text-indigo-700">{summary.inProgress}</p>
            </Link>

            <Link
              to="/worker/visits?filter=completed"
              className="block rounded-lg border border-slate-200 bg-white p-4 hover:border-slate-300"
            >
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Completed</p>
              <p className="mt-1.5 text-2xl font-semibold text-emerald-700">{summary.completed}</p>
            </Link>

            <Link
              to="/worker/visits?filter=pending"
              className="block rounded-lg border border-slate-200 bg-white p-4 hover:border-slate-300"
            >
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Pending</p>
              <p className="mt-1.5 text-2xl font-semibold text-amber-700">{summary.pending}</p>
            </Link>

            <Link
              to="/worker/visits?filter=overdue"
              className="block rounded-lg border border-slate-200 bg-white p-4 hover:border-slate-300"
            >
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Overdue</p>
              <p className="mt-1.5 text-2xl font-semibold text-red-700">{summary.overdue}</p>
            </Link>
          </div>

          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Action Needed / Today</h3>
              <Link
                to="/worker/visits"
                className="text-sm font-medium text-slate-700 hover:text-slate-900 underline"
              >
                See all ({visits.length})
              </Link>
            </div>

            {activeFocusVisits.length === 0 ? (
              <div className="rounded-lg border border-slate-200 bg-white p-6 text-center">
                <p className="text-sm text-slate-600">
                  No visits due today or currently in progress.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {activeFocusVisits.map((visit) => {
                  const contract = contractMap.get(visit.contract_id)
                  const cust = contract ? customerMap.get(contract.customer_id) : undefined
                  return (
                    <Link
                      key={visit.id}
                      to={`/worker/visits/${visit.id}`}
                      className="block rounded-lg border border-slate-200 bg-white p-4 hover:border-slate-300"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-base font-semibold text-slate-900 truncate">
                            {cust?.name || 'Customer'}
                          </p>
                          <p className="text-sm text-slate-600 truncate">
                            {cust?.site_location || 'Site location not specified'}
                          </p>
                        </div>
                        <StatusBadge status={visit.effective_status} />
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                        <span>{contract?.contract_no || 'Contract'}</span>
                        <span>Visit #{visit.visit_no}</span>
                        <span>Date: {visit.scheduled_date}</span>
                      </div>
                    </Link>
                  )
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  )
}
