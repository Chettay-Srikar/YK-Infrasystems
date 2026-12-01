import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { useNotifications } from '../../context/NotificationContext'
import { supabase } from '../../lib/supabase'
import { derivePaymentSummary, formatINR } from '../../lib/currency'
import { getCurrentMonthIST } from '../../lib/date'

interface DashboardMetrics {
  totalContracts: number
  activeContracts: number
  expiringContracts: number
  expiredContracts: number
  scheduledVisits: number
  overdueVisits: number
  totalCollections: number
  collectionsThisMonth: number
  outstandingAmount: number
  outstandingInvoiceCount: number
}

export function DashboardPage() {
  const { profile, user, loading: authLoading } = useAuth()
  const { unreadCount } = useNotifications()
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null)
  const [loadingMetrics, setLoadingMetrics] = useState(true)
  const [metricsError, setMetricsError] = useState<string | null>(null)

  const fetchMetrics = useCallback(async () => {
    setLoadingMetrics(true)
    setMetricsError(null)

    const currentMonthIST = getCurrentMonthIST()

    const [contractsRes, visitsRes, paymentsRes, invoicesRes] = await Promise.all([
      supabase.from('v_contracts').select('effective_status'),
      supabase.from('v_visits').select('effective_status'),
      supabase.from('payments').select('invoice_id, amount, paid_on'),
      supabase.from('repair_invoices').select('id, total').eq('status', 'approved'),
    ])

    if (contractsRes.error || visitsRes.error || paymentsRes.error || invoicesRes.error) {
      setMetricsError(
        contractsRes.error?.message ||
          visitsRes.error?.message ||
          paymentsRes.error?.message ||
          invoicesRes.error?.message ||
          'Failed to load summary metrics.'
      )
      setMetrics(null)
    } else {
      const contracts = (contractsRes.data ?? []) as { effective_status: string }[]
      const visits = (visitsRes.data ?? []) as { effective_status: string }[]
      const payments = (paymentsRes.data ?? []) as {
        invoice_id: string | null
        amount: number
        paid_on: string
      }[]
      const approvedInvoices = (invoicesRes.data ?? []) as { id: string; total: number }[]

      const paymentsByInvoice = new Map<string, { amount: number }[]>()
      for (const p of payments) {
        if (!p.invoice_id) continue
        const list = paymentsByInvoice.get(p.invoice_id) ?? []
        list.push(p)
        paymentsByInvoice.set(p.invoice_id, list)
      }

      const totalCollections =
        Math.round(payments.reduce((sum, p) => sum + Number(p.amount ?? 0), 0) * 100) / 100
      const collectionsThisMonth =
        Math.round(
          payments
            .filter((p) => p.paid_on.startsWith(currentMonthIST))
            .reduce((sum, p) => sum + Number(p.amount ?? 0), 0) * 100
        ) / 100
      let outstandingInvoiceCount = 0
      const outstandingAmount =
        Math.round(
          approvedInvoices.reduce((sum, inv) => {
            const { balanceDue } = derivePaymentSummary(
              inv.total,
              paymentsByInvoice.get(inv.id) ?? []
            )
            if (balanceDue > 0) outstandingInvoiceCount += 1
            return sum + balanceDue
          }, 0) * 100
        ) / 100

      setMetrics({
        totalContracts: contracts.length,
        activeContracts: contracts.filter((c) => c.effective_status === 'active').length,
        expiringContracts: contracts.filter((c) => c.effective_status === 'expiring_soon').length,
        expiredContracts: contracts.filter((c) => c.effective_status === 'expired').length,
        scheduledVisits: visits.filter(
          (v) => v.effective_status === 'scheduled' || v.effective_status === 'assigned'
        ).length,
        overdueVisits: visits.filter((v) => v.effective_status === 'overdue').length,
        totalCollections,
        collectionsThisMonth,
        outstandingAmount,
        outstandingInvoiceCount,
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
          Signed in as{' '}
          <span className="font-medium text-slate-900">{profile.full_name || user?.email}</span> (
          <span className="capitalize">{profile.role}</span>)
        </p>
      </div>

      {loadingMetrics ? (
        <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
          Loading summary...
        </div>
      ) : metricsError ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 flex items-center justify-between gap-4">
          <p className="text-sm text-red-700">Failed to load dashboard metrics: {metricsError}</p>
          <button
            type="button"
            onClick={() => void fetchMetrics()}
            className="rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : metrics ? (
        <div className="space-y-6">
          {/* Actionable Reminder Summary Strip */}
          {(metrics.expiringContracts > 0 ||
            metrics.overdueVisits > 0 ||
            metrics.outstandingInvoiceCount > 0 ||
            unreadCount > 0) && (
            <section className="rounded-lg border border-amber-200 bg-amber-50/70 p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-amber-900">
                  Attention Required
                </h3>
                <Link
                  to="/admin/notifications"
                  className="text-xs font-medium text-amber-900 underline"
                >
                  Notification Center ({unreadCount} unread) →
                </Link>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                {metrics.expiringContracts > 0 && (
                  <Link
                    to="/admin/contracts"
                    className="rounded-md border border-amber-300 bg-white px-3 py-1.5 font-medium text-amber-900 hover:bg-amber-50"
                  >
                    {metrics.expiringContracts} AMC{' '}
                    {metrics.expiringContracts === 1 ? 'contract' : 'contracts'} expiring soon
                  </Link>
                )}
                {metrics.overdueVisits > 0 && (
                  <Link
                    to="/admin/visits"
                    className="rounded-md border border-red-300 bg-white px-3 py-1.5 font-medium text-red-800 hover:bg-red-50"
                  >
                    {metrics.overdueVisits} overdue{' '}
                    {metrics.overdueVisits === 1 ? 'visit' : 'visits'}
                  </Link>
                )}
                {metrics.outstandingInvoiceCount > 0 && (
                  <Link
                    to="/admin/payments?tab=outstanding"
                    className="rounded-md border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-800 hover:bg-slate-50"
                  >
                    {metrics.outstandingInvoiceCount} outstanding{' '}
                    {metrics.outstandingInvoiceCount === 1 ? 'invoice' : 'invoices'} requiring
                    payment
                  </Link>
                )}
              </div>
            </section>
          )}

          <section className="space-y-3">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
              AMC & Service Operations
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <Link
                to="/admin/contracts"
                className="block rounded-lg border border-slate-200 bg-white p-5 hover:border-slate-300"
              >
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Total AMC Contracts
                </p>
                <p className="mt-2 text-2xl font-semibold text-slate-900">
                  {metrics.totalContracts}
                </p>
              </Link>

              <Link
                to="/admin/contracts"
                className="block rounded-lg border border-slate-200 bg-white p-5 hover:border-slate-300"
              >
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Active Contracts
                </p>
                <p className="mt-2 text-2xl font-semibold text-emerald-700">
                  {metrics.activeContracts}
                </p>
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
                <p className="mt-2 text-2xl font-semibold text-red-700">
                  {metrics.expiredContracts}
                </p>
              </Link>

              <Link
                to="/admin/visits"
                className="block rounded-lg border border-slate-200 bg-white p-5 hover:border-slate-300"
              >
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Scheduled / Assigned Visits
                </p>
                <p className="mt-2 text-2xl font-semibold text-slate-900">
                  {metrics.scheduledVisits}
                </p>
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
          </section>

          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
                Financial Overview
              </h3>
              <Link
                to="/admin/payments"
                className="text-xs font-medium text-slate-700 hover:text-slate-900 underline"
              >
                Open Financial Dashboard →
              </Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Link
                to="/admin/payments"
                className="block rounded-lg border border-slate-200 bg-white p-5 hover:border-slate-300"
              >
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Total Collections
                </p>
                <p className="mt-2 text-2xl font-semibold text-emerald-700">
                  ₹ {formatINR(metrics.totalCollections)}
                </p>
              </Link>

              <Link
                to="/admin/payments?tab=ledger"
                className="block rounded-lg border border-slate-200 bg-white p-5 hover:border-slate-300"
              >
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Collections This Month
                </p>
                <p className="mt-2 text-2xl font-semibold text-slate-900">
                  ₹ {formatINR(metrics.collectionsThisMonth)}
                </p>
              </Link>

              <Link
                to="/admin/payments?tab=outstanding"
                className="block rounded-lg border border-slate-200 bg-white p-5 hover:border-slate-300"
              >
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Outstanding Receivables
                </p>
                <p className="mt-2 text-2xl font-semibold text-amber-800">
                  ₹ {formatINR(metrics.outstandingAmount)}
                </p>
              </Link>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  )
}
