import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { useNotifications } from '../../context/NotificationContext'
import { supabase } from '../../lib/supabase'
import { getTodayIST } from '../../lib/date'
import type { AmcContractView, Customer, VisitView } from '../../types/database'
import { StatusBadge } from '../../components/StatusBadge'

export function WorkerHomePage() {
  const { profile, user, loading: authLoading } = useAuth()
  const { unreadCount } = useNotifications()
  const [visits, setVisits] = useState<VisitView[]>([])
  const [contracts, setContracts] = useState<AmcContractView[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const todayIST = getTodayIST()

  const fetchDashboard = useCallback(async () => {
    if (!user?.id) return
    setLoading(true)
    setError(null)

    const [visitsRes, contractsRes, customersRes] = await Promise.all([
      supabase
        .from('v_visits')
        .select('*')
        .eq('worker_id', user.id)
        .order('scheduled_date', { ascending: true }),
      supabase.from('v_contracts').select('id, contract_no, customer_id, generator_id'),
      supabase.from('customers').select('id, name, site_location'),
    ])

    if (visitsRes.error) {
      setError(visitsRes.error.message)
      setVisits([])
    } else {
      setVisits((visitsRes.data ?? []) as VisitView[])
      setContracts((contractsRes.data ?? []) as AmcContractView[])
      setCustomers((customersRes.data ?? []) as Customer[])
    }

    setLoading(false)
  }, [user?.id])

  useEffect(() => {
    void fetchDashboard()
  }, [fetchDashboard])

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

  const summary = useMemo(() => {
    const today = visits.filter(
      (v) => v.scheduled_date === todayIST && v.effective_status !== 'completed'
    ).length
    const upcoming = visits.filter(
      (v) => v.scheduled_date > todayIST && v.effective_status !== 'completed'
    ).length
    const inProgress = visits.filter((v) => v.effective_status === 'in_progress').length
    const completed = visits.filter((v) => v.effective_status === 'completed').length
    const pending = visits.filter((v) => v.effective_status === 'pending').length
    const overdue = visits.filter((v) => v.effective_status === 'overdue').length

    return { today, upcoming, inProgress, completed, pending, overdue }
  }, [visits, todayIST])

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
            Hello, {profile.full_name || user?.email || 'Worker'}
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

      {unreadCount > 0 && (
        <Link
          to="/worker/notifications"
          className="flex items-center justify-between rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900 hover:bg-blue-100"
        >
          <span className="font-medium">
            You have {unreadCount} unread {unreadCount === 1 ? 'notification' : 'notifications'}
          </span>
          <span className="text-xs font-semibold underline">View Alerts →</span>
        </Link>
      )}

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
      ) : visits.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-base font-medium text-slate-900">No visits assigned yet</p>
          <p className="mt-1 text-sm text-slate-600">
            Visits assigned to you will appear here once scheduled by the admin.
          </p>
        </div>
      ) : (
        <>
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
