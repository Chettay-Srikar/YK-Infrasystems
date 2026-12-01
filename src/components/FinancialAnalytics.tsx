import { Link } from 'react-router-dom'
import { formatINR } from '../lib/currency'
import { formatMonthLabel } from '../lib/date'

export interface MonthlyTrendPoint {
  month: string
  total: number
  count: number
}

export interface MethodDistributionItem {
  method: string
  total: number
  count: number
  sharePct: number
}

export interface TopCustomerCollection {
  customerId: string
  customerName: string
  total: number
  count: number
}

export interface RecentPaymentItem {
  id: string
  paidOn: string
  amount: number
  method: string | null
  reference: string | null
  customerId: string
  customerName: string
  invoiceId: string | null
  invoiceNo: string | null
  contractId: string | null
  contractNo: string | null
}

interface FinancialAnalyticsProps {
  monthlyTrend: MonthlyTrendPoint[]
  methodDistribution: MethodDistributionItem[]
  totalInvoiced: number
  invoiceCollected: number
  outstandingAmount: number
  topCustomers: TopCustomerCollection[]
  recentPayments: RecentPaymentItem[]
}

export function FinancialAnalytics({
  monthlyTrend,
  methodDistribution,
  totalInvoiced,
  invoiceCollected,
  outstandingAmount,
  topCustomers,
  recentPayments,
}: FinancialAnalyticsProps) {
  const maxMonthTotal = monthlyTrend.reduce((m, p) => Math.max(m, p.total), 0)
  const maxCustomerTotal = topCustomers.reduce((m, c) => Math.max(m, c.total), 0)

  const invoicedDenominator = totalInvoiced > 0 ? totalInvoiced : invoiceCollected + outstandingAmount
  const paidPct =
    invoicedDenominator > 0 ? Math.min(100, Math.round((invoiceCollected / invoicedDenominator) * 100)) : 0
  const outstandingPct = invoicedDenominator > 0 ? Math.max(0, 100 - paidPct) : 0

  return (
    <div className="space-y-6">
      {/* Row 1: Monthly Collection Trend + Paid vs Outstanding */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 rounded-lg border border-slate-200 bg-white p-5">
          <div className="mb-4">
            <h3 className="text-base font-semibold text-slate-900">Monthly Collection Trend</h3>
            <p className="text-xs text-slate-500">
              Total collections received per month (last 6 months, IST)
            </p>
          </div>

          {maxMonthTotal === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              No collections recorded in the last 6 months.
            </div>
          ) : (
            <div className="grid grid-cols-6 gap-2 sm:gap-4 items-end h-52 pt-6">
              {monthlyTrend.map((point) => {
                const heightPct = maxMonthTotal > 0 ? Math.round((point.total / maxMonthTotal) * 100) : 0
                return (
                  <div key={point.month} className="flex flex-col items-center h-full justify-end">
                    <span className="text-[11px] font-medium text-slate-700 mb-1 truncate max-w-full">
                      {point.total > 0 ? `₹${formatINR(point.total)}` : '₹0'}
                    </span>
                    <div className="w-full max-w-14 bg-slate-100 rounded-t flex items-end h-32 border border-slate-200">
                      <div
                        className="w-full bg-slate-900 rounded-t"
                        style={{ height: `${point.total > 0 ? Math.max(4, heightPct) : 0}%` }}
                        title={`${formatMonthLabel(point.month)}: ₹${formatINR(point.total)} (${point.count} payments)`}
                      />
                    </div>
                    <span className="mt-2 text-xs font-medium text-slate-600">
                      {formatMonthLabel(point.month)}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {point.count} {point.count === 1 ? 'pmt' : 'pmts'}
                    </span>
                  </div>
                )
              })}
            </div>
          )}
        </section>

        <section className="lg:col-span-5 rounded-lg border border-slate-200 bg-white p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Paid vs Outstanding</h3>
            <p className="text-xs text-slate-500">
              Collection progress across approved repair invoices
            </p>
          </div>

          {invoicedDenominator === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              No approved repair invoices yet.
            </div>
          ) : (
            <div className="my-5 space-y-4">
              <div>
                <div className="flex justify-between text-xs font-medium text-slate-700 mb-1.5">
                  <span>Collection Rate</span>
                  <span>{paidPct}% Collected</span>
                </div>
                <div className="w-full h-5 rounded-md overflow-hidden bg-slate-100 border border-slate-200 flex">
                  {paidPct > 0 && (
                    <div
                      className="bg-emerald-600 h-full"
                      style={{ width: `${paidPct}%` }}
                      title={`Collected: ₹${formatINR(invoiceCollected)}`}
                    />
                  )}
                  {outstandingPct > 0 && (
                    <div
                      className="bg-amber-500 h-full"
                      style={{ width: `${outstandingPct}%` }}
                      title={`Outstanding: ₹${formatINR(outstandingAmount)}`}
                    />
                  )}
                </div>
              </div>

              <dl className="space-y-2.5 text-sm pt-2 border-t border-slate-200">
                <div className="flex items-center justify-between">
                  <dt className="flex items-center gap-2 text-slate-700">
                    <span className="inline-block w-3 h-3 rounded-sm bg-emerald-600" />
                    Collected (Approved Invoices)
                  </dt>
                  <dd className="font-semibold text-emerald-700">₹ {formatINR(invoiceCollected)}</dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="flex items-center gap-2 text-slate-700">
                    <span className="inline-block w-3 h-3 rounded-sm bg-amber-500" />
                    Outstanding Balance Due
                  </dt>
                  <dd className="font-semibold text-amber-800">₹ {formatINR(outstandingAmount)}</dd>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-slate-200">
                  <dt className="font-medium text-slate-900">Total Approved Invoiced</dt>
                  <dd className="font-semibold text-slate-900">₹ {formatINR(totalInvoiced)}</dd>
                </div>
              </dl>
            </div>
          )}
        </section>
      </div>

      {/* Row 2: Payment Method Distribution + Top Customers */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="mb-4">
            <h3 className="text-base font-semibold text-slate-900">Payment Method Distribution</h3>
            <p className="text-xs text-slate-500">Breakdown of recorded payments by payment mode</p>
          </div>

          {methodDistribution.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500">
              No payment records available.
            </div>
          ) : (
            <div className="space-y-3">
              {methodDistribution.map((item) => (
                <div key={item.method} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-800">
                      {item.method}{' '}
                      <span className="text-slate-500 font-normal">
                        ({item.count} {item.count === 1 ? 'payment' : 'payments'})
                      </span>
                    </span>
                    <span className="font-semibold text-slate-900">
                      ₹ {formatINR(item.total)} ({item.sharePct}%)
                    </span>
                  </div>
                  <div className="w-full h-2.5 bg-slate-100 rounded overflow-hidden border border-slate-200">
                    <div
                      className="h-full bg-slate-800"
                      style={{ width: `${Math.max(2, item.sharePct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="mb-4">
            <h3 className="text-base font-semibold text-slate-900">Top Customers by Collections</h3>
            <p className="text-xs text-slate-500">Highest total payments received per customer</p>
          </div>

          {topCustomers.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500">
              No customer collections recorded yet.
            </div>
          ) : (
            <div className="space-y-3">
              {topCustomers.map((cust) => {
                const widthPct =
                  maxCustomerTotal > 0 ? Math.round((cust.total / maxCustomerTotal) * 100) : 0
                return (
                  <div key={cust.customerId} className="space-y-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <Link
                        to={`/admin/customers/${cust.customerId}`}
                        className="font-medium text-slate-900 hover:underline truncate"
                      >
                        {cust.customerName}
                      </Link>
                      <span className="font-semibold text-slate-900 whitespace-nowrap">
                        ₹ {formatINR(cust.total)}
                      </span>
                    </div>
                    <div className="w-full h-2.5 bg-slate-100 rounded overflow-hidden border border-slate-200">
                      <div
                        className="h-full bg-emerald-600"
                        style={{ width: `${Math.max(2, widthPct)}%` }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>
      </div>

      {/* Row 3: Recent Payment Activity */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-5 py-4">
          <h3 className="text-base font-semibold text-slate-900">Recent Payment Activity</h3>
          <p className="text-xs text-slate-500">Latest recorded collections</p>
        </div>

        {recentPayments.length === 0 ? (
          <div className="p-6 text-center text-sm text-slate-500">
            No payment activity recorded yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {recentPayments.map((p) => (
              <div
                key={p.id}
                className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <Link
                      to={`/admin/customers/${p.customerId}`}
                      className="font-medium text-slate-900 hover:underline"
                    >
                      {p.customerName}
                    </Link>
                    {p.invoiceId ? (
                      <Link
                        to={`/admin/repair-invoices/${p.invoiceId}`}
                        className="text-xs text-slate-600 underline decoration-slate-300 hover:decoration-slate-900"
                      >
                        {p.invoiceNo || 'Repair Invoice'}
                      </Link>
                    ) : p.contractId ? (
                      <Link
                        to={`/admin/contracts/${p.contractId}`}
                        className="text-xs text-slate-600 underline decoration-slate-300 hover:decoration-slate-900"
                      >
                        {p.contractNo || 'AMC Contract'}
                      </Link>
                    ) : null}
                  </div>
                  <p className="text-xs text-slate-500">
                    {p.paidOn}
                    {p.method ? ` · ${p.method}` : ''}
                    {p.reference ? ` · Ref: ${p.reference}` : ''}
                  </p>
                </div>
                <span className="font-semibold text-emerald-700 whitespace-nowrap">
                  ₹ {formatINR(p.amount)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
