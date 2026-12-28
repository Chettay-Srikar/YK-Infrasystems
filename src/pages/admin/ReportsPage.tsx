import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { sortCustomersBySerial } from '../../lib/customerSort'
import {
  formatIndianDate,
  getCurrentMonthIST,
  getDateRangePresetIST,
  getTodayIST,
  type DatePreset,
} from '../../lib/date'
import type {
  AmcContractView,
  Customer,
  Generator,
  Payment,
  Profile,
  RepairInvoice,
  VisitView,
} from '../../types/database'
import { ReportFilters } from '../../components/reports/ReportFilters'
import { FinancialReports } from '../../components/reports/FinancialReports'
import { AMCReports } from '../../components/reports/AMCReports'
import { CustomerReports } from '../../components/reports/CustomerReports'
import { GeneratorReports } from '../../components/reports/GeneratorReports'
import { VisitReports } from '../../components/reports/VisitReports'
import { WorkerReports } from '../../components/reports/WorkerReports'
import type { DateRange, ReportsDataset } from '../../components/reports/types'

type ReportCategory = 'financial' | 'amc' | 'customers' | 'generators' | 'visits' | 'workers'

const CATEGORIES: { key: ReportCategory; label: string }[] = [
  { key: 'financial', label: 'Financial' },
  { key: 'amc', label: 'AMC Contracts' },
  { key: 'customers', label: 'Customers' },
  { key: 'generators', label: 'Generators' },
  { key: 'visits', label: 'Service Visits' },
  { key: 'workers', label: 'Workers' },
]

function isValidCategory(val: string | null): val is ReportCategory {
  return CATEGORIES.some((c) => c.key === val)
}

