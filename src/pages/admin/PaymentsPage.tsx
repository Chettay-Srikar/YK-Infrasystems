import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { sortCustomersBySerial } from '../../lib/customerSort'
import { derivePaymentSummary, formatINR } from '../../lib/currency'
import {
  daysSinceDate,
  getCurrentMonthIST,
  getLastNMonthsIST,
  getTodayIST,
  toISTDateString,
} from '../../lib/date'
import type {
  AmcContractView,
  Customer,
  Generator,
  Payment,
  PaymentStatus,
  Profile,
  RepairInvoice,
} from '../../types/database'
import { StatusBadge } from '../../components/StatusBadge'
import { ConfirmDeleteModal } from '../../components/ConfirmDeleteModal'
import { DeleteActionButton } from '../../components/DeleteActionButton'
import {
  FinancialAnalytics,
  type MethodDistributionItem,
  type MonthlyTrendPoint,
  type RecentPaymentItem,
  type TopCustomerCollection,
} from '../../components/FinancialAnalytics'

type PaymentsTab = 'overview' | 'ledger' | 'outstanding'
type LedgerSortKey = 'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc'
type OutstandingFilter = 'all' | 'unpaid' | 'partially_paid' | 'overdue'

const PAGE_SIZE = 25

function isValidTab(val: string | null): val is PaymentsTab {
  return val === 'overview' || val === 'ledger' || val === 'outstanding'
}

