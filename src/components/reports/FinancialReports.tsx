import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { derivePaymentSummary, formatINR } from '../../lib/currency'
import { exportToCSV } from '../../lib/csv'
import {
  daysSinceDate,
  formatIndianDate,
  formatMonthLabel,
  getLastNMonthsIST,
  toISTDateString,
} from '../../lib/date'
import type { InvoiceStatus } from '../../types/database'
import { StatusBadge, formatStatusLabel } from '../StatusBadge'
import type { DateRange, ReportsDataset } from './types'

interface FinancialReportsProps {
  data: ReportsDataset
  dateRange: DateRange
}

type FinancialSubTab = 'collections' | 'repair_revenue' | 'receivables'
const PAGE_SIZE = 20
const INVOICE_STATUSES: InvoiceStatus[] = ['draft', 'submitted', 'approved', 'rejected']

function inRange(dateStr: string, range: DateRange): boolean {
  if (range.from && dateStr < range.from) return false
  if (range.to && dateStr > range.to) return false
  return true
}

export function FinancialReports({ data, dateRange }: FinancialReportsProps) {
  const [subTab, setSubTab] = useState<FinancialSubTab>('collections')

  // Repair revenue sub-tab filters
  const [invStatusFilter, setInvStatusFilter] = useState('')
  const [invCustomerFilter, setInvCustomerFilter] = useState('')
  const [invGeneratorFilter, setInvGeneratorFilter] = useState('')
  const [invPage, setInvPage] = useState(1)

  // Receivables sub-tab filters
  const [recCustomerFilter, setRecCustomerFilter] = useState('')
  const [recBucketFilter, setRecBucketFilter] = useState('')

  const enrichedInvoices = useMemo(() => {
    return data.invoices.map((inv) => {
      const invDate = toISTDateString(inv.approved_at || inv.created_at)
      const invPayments = data.paymentsByInvoice.get(inv.id) ?? []
      const { amountPaid, balanceDue, paymentStatus } = derivePaymentSummary(inv.total, invPayments)
      const ageDays = daysSinceDate(invDate, data.todayIST)
      const gstTotal =
        Math.round((Number(inv.cgst) + Number(inv.sgst) + Number(inv.igst)) * 100) / 100
      return {
        ...inv,
        invDate,
        amountPaid,
        balanceDue,
        paymentStatus,
        ageDays,
        gstTotal,
      }
    })
  }, [data.invoices, data.paymentsByInvoice, data.todayIST])

  // === A. Revenue & Collections Report ===
  const collectionsReport = useMemo(() => {
    const periodPayments = data.payments.filter((p) => inRange(p.paid_on, dateRange))
    const totalCollectedAll =
      Math.round(data.payments.reduce((s, p) => s + Number(p.amount ?? 0), 0) * 100) / 100
    const collectedThisMonth =
      Math.round(
        data.payments
          .filter((p) => p.paid_on.startsWith(data.currentMonthIST))
          .reduce((s, p) => s + Number(p.amount ?? 0), 0) * 100
      ) / 100
    const collectedInPeriod =
      Math.round(periodPayments.reduce((s, p) => s + Number(p.amount ?? 0), 0) * 100) / 100

    const approvedInvoices = enrichedInvoices.filter((inv) => inv.status === 'approved')
    const approvedInPeriod = approvedInvoices.filter((inv) => inRange(inv.invDate, dateRange))

    const totalApprovedInvoiced =
      Math.round(approvedInvoices.reduce((s, i) => s + Number(i.total ?? 0), 0) * 100) / 100
    const approvedInvoicedInPeriod =
      Math.round(approvedInPeriod.reduce((s, i) => s + Number(i.total ?? 0), 0) * 100) / 100
    const outstandingReceivables =
      Math.round(approvedInvoices.reduce((s, i) => s + i.balanceDue, 0) * 100) / 100

    const paidCount = approvedInvoices.filter((i) => i.paymentStatus === 'paid').length
    const partialCount = approvedInvoices.filter((i) => i.paymentStatus === 'partially_paid').length
    const unpaidCount = approvedInvoices.filter((i) => i.paymentStatus === 'unpaid').length

    // Last 6 months trend: Collections vs Approved Repair Revenue
    const months = getLastNMonthsIST(6)
    const monthlySeries = months.map((m) => {
      const col =
        Math.round(
          data.payments
            .filter((p) => p.paid_on.startsWith(m))
            .reduce((s, p) => s + Number(p.amount ?? 0), 0) * 100
        ) / 100
      const rev =
        Math.round(
          approvedInvoices
            .filter((i) => i.invDate.startsWith(m))
            .reduce((s, i) => s + Number(i.total ?? 0), 0) * 100
        ) / 100
      return { month: m, collections: col, invoiced: rev }
    })

    // Payment method distribution for selected period
    const methodMap = new Map<string, { total: number; count: number }>()
    for (const p of periodPayments) {
      const label = p.method?.trim() || 'Unspecified'
      const prev = methodMap.get(label) ?? { total: 0, count: 0 }
      prev.total = Math.round((prev.total + Number(p.amount ?? 0)) * 100) / 100
      prev.count += 1
      methodMap.set(label, prev)
    }
    const methods = Array.from(methodMap.entries())
      .map(([method, v]) => ({
        method,
        total: v.total,
        count: v.count,
        sharePct: collectedInPeriod > 0 ? Math.round((v.total / collectedInPeriod) * 100) : 0,
      }))
      .sort((a, b) => b.total - a.total)

    return {
      totalCollectedAll,
      collectedThisMonth,
      collectedInPeriod,
      periodPaymentsCount: periodPayments.length,
      totalApprovedInvoiced,
      approvedInvoicedInPeriod,
      outstandingReceivables,
      paidCount,
      partialCount,
      unpaidCount,
      monthlySeries,
      methods,
    }
  }, [data.payments, data.currentMonthIST, enrichedInvoices, dateRange])

  // === B. Repair Revenue Report ===
  const filteredRepairInvoices = useMemo(() => {
    return enrichedInvoices.filter((inv) => {
      if (!inRange(inv.invDate, dateRange)) return false
      if (invStatusFilter && inv.status !== invStatusFilter) return false
      if (invCustomerFilter && inv.customer_id !== invCustomerFilter) return false
      if (invGeneratorFilter && inv.generator_id !== invGeneratorFilter) return false
      return true
    })
  }, [enrichedInvoices, dateRange, invStatusFilter, invCustomerFilter, invGeneratorFilter])

  const repairStats = useMemo(() => {
    // Only approved invoices contribute to billed financial revenue totals
    const approved = filteredRepairInvoices.filter((i) => i.status === 'approved')
    const sum = (fn: (i: (typeof approved)[number]) => number) =>
      Math.round(approved.reduce((acc, i) => acc + fn(i), 0) * 100) / 100

    const totalRevenue = sum((i) => Number(i.total))
    const avgInvoice = approved.length > 0 ? Math.round((totalRevenue / approved.length) * 100) / 100 : 0
    return {
      totalCount: filteredRepairInvoices.length,
      approvedCount: approved.length,
      totalRevenue,
      avgInvoice,
      materialsTotal: sum((i) => Number(i.materials_total)),
      labourTotal: sum((i) => Number(i.labour_charges)),
      additionalTotal: sum((i) => Number(i.additional_charges)),
      cgstTotal: sum((i) => Number(i.cgst)),
      sgstTotal: sum((i) => Number(i.sgst)),
      igstTotal: sum((i) => Number(i.igst)),
      gstTotal: sum((i) => i.gstTotal),
    }
  }, [filteredRepairInvoices])

  const repairTotalPages = Math.max(1, Math.ceil(filteredRepairInvoices.length / PAGE_SIZE))
  const safeInvPage = Math.min(invPage, repairTotalPages)
  const pagedRepairInvoices = filteredRepairInvoices.slice(
    (safeInvPage - 1) * PAGE_SIZE,
    safeInvPage * PAGE_SIZE
  )

  // === C. Outstanding Receivables Report (Approved Only) ===
  const receivablesData = useMemo(() => {
    const outstanding = enrichedInvoices.filter(
      (i) => i.status === 'approved' && i.balanceDue > 0 && inRange(i.invDate, dateRange)
    )

    const getBucket = (days: number): '0-30' | '31-60' | '61-90' | '90+' => {
      if (days <= 30) return '0-30'
      if (days <= 60) return '31-60'
      if (days <= 90) return '61-90'
      return '90+'
    }

    const buckets = {
      '0-30': { label: '0–30 Days', count: 0, amount: 0 },
      '31-60': { label: '31–60 Days', count: 0, amount: 0 },
      '61-90': { label: '61–90 Days', count: 0, amount: 0 },
      '90+': { label: 'Above 90 Days', count: 0, amount: 0 },
    }

    const byCustomer = new Map<
      string,
      { customerId: string; customerName: string; invoiceCount: number; balanceDue: number }
    >()

    for (const inv of outstanding) {
      const b = getBucket(inv.ageDays)
      buckets[b].count += 1
      buckets[b].amount = Math.round((buckets[b].amount + inv.balanceDue) * 100) / 100

      const prev = byCustomer.get(inv.customer_id) ?? {
        customerId: inv.customer_id,
        customerName: data.customerMap.get(inv.customer_id)?.name || 'Unknown Customer',
        invoiceCount: 0,
        balanceDue: 0,
      }
      prev.invoiceCount += 1
      prev.balanceDue = Math.round((prev.balanceDue + inv.balanceDue) * 100) / 100
      byCustomer.set(inv.customer_id, prev)
    }

    const filtered = outstanding.filter((inv) => {
      if (recCustomerFilter && inv.customer_id !== recCustomerFilter) return false
      if (recBucketFilter && getBucket(inv.ageDays) !== recBucketFilter) return false
      return true
    })

    const totalOutstanding =
      Math.round(outstanding.reduce((s, i) => s + i.balanceDue, 0) * 100) / 100

    return {
      outstanding,
      filtered,
      totalOutstanding,
      unpaidCount: outstanding.filter((i) => i.paymentStatus === 'unpaid').length,
      partialCount: outstanding.filter((i) => i.paymentStatus === 'partially_paid').length,
      buckets,
      customerSummary: Array.from(byCustomer.values()).sort((a, b) => b.balanceDue - a.balanceDue),
    }
  }, [enrichedInvoices, dateRange, data.customerMap, recCustomerFilter, recBucketFilter])

  function exportCollectionsCSV() {
    exportToCSV(
      `revenue-collections-${data.todayIST}.csv`,
      ['Month', 'Collections (INR)', 'Approved Repair Revenue (INR)'],
      collectionsReport.monthlySeries.map((r) => [
        formatMonthLabel(r.month),
        r.collections.toFixed(2),
        r.invoiced.toFixed(2),
      ])
    )
  }

  function exportRepairRevenueCSV() {
    exportToCSV(
      `repair-revenue-${data.todayIST}.csv`,
      [
        'Invoice No',
        'Date',
        'Customer',
        'Generator',
        'Status',
        'Materials (INR)',
        'Labour (INR)',
        'Additional (INR)',
        'Subtotal (INR)',
        'CGST (INR)',
        'SGST (INR)',
        'IGST (INR)',
        'Grand Total (INR)',
      ],
      filteredRepairInvoices.map((inv) => {
        const cust = data.customerMap.get(inv.customer_id)
        const gen = inv.generator_id ? data.generatorMap.get(inv.generator_id) : undefined
        return [
          inv.invoice_no || 'Draft',
          formatIndianDate(inv.invDate),
          cust?.name || '',
          gen ? [gen.manufacturer, gen.model, gen.serial_number].filter(Boolean).join(' ') : '',
          inv.status,
          Number(inv.materials_total).toFixed(2),
          Number(inv.labour_charges).toFixed(2),
          Number(inv.additional_charges).toFixed(2),
          Number(inv.subtotal).toFixed(2),
          Number(inv.cgst).toFixed(2),
          Number(inv.sgst).toFixed(2),
          Number(inv.igst).toFixed(2),
          Number(inv.total).toFixed(2),
        ]
      })
    )
  }

  function exportReceivablesCSV() {
    exportToCSV(
      `outstanding-receivables-${data.todayIST}.csv`,
      [
        'Invoice No',
        'Invoice Date',
        'Age (Days)',
        'Customer',
        'Invoice Total (INR)',
        'Amount Paid (INR)',
        'Balance Due (INR)',
        'Payment Status',
      ],
      receivablesData.filtered.map((inv) => [
        inv.invoice_no || '',
        formatIndianDate(inv.invDate),
        inv.ageDays,
        data.customerMap.get(inv.customer_id)?.name || '',
        Number(inv.total).toFixed(2),
        inv.amountPaid.toFixed(2),
        inv.balanceDue.toFixed(2),
        inv.paymentStatus,
      ])
    )
  }

  const maxMonthlyValue = collectionsReport.monthlySeries.reduce(
    (m, p) => Math.max(m, p.collections, p.invoiced),
    0
  )

  return (
    <div className="space-y-6">
      {/* Sub-report Switcher */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(
            [
              { key: 'collections', label: 'A. Revenue & Collections' },
              { key: 'repair_revenue', label: 'B. Repair Revenue' },
              { key: 'receivables', label: 'C. Outstanding Receivables' },
            ] as { key: FinancialSubTab; label: string }[]
          ).map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setSubTab(t.key)}
              className={`rounded-md px-3 py-1.5 text-sm font-medium border cursor-pointer ${
                subTab === t.key
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            if (subTab === 'collections') exportCollectionsCSV()
            else if (subTab === 'repair_revenue') exportRepairRevenueCSV()
            else exportReceivablesCSV()
          }}
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          Export CSV
        </button>
      </div>

      {subTab === 'collections' ? (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Total Collections (All Time)
              </p>
              <p className="mt-1.5 text-2xl font-semibold text-emerald-700">
                ₹ {formatINR(collectionsReport.totalCollectedAll)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Collections This Month
              </p>
              <p className="mt-1.5 text-2xl font-semibold text-slate-900">
                ₹ {formatINR(collectionsReport.collectedThisMonth)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Collections (Selected Period)
              </p>
              <p className="mt-1.5 text-2xl font-semibold text-slate-900">
                ₹ {formatINR(collectionsReport.collectedInPeriod)}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                {collectionsReport.periodPaymentsCount} payments
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Approved Repair Invoiced
              </p>
              <p className="mt-1.5 text-2xl font-semibold text-slate-900">
                ₹ {formatINR(collectionsReport.totalApprovedInvoiced)}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                Period: ₹ {formatINR(collectionsReport.approvedInvoicedInPeriod)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Outstanding Receivables
              </p>
              <p className="mt-1.5 text-2xl font-semibold text-amber-800">
                ₹ {formatINR(collectionsReport.outstandingReceivables)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Fully Paid Invoices
              </p>
              <p className="mt-1.5 text-2xl font-semibold text-emerald-700">
                {collectionsReport.paidCount}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Partially Paid Invoices
              </p>
              <p className="mt-1.5 text-2xl font-semibold text-amber-700">
                {collectionsReport.partialCount}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Unpaid Invoices
              </p>
              <p className="mt-1.5 text-2xl font-semibold text-red-700">
                {collectionsReport.unpaidCount}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Monthly Revenue vs Collections Comparison Chart */}
            <section className="lg:col-span-7 rounded-lg border border-slate-200 bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    Monthly Collections vs Approved Revenue
                  </h3>
                  <p className="text-xs text-slate-500">Last 6 months (IST)</p>
                </div>
                <div className="flex items-center gap-3 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-slate-900 inline-block" />
                    Approved Revenue
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 inline-block" />
                    Collections
                  </span>
                </div>
              </div>

              {maxMonthlyValue === 0 ? (
                <p className="py-10 text-center text-sm text-slate-500">
                  No collections or approved repair revenue recorded in the last 6 months.
                </p>
              ) : (
                <div className="grid grid-cols-6 gap-2 sm:gap-4 items-end h-56 pt-4">
                  {collectionsReport.monthlySeries.map((pt) => {
                    const revH =
                      maxMonthlyValue > 0 ? Math.round((pt.invoiced / maxMonthlyValue) * 100) : 0
                    const colH =
                      maxMonthlyValue > 0 ? Math.round((pt.collections / maxMonthlyValue) * 100) : 0
                    return (
                      <div key={pt.month} className="flex flex-col items-center h-full justify-end">
                        <div className="w-full flex items-end justify-center gap-1 h-36 border-b border-slate-200 pb-0.5">
                          <div
                            className="w-5 bg-slate-900 rounded-t"
                            style={{ height: `${pt.invoiced > 0 ? Math.max(4, revH) : 0}%` }}
                            title={`Approved Revenue: ₹${formatINR(pt.invoiced)}`}
                          />
                          <div
                            className="w-5 bg-emerald-600 rounded-t"
                            style={{ height: `${pt.collections > 0 ? Math.max(4, colH) : 0}%` }}
                            title={`Collections: ₹${formatINR(pt.collections)}`}
                          />
                        </div>
                        <span className="mt-2 text-xs font-medium text-slate-700">
                          {formatMonthLabel(pt.month)}
                        </span>
                        <span className="text-[10px] text-emerald-700 font-medium truncate max-w-full">
                          ₹{formatINR(pt.collections)}
                        </span>
                      </div>
                    )
                  })}
                </div>
              )}
            </section>

            {/* Collections by Payment Method */}
            <section className="lg:col-span-5 rounded-lg border border-slate-200 bg-white p-5">
              <h3 className="text-base font-semibold text-slate-900">
                Collections by Payment Method
              </h3>
              <p className="text-xs text-slate-500 mb-4">Selected period breakdown</p>

              {collectionsReport.methods.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-500">
                  No payments recorded in the selected date range.
                </p>
              ) : (
                <div className="space-y-3">
                  {collectionsReport.methods.map((m) => (
                    <div key={m.method} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium text-slate-800">
                          {m.method} ({m.count})
                        </span>
                        <span className="font-semibold text-slate-900">
                          ₹ {formatINR(m.total)} ({m.sharePct}%)
                        </span>
                      </div>
                      <div className="w-full h-2.5 bg-slate-100 rounded border border-slate-200 overflow-hidden">
                        <div
                          className="h-full bg-slate-800"
                          style={{ width: `${Math.max(2, m.sharePct)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      ) : subTab === 'repair_revenue' ? (
        <div className="space-y-4">
          {/* Repair Revenue KPI Cards (Approved Totals) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Total Invoices (Filtered)
              </p>
              <p className="mt-1 text-2xl font-semibold text-slate-900">{repairStats.totalCount}</p>
              <p className="text-xs text-slate-500">{repairStats.approvedCount} approved</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Approved Repair Revenue
              </p>
              <p className="mt-1 text-2xl font-semibold text-emerald-700">
                ₹ {formatINR(repairStats.totalRevenue)}
              </p>
              <p className="text-xs text-slate-500">
                Avg: ₹ {formatINR(repairStats.avgInvoice)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Materials / Labour / Addl
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-900">
                ₹ {formatINR(repairStats.materialsTotal)}
              </p>
              <p className="text-xs text-slate-600">
                Lab: ₹{formatINR(repairStats.labourTotal)} · Addl: ₹
                {formatINR(repairStats.additionalTotal)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                GST Billed (Approved)
              </p>
              <p className="mt-1 text-2xl font-semibold text-slate-900">
                ₹ {formatINR(repairStats.gstTotal)}
              </p>
              <p className="text-xs text-slate-600">
                CGST ₹{formatINR(repairStats.cgstTotal)} · SGST ₹{formatINR(repairStats.sgstTotal)}{' '}
                · IGST ₹{formatINR(repairStats.igstTotal)}
              </p>
            </div>
          </div>

          {/* Filters */}
          <div className="no-print rounded-lg border border-slate-200 bg-white p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select
              value={invStatusFilter}
              onChange={(e) => {
                setInvStatusFilter(e.target.value)
                setInvPage(1)
              }}
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              <option value="">All Statuses</option>
              {INVOICE_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {formatStatusLabel(s)}
                </option>
              ))}
            </select>

            <select
              value={invCustomerFilter}
              onChange={(e) => {
                setInvCustomerFilter(e.target.value)
                setInvGeneratorFilter('')
                setInvPage(1)
              }}
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              <option value="">All Customers</option>
              {data.customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <select
              value={invGeneratorFilter}
              onChange={(e) => {
                setInvGeneratorFilter(e.target.value)
                setInvPage(1)
              }}
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              <option value="">All Generators</option>
              {data.generators
                .filter((g) => !invCustomerFilter || g.customer_id === invCustomerFilter)
                .map((g) => (
                  <option key={g.id} value={g.id}>
                    {[g.manufacturer, g.model, g.serial_number].filter(Boolean).join(' · ') || g.id}
                  </option>
                ))}
            </select>
          </div>

          {filteredRepairInvoices.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
              No repair invoices match the selected date range and filters.
            </div>
          ) : (
            <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-sm">
                  <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Invoice No</th>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Customer</th>
                      <th className="px-4 py-3">Generator</th>
                      <th className="px-4 py-3 text-right">Materials</th>
                      <th className="px-4 py-3 text-right">Labour + Addl</th>
                      <th className="px-4 py-3 text-right">GST</th>
                      <th className="px-4 py-3 text-right">Grand Total</th>
                      <th className="px-4 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {pagedRepairInvoices.map((inv) => {
                      const cust = data.customerMap.get(inv.customer_id)
                      const gen = inv.generator_id ? data.generatorMap.get(inv.generator_id) : undefined
                      return (
                        <tr key={inv.id} className="hover:bg-slate-50">
                          <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">
                            <Link
                              to={`/admin/repair-invoices/${inv.id}`}
                              className="underline decoration-slate-300 hover:decoration-slate-900"
                            >
                              {inv.invoice_no || 'Draft'}
                            </Link>
                          </td>
                          <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                            {formatIndianDate(inv.invDate)}
                          </td>
                          <td className="px-4 py-3 text-slate-700">{cust?.name || '—'}</td>
                          <td className="px-4 py-3 text-slate-700">
                            {gen ? [gen.manufacturer, gen.model].filter(Boolean).join(' ') : '—'}
                          </td>
                          <td className="px-4 py-3 text-right text-slate-700 whitespace-nowrap">
                            ₹ {formatINR(inv.materials_total)}
                          </td>
                          <td className="px-4 py-3 text-right text-slate-700 whitespace-nowrap">
                            ₹ {formatINR(Number(inv.labour_charges) + Number(inv.additional_charges))}
                          </td>
                          <td className="px-4 py-3 text-right text-slate-700 whitespace-nowrap">
                            ₹ {formatINR(inv.gstTotal)}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-slate-900 whitespace-nowrap">
                            ₹ {formatINR(inv.total)}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <StatusBadge status={inv.status} />
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              {repairTotalPages > 1 && (
                <div className="no-print border-t border-slate-200 px-4 py-3 flex items-center justify-between text-xs text-slate-600">
                  <span>
                    Page {safeInvPage} of {repairTotalPages} ({filteredRepairInvoices.length}{' '}
                    invoices)
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={safeInvPage <= 1}
                      onClick={() => setInvPage((p) => Math.max(1, p - 1))}
                      className="rounded border border-slate-300 bg-white px-2.5 py-1 disabled:opacity-50 cursor-pointer"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={safeInvPage >= repairTotalPages}
                      onClick={() => setInvPage((p) => Math.min(repairTotalPages, p + 1))}
                      className="rounded border border-slate-300 bg-white px-2.5 py-1 disabled:opacity-50 cursor-pointer"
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
        /* C. OUTSTANDING RECEIVABLES REPORT (APPROVED ONLY) */
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Total Outstanding (Approved)
              </p>
              <p className="mt-1 text-2xl font-semibold text-amber-800">
                ₹ {formatINR(receivablesData.totalOutstanding)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Unpaid Approved Invoices
              </p>
              <p className="mt-1 text-2xl font-semibold text-red-700">
                {receivablesData.unpaidCount}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Partially Paid Invoices
              </p>
              <p className="mt-1 text-2xl font-semibold text-amber-700">
                {receivablesData.partialCount}
              </p>
            </div>
          </div>

          {/* Aging Buckets */}
          <section className="space-y-2">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
              Receivables Aging Buckets
            </h3>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {(Object.entries(receivablesData.buckets) as [string, { label: string; count: number; amount: number }][]).map(
                ([key, b]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setRecBucketFilter((prev) => (prev === key ? '' : key))}
                    className={`text-left rounded-lg border p-4 cursor-pointer ${
                      recBucketFilter === key
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <p
                      className={`text-xs font-medium uppercase tracking-wide ${
                        recBucketFilter === key ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      {b.label}
                    </p>
                    <p className="mt-1 text-xl font-semibold">₹ {formatINR(b.amount)}</p>
                    <p
                      className={`text-xs mt-0.5 ${
                        recBucketFilter === key ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      {b.count} {b.count === 1 ? 'invoice' : 'invoices'}
                    </p>
                  </button>
                )
              )}
            </div>
          </section>

          {/* Customer-wise Outstanding Summary */}
          {receivablesData.customerSummary.length > 0 && (
            <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
              <div className="border-b border-slate-200 px-5 py-3.5 flex items-center justify-between">
                <h3 className="text-base font-semibold text-slate-900">
                  Customer-Wise Outstanding Balance
                </h3>
                <select
                  value={recCustomerFilter}
                  onChange={(e) => setRecCustomerFilter(e.target.value)}
                  className="no-print rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900"
                >
                  <option value="">All Customers</option>
                  {receivablesData.customerSummary.map((c) => (
                    <option key={c.customerId} value={c.customerId}>
                      {c.customerName}
                    </option>
                  ))}
                </select>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-sm">
                  <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">Customer</th>
                      <th className="px-4 py-2.5 text-right">Outstanding Invoices</th>
                      <th className="px-4 py-2.5 text-right">Balance Due (INR)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {receivablesData.customerSummary.map((c) => (
                      <tr key={c.customerId} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 font-medium text-slate-900">
                          <Link to={`/admin/customers/${c.customerId}`} className="hover:underline">
                            {c.customerName}
                          </Link>
                        </td>
                        <td className="px-4 py-2.5 text-right text-slate-700">{c.invoiceCount}</td>
                        <td className="px-4 py-2.5 text-right font-semibold text-amber-900">
                          ₹ {formatINR(c.balanceDue)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Invoice-wise Balance Due Table */}
          {receivablesData.filtered.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
              No outstanding approved invoices match the selected period/filters.
            </div>
          ) : (
            <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
              <div className="border-b border-slate-200 px-5 py-3.5">
                <h3 className="text-base font-semibold text-slate-900">Invoice-Wise Balance Due</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-sm">
                  <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Invoice No</th>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3 text-right">Age</th>
                      <th className="px-4 py-3">Customer</th>
                      <th className="px-4 py-3 text-right">Total</th>
                      <th className="px-4 py-3 text-right">Paid</th>
                      <th className="px-4 py-3 text-right">Balance Due</th>
                      <th className="px-4 py-3">Payment Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {receivablesData.filtered.map((inv) => (
                      <tr key={inv.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">
                          <Link
                            to={`/admin/repair-invoices/${inv.id}`}
                            className="underline decoration-slate-300 hover:decoration-slate-900"
                          >
                            {inv.invoice_no || 'Invoice'}
                          </Link>
                        </td>
                        <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                          {formatIndianDate(inv.invDate)}
                        </td>
                        <td className="px-4 py-3 text-right text-slate-700 whitespace-nowrap">
                          {inv.ageDays}d
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          <Link to={`/admin/customers/${inv.customer_id}`} className="hover:underline">
                            {data.customerMap.get(inv.customer_id)?.name || '—'}
                          </Link>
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
                          <StatusBadge status={inv.paymentStatus} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