export function ReportsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const initialTab = searchParams.get('tab')
  const [category, setCategory] = useState<ReportCategory>(
    isValidCategory(initialTab) ? initialTab : 'financial'
  )

  const [activePreset, setActivePreset] = useState<DatePreset | 'custom'>('all_time')
  const [dateRange, setDateRange] = useState<DateRange>(() => getDateRangePresetIST('all_time'))

  const [customers, setCustomers] = useState<Customer[]>([])
  const [generators, setGenerators] = useState<Generator[]>([])
  const [contracts, setContracts] = useState<AmcContractView[]>([])
  const [visits, setVisits] = useState<VisitView[]>([])
  const [invoices, setInvoices] = useState<RepairInvoice[]>([])
  const [payments, setPayments] = useState<Payment[]>([])
  const [profiles, setProfiles] = useState<Profile[]>([])

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchAllReportData = useCallback(async () => {
    setLoading(true)
    setError(null)

    // Single parallel fetch with column projections shared across all 6 report categories
    const [custRes, genRes, contractRes, visitRes, invRes, payRes, profRes] = await Promise.all([
      supabase
        .from('customers')
        .select('id, customer_code, name, phone, state, site_location')
        .order('name', { ascending: true }),
      supabase
        .from('generators')
        .select('id, customer_id, manufacturer, model, kva, serial_number, installation_date')
        .order('manufacturer', { ascending: true }),
      supabase
        .from('v_contracts')
        .select(
          'id, contract_no, customer_id, generator_id, start_date, end_date, amount, visits_count, status, effective_status, next_visit_date, created_at'
        )
        .order('end_date', { ascending: true }),
      supabase
        .from('v_visits')
        .select(
          'id, contract_id, visit_no, scheduled_date, worker_id, status, effective_status, started_at, completed_at'
        )
        .order('scheduled_date', { ascending: false }),
      supabase
        .from('repair_invoices')
        .select(
          'id, invoice_no, status, visit_id, contract_id, customer_id, generator_id, labour_charges, additional_charges, materials_total, subtotal, cgst, sgst, igst, total, approved_at, created_at'
        )
        .order('created_at', { ascending: false }),
      supabase
        .from('payments')
        .select('id, customer_id, contract_id, invoice_id, amount, paid_on, method, reference')
        .order('paid_on', { ascending: false }),
      supabase
        .from('profiles')
        .select('id, full_name, phone, role, is_active')
        .order('full_name', { ascending: true }),
    ])

    if (
      custRes.error ||
      genRes.error ||
      contractRes.error ||
      visitRes.error ||
      invRes.error ||
      payRes.error ||
      profRes.error
    ) {
      setError(
        custRes.error?.message ||
          genRes.error?.message ||
          contractRes.error?.message ||
          visitRes.error?.message ||
          invRes.error?.message ||
          payRes.error?.message ||
          profRes.error?.message ||
          'Failed to load report data.'
      )
    } else {
      setCustomers(sortCustomersBySerial((custRes.data ?? []) as Customer[]))
      setGenerators((genRes.data ?? []) as Generator[])
      setContracts((contractRes.data ?? []) as AmcContractView[])
      setVisits((visitRes.data ?? []) as VisitView[])
      setInvoices((invRes.data ?? []) as RepairInvoice[])
      setPayments((payRes.data ?? []) as Payment[])
      setProfiles((profRes.data ?? []) as Profile[])
    }

    setLoading(false)
  }, [])

  useEffect(() => {
    void fetchAllReportData()
  }, [fetchAllReportData])

  const dataset: ReportsDataset = useMemo(() => {
    const customerMap = new Map<string, Customer>()
    for (const c of customers) customerMap.set(c.id, c)

    const generatorMap = new Map<string, Generator>()
    for (const g of generators) generatorMap.set(g.id, g)

    const contractMap = new Map<string, AmcContractView>()
    for (const c of contracts) contractMap.set(c.id, c)

    const profileMap = new Map<string, Profile>()
    for (const p of profiles) profileMap.set(p.id, p)

    const paymentsByInvoice = new Map<string, Payment[]>()
    for (const p of payments) {
      if (!p.invoice_id) continue
      const list = paymentsByInvoice.get(p.invoice_id) ?? []
      list.push(p)
      paymentsByInvoice.set(p.invoice_id, list)
    }

    return {
      customers,
      generators,
      contracts,
      visits,
      invoices,
      payments,
      profiles,
      customerMap,
      generatorMap,
      contractMap,
      profileMap,
      paymentsByInvoice,
      todayIST: getTodayIST(),
      currentMonthIST: getCurrentMonthIST(),
    }
  }, [customers, generators, contracts, visits, invoices, payments, profiles])

  function handleSelectCategory(next: ReportCategory) {
    setCategory(next)
    if (next === 'financial') {
      setSearchParams({}, { replace: true })
    } else {
      setSearchParams({ tab: next }, { replace: true })
    }
  }

  const activeCategoryLabel = CATEGORIES.find((c) => c.key === category)?.label ?? 'Reports'

  return (
    <div className="space-y-5">
      {/* Print-only report header */}
      <div className="hidden print:block border-b-2 border-slate-900 pb-3 mb-4">
        <h1 className="text-xl font-bold text-slate-900">
          YK Infra Systems — {activeCategoryLabel} Report
        </h1>
        <p className="text-xs text-slate-600 mt-1">
          Period:{' '}
          {dateRange.from || dateRange.to
            ? `${dateRange.from ? formatIndianDate(dateRange.from) : 'Start'} to ${
                dateRange.to ? formatIndianDate(dateRange.to) : 'Present'
              }`
            : 'All Time'}{' '}
          · Generated on {formatIndianDate(dataset.todayIST)} (IST)
        </p>
      </div>

      <div className="no-print">
        <h2 className="text-xl font-semibold text-slate-900">Reports & Business Analytics</h2>
        <p className="text-sm text-slate-600">
          Real-time operational and financial analytics across AMC contracts, visits, repairs,
          payments, and workers
        </p>
      </div>

      {/* Report Category Navigation */}
      <div className="no-print border-b border-slate-200 flex flex-wrap gap-1">
        {CATEGORIES.map((c) => (
          <button
            key={c.key}
            type="button"
            onClick={() => handleSelectCategory(c.key)}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 cursor-pointer ${
              category === c.key
                ? 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      {/* Shared Date Range & Print Toolbar */}
      <ReportFilters
        dateRange={dateRange}
        activePreset={activePreset}
        onPresetChange={(preset, range) => {
          setActivePreset(preset)
          setDateRange(range)
        }}
        onDateRangeChange={(range) => {
          setActivePreset('custom')
          setDateRange(range)
        }}
        onPrint={() => window.print()}
        onRefresh={() => void fetchAllReportData()}
        refreshing={loading}
      />

      {loading ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">Loading analytics data...</p>
        </div>
      ) : error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 flex items-center justify-between gap-4">
          <p className="text-sm text-red-700">Failed to load reports: {error}</p>
          <button
            type="button"
            onClick={() => void fetchAllReportData()}
            className="rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : category === 'financial' ? (
        <FinancialReports data={dataset} dateRange={dateRange} />
      ) : category === 'amc' ? (
        <AMCReports data={dataset} dateRange={dateRange} />
      ) : category === 'customers' ? (
        <CustomerReports data={dataset} />
      ) : category === 'generators' ? (
        <GeneratorReports data={dataset} />
      ) : category === 'visits' ? (
        <VisitReports data={dataset} dateRange={dateRange} />
      ) : (
        <WorkerReports data={dataset} dateRange={dateRange} />
      )}
    </div>
  )
}