export function PaymentsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const initialTab = searchParams.get('tab')
  const [activeTab, setActiveTab] = useState<PaymentsTab>(
    isValidTab(initialTab) ? initialTab : 'overview'
  )

  const [payments, setPayments] = useState<Payment[]>([])
  const [invoices, setInvoices] = useState<RepairInvoice[]>([])
  const [contracts, setContracts] = useState<AmcContractView[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [generators, setGenerators] = useState<Generator[]>([])
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Ledger filters & pagination
  const [ledgerSearch, setLedgerSearch] = useState('')
  const [ledgerMethod, setLedgerMethod] = useState('')
  const [ledgerCustomer, setLedgerCustomer] = useState('')
  const [ledgerDateFrom, setLedgerDateFrom] = useState('')
  const [ledgerDateTo, setLedgerDateTo] = useState('')
  const [ledgerSort, setLedgerSort] = useState<LedgerSortKey>('date_desc')
  const [ledgerPage, setLedgerPage] = useState(1)

  // Outstanding invoices filters
  const [outFilter, setOutFilter] = useState<OutstandingFilter>('all')
  const [outCustomer, setOutCustomer] = useState('')
  const [outDateFrom, setOutDateFrom] = useState('')
  const [outDateTo, setOutDateTo] = useState('')

  const [restrictedPaymentTarget, setRestrictedPaymentTarget] = useState<Payment | null>(null)
  const paymentRestrictionReason =
    'Recorded payment entries are protected financial ledger records and cannot be deleted to preserve collection analytics, audit integrity, and settled invoice balances.'

  const todayIST = getTodayIST()
  const currentMonthIST = getCurrentMonthIST()

  const fetchData = useCallback(async () => {
    setLoading(true)
    setError(null)

    const [payRes, invRes, contractRes, custRes, genRes, profRes] = await Promise.all([
      supabase
        .from('payments')
        .select(
          'id, customer_id, contract_id, invoice_id, amount, paid_on, method, reference, notes, recorded_by'
        )
        .order('paid_on', { ascending: false }),
      supabase
        .from('repair_invoices')
        .select(
          'id, invoice_no, status, customer_id, generator_id, total, approved_at, created_at'
        )
        .order('created_at', { ascending: false }),
      supabase.from('v_contracts').select('id, contract_no, customer_id, generator_id'),
      supabase.from('customers').select('id, name, customer_code').order('name', { ascending: true }),
      supabase
        .from('generators')
        .select('id, customer_id, manufacturer, model, kva, serial_number'),
      supabase.from('profiles').select('id, full_name, phone, role, is_active'),
    ])

    if (
      payRes.error ||
      invRes.error ||
      contractRes.error ||
      custRes.error ||
      genRes.error ||
      profRes.error
    ) {
      setError(
        payRes.error?.message ||
          invRes.error?.message ||
          contractRes.error?.message ||
          custRes.error?.message ||
          genRes.error?.message ||
          profRes.error?.message ||
          'Failed to load financial data.'
      )
      setPayments([])
      setInvoices([])
    } else {
      setPayments((payRes.data ?? []) as Payment[])
      setInvoices((invRes.data ?? []) as RepairInvoice[])
      setContracts((contractRes.data ?? []) as AmcContractView[])
      setCustomers(sortCustomersBySerial((custRes.data ?? []) as Customer[]))
      setGenerators((genRes.data ?? []) as Generator[])
      setProfiles((profRes.data ?? []) as Profile[])
    }

    setLoading(false)
  }, [])

  useEffect(() => {
    void fetchData()
  }, [fetchData])

  function handleSelectTab(tab: PaymentsTab) {
    setActiveTab(tab)
    if (tab === 'overview') {
      setSearchParams({}, { replace: true })
    } else {
      setSearchParams({ tab }, { replace: true })
    }
  }

  // Lookup maps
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

  const invoiceMap = useMemo(() => {
    const map = new Map<string, RepairInvoice>()
    for (const inv of invoices) map.set(inv.id, inv)
    return map
  }, [invoices])

  const contractMap = useMemo(() => {
    const map = new Map<string, AmcContractView>()
    for (const c of contracts) map.set(c.id, c)
    return map
  }, [contracts])

  const profileMap = useMemo(() => {
    const map = new Map<string, Profile>()
    for (const p of profiles) map.set(p.id, p)
    return map
  }, [profiles])

  // Group payments by invoice_id
  const paymentsByInvoice = useMemo(() => {
    const map = new Map<string, Payment[]>()
    for (const p of payments) {
      if (!p.invoice_id) continue
      const list = map.get(p.invoice_id) ?? []
      list.push(p)
      map.set(p.invoice_id, list)
    }
    return map
  }, [payments])

  // Approved invoices enriched with payment status & overdue (>30d) flag
  const approvedInvoicesEnriched = useMemo(() => {
    return invoices
      .filter((inv) => inv.status === 'approved')
      .map((inv) => {
        const invPayments = paymentsByInvoice.get(inv.id) ?? []
        const { amountPaid, balanceDue, paymentStatus } = derivePaymentSummary(
          inv.total,
          invPayments
        )
        const invoiceDate = toISTDateString(inv.approved_at || inv.created_at)
        const ageDays = daysSinceDate(invoiceDate, todayIST)
        const isOverdue30 = balanceDue > 0 && ageDays > 30
        return {
          ...inv,
          invoiceDate,
          ageDays,
          isOverdue30,
          amountPaid,
          balanceDue,
          paymentStatus,
        }
      })
  }, [invoices, paymentsByInvoice, todayIST])

  // Financial Dashboard Metrics (100% real Supabase records)
  const metrics = useMemo(() => {
    const totalCollections =
      Math.round(payments.reduce((sum, p) => sum + Number(p.amount ?? 0), 0) * 100) / 100
    const collectionsToday =
      Math.round(
        payments
          .filter((p) => p.paid_on === todayIST)
          .reduce((sum, p) => sum + Number(p.amount ?? 0), 0) * 100
      ) / 100
    const collectionsThisMonth =
      Math.round(
        payments
          .filter((p) => p.paid_on.startsWith(currentMonthIST))
          .reduce((sum, p) => sum + Number(p.amount ?? 0), 0) * 100
      ) / 100

    const totalInvoiced =
      Math.round(approvedInvoicesEnriched.reduce((sum, inv) => sum + Number(inv.total ?? 0), 0) * 100) /
      100
    const invoiceCollected =
      Math.round(approvedInvoicesEnriched.reduce((sum, inv) => sum + inv.amountPaid, 0) * 100) / 100
    const outstandingAmount =
      Math.round(approvedInvoicesEnriched.reduce((sum, inv) => sum + inv.balanceDue, 0) * 100) / 100

    const paidInvoicesCount = approvedInvoicesEnriched.filter(
      (inv) => inv.paymentStatus === 'paid'
    ).length
    const partiallyPaidCount = approvedInvoicesEnriched.filter(
      (inv) => inv.paymentStatus === 'partially_paid'
    ).length
    const unpaidInvoicesCount = approvedInvoicesEnriched.filter(
      (inv) => inv.paymentStatus === 'unpaid'
    ).length

    return {
      totalCollections,
      collectionsToday,
      collectionsThisMonth,
      totalInvoiced,
      invoiceCollected,
      outstandingAmount,
      paidInvoicesCount,
      partiallyPaidCount,
      unpaidInvoicesCount,
    }
  }, [payments, approvedInvoicesEnriched, todayIST, currentMonthIST])

  // Analytics datasets
  const analyticsData = useMemo(() => {
    // 1. Monthly Collection Trend (last 6 months IST)
    const last6Months = getLastNMonthsIST(6)
    const monthTotals = new Map<string, { total: number; count: number }>()
    for (const m of last6Months) monthTotals.set(m, { total: 0, count: 0 })
    for (const p of payments) {
      const m = p.paid_on.slice(0, 7)
      const entry = monthTotals.get(m)
      if (entry) {
        entry.total = Math.round((entry.total + Number(p.amount ?? 0)) * 100) / 100
        entry.count += 1
      }
    }
    const monthlyTrend: MonthlyTrendPoint[] = last6Months.map((month) => ({
      month,
      total: monthTotals.get(month)?.total ?? 0,
      count: monthTotals.get(month)?.count ?? 0,
    }))

    // 2. Payment Method Distribution
    const methodTotals = new Map<string, { total: number; count: number }>()
    for (const p of payments) {
      const label = p.method?.trim() || 'Unspecified'
      const prev = methodTotals.get(label) ?? { total: 0, count: 0 }
      prev.total = Math.round((prev.total + Number(p.amount ?? 0)) * 100) / 100
      prev.count += 1
      methodTotals.set(label, prev)
    }
    const methodDistribution: MethodDistributionItem[] = Array.from(methodTotals.entries())
      .map(([method, data]) => ({
        method,
        total: data.total,
        count: data.count,
        sharePct:
          metrics.totalCollections > 0
            ? Math.round((data.total / metrics.totalCollections) * 100)
            : 0,
      }))
      .sort((a, b) => b.total - a.total)

    // 3. Top Customers by Collections
    const custTotals = new Map<string, { total: number; count: number }>()
    for (const p of payments) {
      const prev = custTotals.get(p.customer_id) ?? { total: 0, count: 0 }
      prev.total = Math.round((prev.total + Number(p.amount ?? 0)) * 100) / 100
      prev.count += 1
      custTotals.set(p.customer_id, prev)
    }
    const topCustomers: TopCustomerCollection[] = Array.from(custTotals.entries())
      .map(([customerId, data]) => ({
        customerId,
        customerName: customerMap.get(customerId)?.name || 'Unknown Customer',
        total: data.total,
        count: data.count,
      }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 5)

    // 4. Recent Payment Activity (latest 5)
    const recentPayments: RecentPaymentItem[] = payments.slice(0, 5).map((p) => {
      const inv = p.invoice_id ? invoiceMap.get(p.invoice_id) : undefined
      const contract = p.contract_id ? contractMap.get(p.contract_id) : undefined
      return {
        id: p.id,
        paidOn: p.paid_on,
        amount: Number(p.amount ?? 0),
        method: p.method,
        reference: p.reference,
        customerId: p.customer_id,
        customerName: customerMap.get(p.customer_id)?.name || 'Customer',
        invoiceId: p.invoice_id,
        invoiceNo: inv?.invoice_no ?? null,
        contractId: p.contract_id,
        contractNo: contract?.contract_no ?? null,
      }
    })

    return { monthlyTrend, methodDistribution, topCustomers, recentPayments }
  }, [payments, metrics.totalCollections, customerMap, invoiceMap, contractMap])

  // Distinct payment modes actually present in database
  const distinctPaymentModes = useMemo(() => {
    const set = new Set<string>()
    for (const p of payments) {
      const label = p.method?.trim()
      if (label) set.add(label)
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }, [payments])

  // Filtered & sorted Payments Ledger
  const filteredLedger = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase()

    const list = payments.filter((p) => {
      if (ledgerMethod === '__unspecified__' && p.method?.trim()) return false
      if (ledgerMethod && ledgerMethod !== '__unspecified__' && (p.method?.trim() ?? '') !== ledgerMethod) {
        return false
      }
      if (ledgerCustomer && p.customer_id !== ledgerCustomer) return false
      if (ledgerDateFrom && p.paid_on < ledgerDateFrom) return false
      if (ledgerDateTo && p.paid_on > ledgerDateTo) return false

      if (q) {
        const cust = customerMap.get(p.customer_id)
        const inv = p.invoice_id ? invoiceMap.get(p.invoice_id) : undefined
        const contract = p.contract_id ? contractMap.get(p.contract_id) : undefined
        const genId = inv?.generator_id || contract?.generator_id || null
        const gen = genId ? generatorMap.get(genId) : undefined
        const fields = [
          cust?.name,
          cust?.customer_code,
          inv?.invoice_no,
          contract?.contract_no,
          p.reference,
          p.method,
          p.notes,
          gen?.manufacturer,
          gen?.model,
          gen?.serial_number,
        ]
        if (!fields.some((f) => f && f.toLowerCase().includes(q))) return false
      }

      return true
    })

    return [...list].sort((a, b) => {
      switch (ledgerSort) {
        case 'date_asc':
          return a.paid_on.localeCompare(b.paid_on)
        case 'amount_desc':
          return Number(b.amount) - Number(a.amount)
        case 'amount_asc':
          return Number(a.amount) - Number(b.amount)
        case 'date_desc':
        default:
          return b.paid_on.localeCompare(a.paid_on)
      }
    })
  }, [
    payments,
    ledgerSearch,
    ledgerMethod,
    ledgerCustomer,
    ledgerDateFrom,
    ledgerDateTo,
    ledgerSort,
    customerMap,
    invoiceMap,
    contractMap,
    generatorMap,
  ])

  const totalLedgerPages = Math.max(1, Math.ceil(filteredLedger.length / PAGE_SIZE))
  const safeLedgerPage = Math.min(ledgerPage, totalLedgerPages)
  const pagedLedger = useMemo(() => {
    const start = (safeLedgerPage - 1) * PAGE_SIZE
    return filteredLedger.slice(start, start + PAGE_SIZE)
  }, [filteredLedger, safeLedgerPage])

  // Outstanding invoices list (approved invoices with balanceDue > 0)
  const outstandingAll = useMemo(
    () => approvedInvoicesEnriched.filter((inv) => inv.balanceDue > 0),
    [approvedInvoicesEnriched]
  )

  const filteredOutstanding = useMemo(() => {
    return outstandingAll.filter((inv) => {
      if (outFilter === 'unpaid' && inv.paymentStatus !== 'unpaid') return false
      if (outFilter === 'partially_paid' && inv.paymentStatus !== 'partially_paid') return false
      if (outFilter === 'overdue' && !inv.isOverdue30) return false
      if (outCustomer && inv.customer_id !== outCustomer) return false
      if (outDateFrom && inv.invoiceDate < outDateFrom) return false
      if (outDateTo && inv.invoiceDate > outDateTo) return false
      return true
    })
  }, [outstandingAll, outFilter, outCustomer, outDateFrom, outDateTo])

  const hasLedgerFilters = Boolean(
    ledgerSearch || ledgerMethod || ledgerCustomer || ledgerDateFrom || ledgerDateTo
  )
  const hasOutFilters = Boolean(outFilter !== 'all' || outCustomer || outDateFrom || outDateTo)

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Payments & Financial Dashboard</h2>
          <p className="text-sm text-slate-600">
            Centralized collections ledger, analytics, and outstanding repair invoice balances
          </p>
        </div>
        <Link
          to="/admin/repair-invoices"
          className="inline-flex items-center justify-center rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 self-start sm:self-auto"
        >
          Go to Repair Invoices
        </Link>
      </div>

      {/* Tabs */}
      <div className="border-b border-slate-200 flex flex-wrap gap-1">
        <button
          type="button"
          onClick={() => handleSelectTab('overview')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 cursor-pointer ${
            activeTab === 'overview'
              ? 'border-slate-900 text-slate-900'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          Financial Dashboard
        </button>
        <button
          type="button"
          onClick={() => handleSelectTab('ledger')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 cursor-pointer ${
            activeTab === 'ledger'
              ? 'border-slate-900 text-slate-900'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          Payments Ledger ({payments.length})
        </button>
        <button
          type="button"
          onClick={() => handleSelectTab('outstanding')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 cursor-pointer ${
            activeTab === 'outstanding'
              ? 'border-slate-900 text-slate-900'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          Outstanding Invoices ({outstandingAll.length})
        </button>
      </div>

      {loading ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">Loading financial data...</p>
        </div>
      ) : error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 flex items-center justify-between gap-4">
          <p className="text-sm text-red-700">Failed to load payments data: {error}</p>
          <button
            type="button"
            onClick={() => void fetchData()}
            className="rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : activeTab === 'overview' ? (
        /* TAB 1: FINANCIAL DASHBOARD & ANALYTICS */
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Total Collections
              </p>
              <p className="mt-2 text-2xl font-semibold text-emerald-700">
                ₹ {formatINR(metrics.totalCollections)}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Across {payments.length} recorded {payments.length === 1 ? 'payment' : 'payments'}
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Collections Today
              </p>
              <p className="mt-2 text-2xl font-semibold text-slate-900">
                ₹ {formatINR(metrics.collectionsToday)}
              </p>
              <p className="mt-1 text-xs text-slate-500">IST date: {todayIST}</p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Collections This Month
              </p>
              <p className="mt-2 text-2xl font-semibold text-slate-900">
                ₹ {formatINR(metrics.collectionsThisMonth)}
              </p>
              <p className="mt-1 text-xs text-slate-500">Month: {currentMonthIST}</p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Total Invoiced (Approved)
              </p>
              <p className="mt-2 text-2xl font-semibold text-slate-900">
                ₹ {formatINR(metrics.totalInvoiced)}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {approvedInvoicesEnriched.length} approved repair{' '}
                {approvedInvoicesEnriched.length === 1 ? 'invoice' : 'invoices'}
              </p>
            </div>

            <button
              type="button"
              onClick={() => handleSelectTab('outstanding')}
              className="text-left rounded-lg border border-slate-200 bg-white p-5 hover:border-slate-300 cursor-pointer"
            >
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Outstanding Amount
              </p>
              <p className="mt-2 text-2xl font-semibold text-amber-800">
                ₹ {formatINR(metrics.outstandingAmount)}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {outstandingAll.length} invoices with balance due →
              </p>
            </button>

            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Paid Invoices
              </p>
              <p className="mt-2 text-2xl font-semibold text-emerald-700">
                {metrics.paidInvoicesCount}
              </p>
              <p className="mt-1 text-xs text-slate-500">Fully settled</p>
            </div>

            <button
              type="button"
              onClick={() => {
                setOutFilter('partially_paid')
                handleSelectTab('outstanding')
              }}
              className="text-left rounded-lg border border-slate-200 bg-white p-5 hover:border-slate-300 cursor-pointer"
            >
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Partially Paid Invoices
              </p>
              <p className="mt-2 text-2xl font-semibold text-amber-700">
                {metrics.partiallyPaidCount}
              </p>
              <p className="mt-1 text-xs text-slate-500">Balance remaining →</p>
            </button>

            <button
              type="button"
              onClick={() => {
                setOutFilter('unpaid')
                handleSelectTab('outstanding')
              }}
              className="text-left rounded-lg border border-slate-200 bg-white p-5 hover:border-slate-300 cursor-pointer"
            >
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Unpaid Invoices
              </p>
              <p className="mt-2 text-2xl font-semibold text-red-700">
                {metrics.unpaidInvoicesCount}
              </p>
              <p className="mt-1 text-xs text-slate-500">No payments recorded →</p>
            </button>
          </div>

          <FinancialAnalytics
            monthlyTrend={analyticsData.monthlyTrend}
            methodDistribution={analyticsData.methodDistribution}
            totalInvoiced={metrics.totalInvoiced}
            invoiceCollected={metrics.invoiceCollected}
            outstandingAmount={metrics.outstandingAmount}
            topCustomers={analyticsData.topCustomers}
            recentPayments={analyticsData.recentPayments}
          />
        </div>
      ) : activeTab === 'ledger' ? (
        /* TAB 2: GLOBAL PAYMENTS LEDGER */
        <div className="space-y-4">
          <div className="rounded-md border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
            This ledger displays all real payment records from Supabase. To record a new invoice
            payment, open the approved invoice under{' '}
            <Link to="/admin/repair-invoices" className="underline font-medium text-slate-800">
              Repair Invoices
            </Link>
            .
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input
                type="search"
                value={ledgerSearch}
                onChange={(e) => {
                  setLedgerSearch(e.target.value)
                  setLedgerPage(1)
                }}
                placeholder="Search customer, invoice, ref, generator..."
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
              />

              <select
                value={ledgerMethod}
                onChange={(e) => {
                  setLedgerMethod(e.target.value)
                  setLedgerPage(1)
                }}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
              >
                <option value="">All Payment Modes</option>
                {distinctPaymentModes.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
                {payments.some((p) => !p.method?.trim()) && (
                  <option value="__unspecified__">Unspecified</option>
                )}
              </select>

              <select
                value={ledgerCustomer}
                onChange={(e) => {
                  setLedgerCustomer(e.target.value)
                  setLedgerPage(1)
                }}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
              >
                <option value="">All Customers</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>

              <select
                value={ledgerSort}
                onChange={(e) => setLedgerSort(e.target.value as LedgerSortKey)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
              >
                <option value="date_desc">Payment Date (Newest)</option>
                <option value="date_asc">Payment Date (Oldest)</option>
                <option value="amount_desc">Amount (High-Low)</option>
                <option value="amount_asc">Amount (Low-High)</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <label htmlFor="pay_from">Paid from:</label>
                <input
                  id="pay_from"
                  type="date"
                  value={ledgerDateFrom}
                  onChange={(e) => {
                    setLedgerDateFrom(e.target.value)
                    setLedgerPage(1)
                  }}
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <label htmlFor="pay_to">to:</label>
                <input
                  id="pay_to"
                  type="date"
                  value={ledgerDateTo}
                  onChange={(e) => {
                    setLedgerDateTo(e.target.value)
                    setLedgerPage(1)
                  }}
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                />
              </div>

              {hasLedgerFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setLedgerSearch('')
                    setLedgerMethod('')
                    setLedgerCustomer('')
                    setLedgerDateFrom('')
                    setLedgerDateTo('')
                    setLedgerPage(1)
                  }}
                  className="ml-auto text-xs font-medium text-slate-600 hover:text-slate-900 underline cursor-pointer"
                >
                  Clear filters
                </button>
              )}
            </div>
          </div>

          {payments.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
              <p className="text-sm text-slate-600">No payments have been recorded yet.</p>
            </div>
          ) : filteredLedger.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
              <p className="text-sm text-slate-600">No payments match the selected filters.</p>
            </div>
          ) : (
            <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-sm">
                  <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Payment Date</th>
                      <th className="px-4 py-3">Reference</th>
                      <th className="px-4 py-3">Customer</th>
                      <th className="px-4 py-3">Invoice / Contract</th>
                      <th className="px-4 py-3">Generator</th>
                      <th className="px-4 py-3">Mode</th>
                      <th className="px-4 py-3 text-right">Amount (INR)</th>
                      <th className="px-4 py-3">Recorded By</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {pagedLedger.map((p) => {
                      const cust = customerMap.get(p.customer_id)
                      const inv = p.invoice_id ? invoiceMap.get(p.invoice_id) : undefined
                      const contract = p.contract_id ? contractMap.get(p.contract_id) : undefined
                      const genId = inv?.generator_id || contract?.generator_id || null
                      const gen = genId ? generatorMap.get(genId) : undefined
                      const recorder = p.recorded_by ? profileMap.get(p.recorded_by) : undefined

                      return (
                        <tr key={p.id} className="hover:bg-slate-50">
                          <td className="px-4 py-3 text-slate-900 whitespace-nowrap">
                            {p.paid_on}
                          </td>
                          <td className="px-4 py-3 text-slate-700">{p.reference || '—'}</td>
                          <td className="px-4 py-3 font-medium text-slate-900">
                            {cust ? (
                              <Link to={`/admin/customers/${cust.id}`} className="hover:underline">
                                {cust.name}
                              </Link>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                            {inv ? (
                              <Link
                                to={`/admin/repair-invoices/${inv.id}`}
                                className="underline decoration-slate-300 hover:decoration-slate-900"
                              >
                                {inv.invoice_no || 'Repair Invoice'}
                              </Link>
                            ) : contract ? (
                              <Link
                                to={`/admin/contracts/${contract.id}`}
                                className="underline decoration-slate-300 hover:decoration-slate-900"
                              >
                                {contract.contract_no}
                              </Link>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="px-4 py-3 text-slate-700">
                            {gen
                              ? [gen.manufacturer, gen.model, gen.kva ? `${gen.kva} kVA` : null]
                                  .filter(Boolean)
                                  .join(' · ') || '—'
                              : '—'}
                          </td>
                          <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                            {p.method || '—'}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-emerald-700 whitespace-nowrap">
                            ₹ {formatINR(p.amount)}
                          </td>
                          <td className="px-4 py-3 text-slate-600">
                            {recorder?.full_name || '—'}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap space-x-3">
                            {inv && (
                              <Link
                                to={`/admin/repair-invoices/${inv.id}`}
                                className="text-slate-700 hover:text-slate-900 font-medium"
                              >
                                Invoice
                              </Link>
                            )}
                            {cust && (
                              <Link
                                to={`/admin/customers/${cust.id}`}
                                className="text-slate-700 hover:text-slate-900 font-medium"
                              >
                                Customer
                              </Link>
                            )}
                            <DeleteActionButton
                              recordLabel={`Payment ₹${formatINR(p.amount)}`}
                              restrictedReason={paymentRestrictionReason}
                              onClick={() => setRestrictedPaymentTarget(p)}
                            />
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              {totalLedgerPages > 1 && (
                <div className="border-t border-slate-200 px-4 py-3 flex items-center justify-between text-xs text-slate-600">
                  <span>
                    Showing {(safeLedgerPage - 1) * PAGE_SIZE + 1}–
                    {Math.min(safeLedgerPage * PAGE_SIZE, filteredLedger.length)} of{' '}
                    {filteredLedger.length} payments
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={safeLedgerPage <= 1}
                      onClick={() => setLedgerPage((p) => Math.max(1, p - 1))}
                      className="rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                    >
                      Previous
                    </button>
                    <span>
                      Page {safeLedgerPage} / {totalLedgerPages}
                    </span>
                    <button
                      type="button"
                      disabled={safeLedgerPage >= totalLedgerPages}
                      onClick={() => setLedgerPage((p) => Math.min(totalLedgerPages, p + 1))}
                      className="rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        /* TAB 3: OUTSTANDING INVOICES */
        <div className="space-y-4">
          <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { key: 'all', label: `All Outstanding (${outstandingAll.length})` },
                  {
                    key: 'unpaid',
                    label: `Unpaid (${outstandingAll.filter((i) => i.paymentStatus === 'unpaid').length})`,
                  },
                  {
                    key: 'partially_paid',
                    label: `Partially Paid (${outstandingAll.filter((i) => i.paymentStatus === 'partially_paid').length})`,
                  },
                  {
                    key: 'overdue',
                    label: `Overdue > 30d (${outstandingAll.filter((i) => i.isOverdue30).length})`,
                  },
                ] as { key: OutstandingFilter; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setOutFilter(opt.key)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium border cursor-pointer ${
                    outFilter === opt.key
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <select
                value={outCustomer}
                onChange={(e) => setOutCustomer(e.target.value)}
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
              >
                <option value="">All Customers</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>

              <div className="flex items-center gap-2 text-xs text-slate-600">
                <label htmlFor="out_from">Invoice date from:</label>
                <input
                  id="out_from"
                  type="date"
                  value={outDateFrom}
                  onChange={(e) => setOutDateFrom(e.target.value)}
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-2 text-xs text-slate-600">
                <label htmlFor="out_to">to:</label>
                <input
                  id="out_to"
                  type="date"
                  value={outDateTo}
                  onChange={(e) => setOutDateTo(e.target.value)}
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                />
              </div>

              {hasOutFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setOutFilter('all')
                    setOutCustomer('')
                    setOutDateFrom('')
                    setOutDateTo('')
                  }}
                  className="ml-auto text-xs font-medium text-slate-600 hover:text-slate-900 underline cursor-pointer"
                >
                  Clear filters
                </button>
              )}
            </div>

            <p className="text-[11px] text-slate-500">
              Note: Because <code className="font-mono">repair_invoices</code> does not have a
              dedicated <code className="font-mono">due_date</code> column, &ldquo;Overdue &gt;
              30d&rdquo; identifies approved invoices with an unpaid balance more than 30 days after
              approval.
            </p>
          </div>

          {outstandingAll.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
              <p className="text-sm text-slate-600">
                All approved repair invoices are fully paid — no outstanding balances.
              </p>
            </div>
          ) : filteredOutstanding.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
              <p className="text-sm text-slate-600">
                No outstanding invoices match the selected filters.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Invoice No</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Generator</th>
                    <th className="px-4 py-3">Invoice Date</th>
                    <th className="px-4 py-3 text-right">Invoice Total</th>
                    <th className="px-4 py-3 text-right">Amount Paid</th>
                    <th className="px-4 py-3 text-right">Balance Due</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredOutstanding.map((inv) => {
                    const cust = customerMap.get(inv.customer_id)
                    const gen = inv.generator_id ? generatorMap.get(inv.generator_id) : undefined
                    const paymentBadgeStatus: PaymentStatus = inv.paymentStatus

                    return (
                      <tr key={inv.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">
                          <Link
                            to={`/admin/repair-invoices/${inv.id}`}
                            className="underline decoration-slate-300 hover:decoration-slate-900"
                          >
                            {inv.invoice_no || 'Invoice'}
                          </Link>
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {cust ? (
                            <Link to={`/admin/customers/${cust.id}`} className="hover:underline">
                              {cust.name}
                            </Link>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {gen
                            ? [gen.manufacturer, gen.model, gen.kva ? `${gen.kva} kVA` : null]
                                .filter(Boolean)
                                .join(' · ') || '—'
                            : '—'}
                        </td>
                        <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                          {inv.invoiceDate}
                          {inv.isOverdue30 && (
                            <span className="ml-1.5 inline-flex items-center rounded border border-red-200 bg-red-50 px-1.5 py-0.5 text-[10px] font-medium text-red-700">
                              {inv.ageDays}d
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right text-slate-900 whitespace-nowrap">
                          ₹ {formatINR(inv.total)}
                        </td>
                        <td className="px-4 py-3 text-right text-emerald-700 whitespace-nowrap">
                          ₹ {formatINR(inv.amountPaid)}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-amber-900 whitespace-nowrap">
                          ₹ {formatINR(inv.balanceDue)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex flex-col gap-1 items-start">
                            <StatusBadge status={inv.status} />
                            <StatusBadge status={paymentBadgeStatus} />
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap space-x-3">
                          <Link
                            to={`/admin/repair-invoices/${inv.id}`}
                            className="text-emerald-700 hover:text-emerald-900 font-semibold"
                          >
                            Record Payment
                          </Link>
                          <Link
                            to={`/admin/repair-invoices/${inv.id}`}
                            className="text-slate-700 hover:text-slate-900 font-medium"
                          >
                            View
                          </Link>
                          {cust && (
                            <Link
                              to={`/admin/customers/${cust.id}`}
                              className="text-slate-700 hover:text-slate-900 font-medium"
                            >
                              Customer
                            </Link>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <ConfirmDeleteModal
        open={Boolean(restrictedPaymentTarget)}
        recordName={
          restrictedPaymentTarget
            ? `Payment (₹ ${formatINR(restrictedPaymentTarget.amount)})`
            : 'Payment'
        }
        recordDetails={
          restrictedPaymentTarget
            ? `Paid on: ${restrictedPaymentTarget.paid_on} · Reference: ${restrictedPaymentTarget.reference || '—'}`
            : null
        }
        restrictedReason={paymentRestrictionReason}
        onCancel={() => setRestrictedPaymentTarget(null)}
        onConfirm={() => setRestrictedPaymentTarget(null)}
      />
    </div>
  )
}
