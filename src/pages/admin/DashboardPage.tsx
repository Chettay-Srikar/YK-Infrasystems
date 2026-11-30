import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { supabase } from '../../lib/supabase'

interface DashboardMetrics {
  totalContracts: number
  activeContracts: number
  expiringContracts: number
  expiredContracts: number
  scheduledVisits: number
  overdueVisits: number
}

export function DashboardPage() {
  const { profile, user, loading: authLoading } = useAuth()
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null)
  const [loadingMetrics, setLoadingMetrics] = useState(true)
  const [metricsError, setMetricsError] = useState<string | null>(null)

  const fetchMetrics = useCallback(async () => {
    setLoadingMetrics(true)
    setMetricsError(null)

    const [contractsRes, visitsRes] = await Promise.all([
      supabase.from('v_contracts').select('effective_status'),
      supabase.from('v_visits').select('effective_status'),
    ])

    if (contractsRes.error || visitsRes.error) {
      setMetricsError(
        contractsRes.error?.message || visitsRes.error?.message || 'Failed to load summary metrics.'
      )
      setMetrics(null)
    } else {
      const contracts = (contractsRes.data ?? []) as { effective_status: string }[]
      const visits = (visitsRes.data ?? []) as { effective_status: string }[]

      setMetrics({
        totalContracts: contracts.length,
        activeContracts: contracts.filter((c) => c.effective_status === 'active').length,
        expiringContracts: contracts.filter((c) => c.effective_status === 'expiring_soon').length,
        expiredContracts: contracts.filter((c) => c.effective_status === 'expired').length,
        scheduledVisits: visits.filter(
          (v) => v.effective_status === 'scheduled' || v.effective_status === 'assigned'
        ).length,
        overdueVisits: visits.filter((v) => v.effective_status === 'overdue').length,
      })
    }

    setLoadingMetrics(false)
  }, [])

  useEffect(() => {
    void fetchMetrics()
  }, [fetchMetrics])

  if (authLoading) {
    return <p className="text-sm text-slate-600">Loading dashboard...</p>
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
      <div>
        <h2 className="text-xl font-semibold text-slate-900">Dashboard</h2>
        <p className="text-sm text-slate-600">
          Signed in as <span className="font-medium text-slate-900">{profile.full_name || user?.email}</span>{' '}
          (<span className="capitalize">{profile.role}</span>)
        </p>
      </div>

      {loadingMetrics ? (
        <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
          Loading AMC summary...
        </div>
      ) : metricsError ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 flex items-center justify-between gap-4">
          <p className="text-sm text-red-700">Failed to load AMC metrics: {metricsError}</p>
          <button
            type="button"
            onClick={() => void fetchMetrics()}
            className="rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : metrics ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <Link
            to="/admin/contracts"
            className="block rounded-lg border border-slate-200 bg-white p-5 hover:border-slate-300"
          >
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Total AMC Contracts
            </p>
            <p className="mt-2 text-2xl font-semibold text-slate-900">{metrics.totalContracts}</p>
          </Link>

          <Link
            to="/admin/contracts"
            className="block rounded-lg border border-slate-200 bg-white p-5 hover:border-slate-300"
          >
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Active Contracts
            </p>
            <p className="mt-2 text-2xl font-semibold text-emerald-700">{metrics.activeContracts}</p>
          </Link>

          <Link
            to="/admin/contracts"
            className="block rounded-lg border border-slate-200 bg-white p-5 hover:border-slate-300"
          >
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Expiring Soon
            </p>
            <p className="mt-2 text-2xl font-semibold text-amber-700">
              {metrics.expiringContracts}
            </p>
          </Link>

          <Link
            to="/admin/contracts"
            className="block rounded-lg border border-slate-200 bg-white p-5 hover:border-slate-300"
          >
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Expired Contracts
            </p>
            <p className="mt-2 text-2xl font-semibold text-red-700">{metrics.expiredContracts}</p>
          </Link>

          <Link
            to="/admin/visits"
            className="block rounded-lg border border-slate-200 bg-white p-5 hover:border-slate-300"
          >
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Scheduled / Assigned Visits
            </p>
            <p className="mt-2 text-2xl font-semibold text-slate-900">{metrics.scheduledVisits}</p>
          </Link>

          <Link
            to="/admin/visits"
            className="block rounded-lg border border-slate-200 bg-white p-5 hover:border-slate-300"
          >
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Overdue Visits
            </p>
            <p className="mt-2 text-2xl font-semibold text-red-700">{metrics.overdueVisits}</p>
          </Link>
        </div>
      ) : null}
    </div>
  )
}
