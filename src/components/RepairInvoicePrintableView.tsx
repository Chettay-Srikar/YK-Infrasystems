import { amountToIndianWords, derivePaymentSummary, formatINR } from '../lib/currency'
import type {
  CompanySettings,
  Customer,
  Generator,
  InvoiceItem,
  Payment,
  RepairInvoice,
  VisitReport,
  VisitView,
} from '../types/database'

interface RepairInvoicePrintableViewProps {
  invoice: RepairInvoice
  items: InvoiceItem[]
  customer: Customer | null
  generator: Generator | null
  visit: VisitView | null
  visitReport: VisitReport | null
  payments: Payment[]
  company: CompanySettings | null
}

function toISTDate(ts: string): string {
  const date = new Date(ts)
  if (Number.isNaN(date.getTime())) return ts.slice(0, 10)
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

export function RepairInvoicePrintableView({
  invoice,
  items,
  customer,
  generator,
  visit,
  visitReport,
  payments,
  company,
}: RepairInvoicePrintableViewProps) {
  const companyName = company?.company_name || 'YK Infra Systems'
  const invoiceDate = toISTDate(invoice.approved_at || invoice.created_at)
  const halfTaxRate = Number(invoice.tax_rate) / 2
  const { amountPaid, balanceDue, paymentStatus } = derivePaymentSummary(invoice.total, payments)

  const customerAddress = customer
    ? [customer.address, customer.state, customer.pincode].filter(Boolean).join(', ')
    : ''

  const termsList =
    company && Array.isArray(company.default_terms)
      ? company.default_terms.map((t) => String(t).trim()).filter((t) => t.length > 0)
      : []

  const hasBankDetails = Boolean(
    company &&
      (company.bank_name ||
        company.bank_account_name ||
        company.bank_account_no ||
        company.bank_ifsc ||
        company.bank_branch)
  )

  return (
    <article className="print-sheet mx-auto max-w-[210mm] bg-white text-slate-900 border border-slate-300 shadow-sm p-8 sm:p-10 text-[13px] leading-relaxed">
      {/* 1. Letterhead / Company Header */}
      <header className="border-b-2 border-slate-900 pb-4 flex items-start justify-between gap-6">
        <div className="flex items-start gap-4">
          {company?.logo_url && (
            <img
              src={company.logo_url}
              alt={`${companyName} logo`}
              onError={(e) => {
                e.currentTarget.style.display = 'none'
              }}
              className="h-14 w-auto object-contain shrink-0"
            />
          )}
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 uppercase">
              {companyName}
            </h1>
            {company?.dealer_line && (
              <p className="text-xs font-semibold text-slate-700 mt-0.5">{company.dealer_line}</p>
            )}
            {company?.address && (
              <p className="text-xs text-slate-600 mt-1 whitespace-pre-line">{company.address}</p>
            )}
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-slate-700">
              {company?.phone && <span>Phone: {company.phone}</span>}
              {company?.gst_no && (
                <span>
                  GSTIN: <strong className="font-semibold">{company.gst_no}</strong>
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="text-right shrink-0">
          <div className="inline-block border-2 border-slate-900 px-3 py-1 text-sm font-bold tracking-wider uppercase">
            {invoice.status === 'approved' ? 'TAX INVOICE' : 'REPAIR INVOICE (DRAFT)'}
          </div>
          <p className="mt-2 text-xs text-slate-600">
            Invoice No:{' '}
            <strong className="text-slate-900">{invoice.invoice_no || 'Pending Approval'}</strong>
          </p>
          <p className="text-xs text-slate-600">
            Date: <strong className="text-slate-900">{invoiceDate}</strong>
          </p>
        </div>
      </header>

      {/* 2. Customer Billing & Invoice Metadata */}
      <section className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4 print:grid-cols-2">
        <div className="border border-slate-300 rounded p-3.5">
          <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200 pb-1 mb-2">
            Bill To / Customer Details
          </h2>
          <p className="font-semibold text-slate-900 text-sm">{customer?.name || '—'}</p>
          {customer?.customer_code && (
            <p className="text-xs text-slate-600">Customer Code: {customer.customer_code}</p>
          )}
          {customer?.contact_person && (
            <p className="text-xs text-slate-700 mt-1">Contact: {customer.contact_person}</p>
          )}
          {customer?.phone && <p className="text-xs text-slate-700">Phone: {customer.phone}</p>}
          {customer?.email && <p className="text-xs text-slate-700">Email: {customer.email}</p>}
          {customerAddress && <p className="text-xs text-slate-700 mt-1">{customerAddress}</p>}
          {customer?.site_location && (
            <p className="text-xs text-slate-700">Site Location: {customer.site_location}</p>
          )}
          {customer?.gst_no && (
            <p className="text-xs text-slate-800 mt-1">
              GSTIN: <strong className="font-semibold">{customer.gst_no}</strong>
            </p>
          )}
        </div>

        <div className="border border-slate-300 rounded p-3.5">
          <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200 pb-1 mb-2">
            Invoice Summary
          </h2>
          <dl className="grid grid-cols-2 gap-y-1.5 text-xs">
            <dt className="text-slate-600">Invoice No:</dt>
            <dd className="font-semibold text-slate-900 text-right">
              {invoice.invoice_no || 'Pending Approval'}
            </dd>

            <dt className="text-slate-600">Invoice Date:</dt>
            <dd className="text-slate-900 text-right">{invoiceDate}</dd>

            <dt className="text-slate-600">Invoice Status:</dt>
            <dd className="text-slate-900 text-right capitalize">{invoice.status}</dd>

            <dt className="text-slate-600">Payment Status:</dt>
            <dd className="font-semibold text-slate-900 text-right capitalize">
              {paymentStatus.replace('_', ' ')}
            </dd>

            <dt className="text-slate-600">GST Category:</dt>
            <dd className="text-slate-900 text-right">
              {invoice.gst_type === 'intra_state'
                ? 'Intra-State (CGST + SGST)'
                : 'Inter-State (IGST)'}
            </dd>

            {visit && (
              <>
                <dt className="text-slate-600">Linked Visit:</dt>
                <dd className="text-slate-900 text-right">
                  Visit #{visit.visit_no} ({visit.scheduled_date})
                </dd>
              </>
            )}
          </dl>
        </div>
      </section>

      {/* 3. Equipment / Generator Details */}
      {generator && (
        <section className="mt-4 border border-slate-300 rounded p-3.5 print-avoid-break">
          <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200 pb-1 mb-2">
            Equipment / DG Set Details
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-5 print:grid-cols-5 gap-3 text-xs">
            <div>
              <p className="text-slate-500">Manufacturer</p>
              <p className="font-medium text-slate-900">{generator.manufacturer || '—'}</p>
            </div>
            <div>
              <p className="text-slate-500">Model</p>
              <p className="font-medium text-slate-900">{generator.model || '—'}</p>
            </div>
            <div>
              <p className="text-slate-500">Capacity</p>
              <p className="font-medium text-slate-900">
                {generator.kva !== null && generator.kva !== undefined ? `${generator.kva} kVA` : '—'}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Serial Number</p>
              <p className="font-medium text-slate-900">{generator.serial_number || '—'}</p>
            </div>
            <div>
              <p className="text-slate-500">Installation Date</p>
              <p className="font-medium text-slate-900">{generator.installation_date || '—'}</p>
            </div>
          </div>
        </section>
      )}

      {/* 4. Repair & Service Summary */}
      {(invoice.repair_description || invoice.technician_remarks || visitReport?.remarks) && (
        <section className="mt-4 border border-slate-300 rounded p-3.5 print-avoid-break text-xs space-y-1.5">
          <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200 pb-1">
            Repair & Service Details
          </h2>
          {invoice.repair_description && (
            <p className="text-slate-800 whitespace-pre-wrap">
              <strong className="text-slate-700">Work Description: </strong>
              {invoice.repair_description}
            </p>
          )}
          {invoice.technician_remarks && (
            <p className="text-slate-800 whitespace-pre-wrap">
              <strong className="text-slate-700">Remarks: </strong>
              {invoice.technician_remarks}
            </p>
          )}
          {visitReport?.remarks && (
            <p className="text-slate-700 whitespace-pre-wrap">
              <strong className="text-slate-700">Service Report Note: </strong>
              {visitReport.remarks}
            </p>
          )}
        </section>
      )}

      {/* 5. Itemized Charges Table */}
      <section className="mt-5">
        <table className="print-table w-full border-collapse border border-slate-300 text-xs">
          <thead>
            <tr className="bg-slate-100 text-slate-800">
              <th className="border border-slate-300 px-2.5 py-2 text-center w-12 font-semibold">
                S.No
              </th>
              <th className="border border-slate-300 px-3 py-2 text-left font-semibold">
                Item / Spare Part & Description
              </th>
              <th className="border border-slate-300 px-2.5 py-2 text-right w-16 font-semibold">
                Qty
              </th>
              <th className="border border-slate-300 px-2.5 py-2 text-center w-16 font-semibold">
                Unit
              </th>
              <th className="border border-slate-300 px-2.5 py-2 text-right w-28 font-semibold">
                Rate (INR)
              </th>
              <th className="border border-slate-300 px-3 py-2 text-right w-32 font-semibold">
                Amount (INR)
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, idx) => (
              <tr key={item.id}>
                <td className="border border-slate-300 px-2.5 py-2 text-center align-top text-slate-700">
                  {idx + 1}
                </td>
                <td className="border border-slate-300 px-3 py-2 align-top text-slate-900">
                  <p className="font-medium">{item.name}</p>
                  {item.description && (
                    <p className="text-slate-600 text-[11px] mt-0.5">{item.description}</p>
                  )}
                </td>
                <td className="border border-slate-300 px-2.5 py-2 text-right align-top text-slate-800">
                  {item.quantity}
                </td>
                <td className="border border-slate-300 px-2.5 py-2 text-center align-top text-slate-700">
                  {item.unit}
                </td>
                <td className="border border-slate-300 px-2.5 py-2 text-right align-top text-slate-800 whitespace-nowrap">
                  {formatINR(item.unit_price)}
                </td>
                <td className="border border-slate-300 px-3 py-2 text-right align-top font-medium text-slate-900 whitespace-nowrap">
                  {formatINR(item.line_total)}
                </td>
              </tr>
            ))}

            {Number(invoice.labour_charges) > 0 && (
              <tr>
                <td className="border border-slate-300 px-2.5 py-2 text-center text-slate-700">
                  {items.length + 1}
                </td>
                <td className="border border-slate-300 px-3 py-2 text-slate-900 font-medium">
                  Labour / Service Charges
                </td>
                <td className="border border-slate-300 px-2.5 py-2 text-right text-slate-700">1</td>
                <td className="border border-slate-300 px-2.5 py-2 text-center text-slate-700">
                  job
                </td>
                <td className="border border-slate-300 px-2.5 py-2 text-right text-slate-800 whitespace-nowrap">
                  {formatINR(invoice.labour_charges)}
                </td>
                <td className="border border-slate-300 px-3 py-2 text-right font-medium text-slate-900 whitespace-nowrap">
                  {formatINR(invoice.labour_charges)}
                </td>
              </tr>
            )}

            {Number(invoice.additional_charges) > 0 && (
              <tr>
                <td className="border border-slate-300 px-2.5 py-2 text-center text-slate-700">
                  {items.length + (Number(invoice.labour_charges) > 0 ? 2 : 1)}
                </td>
                <td className="border border-slate-300 px-3 py-2 text-slate-900 font-medium">
                  Additional Charges
                </td>
                <td className="border border-slate-300 px-2.5 py-2 text-right text-slate-700">1</td>
                <td className="border border-slate-300 px-2.5 py-2 text-center text-slate-700">
                  ls
                </td>
                <td className="border border-slate-300 px-2.5 py-2 text-right text-slate-800 whitespace-nowrap">
                  {formatINR(invoice.additional_charges)}
                </td>
                <td className="border border-slate-300 px-3 py-2 text-right font-medium text-slate-900 whitespace-nowrap">
                  {formatINR(invoice.additional_charges)}
                </td>
              </tr>
            )}

            {items.length === 0 &&
              Number(invoice.labour_charges) === 0 &&
              Number(invoice.additional_charges) === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    className="border border-slate-300 px-3 py-4 text-center text-slate-500"
                  >
                    No charges listed.
                  </td>
                </tr>
              )}
          </tbody>
        </table>
      </section>

      {/* 6. Totals & Amount in Words (Authoritative DB Values) */}
      <section className="mt-4 grid grid-cols-1 sm:grid-cols-12 print:grid-cols-12 gap-4 items-start print-avoid-break">
        <div className="sm:col-span-7 print:col-span-7 border border-slate-300 rounded p-3 text-xs space-y-2">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Amount Chargeable (In Words)
            </p>
            <p className="mt-1 font-semibold text-slate-900">
              INR {amountToIndianWords(invoice.total)}
            </p>
          </div>
          <div className="pt-2 border-t border-slate-200 grid grid-cols-2 gap-2">
            <div>
              <p className="text-slate-500">Amount Paid</p>
              <p className="font-semibold text-emerald-800">₹ {formatINR(amountPaid)}</p>
            </div>
            <div>
              <p className="text-slate-500">Balance Due</p>
              <p className="font-semibold text-slate-900">₹ {formatINR(balanceDue)}</p>
            </div>
          </div>
        </div>

        <div className="sm:col-span-5 print:col-span-5">
          <table className="w-full border-collapse border border-slate-300 text-xs">
            <tbody>
              <tr>
                <td className="border border-slate-300 px-3 py-1.5 text-slate-700">Subtotal</td>
                <td className="border border-slate-300 px-3 py-1.5 text-right font-medium text-slate-900 whitespace-nowrap">
                  {formatINR(invoice.subtotal)}
                </td>
              </tr>

              {invoice.gst_type === 'intra_state' ? (
                <>
                  <tr>
                    <td className="border border-slate-300 px-3 py-1.5 text-slate-700">
                      CGST ({halfTaxRate}%)
                    </td>
                    <td className="border border-slate-300 px-3 py-1.5 text-right text-slate-900 whitespace-nowrap">
                      {formatINR(invoice.cgst)}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-300 px-3 py-1.5 text-slate-700">
                      SGST ({halfTaxRate}%)
                    </td>
                    <td className="border border-slate-300 px-3 py-1.5 text-right text-slate-900 whitespace-nowrap">
                      {formatINR(invoice.sgst)}
                    </td>
                  </tr>
                </>
              ) : (
                <tr>
                  <td className="border border-slate-300 px-3 py-1.5 text-slate-700">
                    IGST ({invoice.tax_rate}%)
                  </td>
                  <td className="border border-slate-300 px-3 py-1.5 text-right text-slate-900 whitespace-nowrap">
                    {formatINR(invoice.igst)}
                  </td>
                </tr>
              )}

              <tr className="bg-slate-100 font-bold text-slate-900 text-sm">
                <td className="border border-slate-300 px-3 py-2">Grand Total</td>
                <td className="border border-slate-300 px-3 py-2 text-right whitespace-nowrap">
                  ₹ {formatINR(invoice.total)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* 7. Recorded Payments History (if any) */}
      {payments.length > 0 && (
        <section className="mt-4 print-avoid-break">
          <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
            Payments Received
          </h2>
          <table className="w-full border-collapse border border-slate-300 text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-700">
                <th className="border border-slate-300 px-2.5 py-1.5 text-left">Date</th>
                <th className="border border-slate-300 px-2.5 py-1.5 text-left">Mode</th>
                <th className="border border-slate-300 px-2.5 py-1.5 text-left">Reference</th>
                <th className="border border-slate-300 px-2.5 py-1.5 text-right">Amount (INR)</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p.id}>
                  <td className="border border-slate-300 px-2.5 py-1.5">{p.paid_on}</td>
                  <td className="border border-slate-300 px-2.5 py-1.5">{p.method || '—'}</td>
                  <td className="border border-slate-300 px-2.5 py-1.5">{p.reference || '—'}</td>
                  <td className="border border-slate-300 px-2.5 py-1.5 text-right font-medium">
                    {formatINR(p.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {/* 8. Bank Details (from company_settings) */}
      {hasBankDetails && company && (
        <section className="mt-4 border border-slate-300 rounded p-3.5 print-avoid-break">
          <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200 pb-1 mb-2">
            Bank Details for Payment
          </h2>
          <dl className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-x-6 gap-y-1 text-xs">
            {company.bank_account_name && (
              <div>
                <dt className="inline text-slate-500">Account Name: </dt>
                <dd className="inline font-medium text-slate-900">{company.bank_account_name}</dd>
              </div>
            )}
            {company.bank_name && (
              <div>
                <dt className="inline text-slate-500">Bank Name: </dt>
                <dd className="inline font-medium text-slate-900">{company.bank_name}</dd>
              </div>
            )}
            {company.bank_account_no && (
              <div>
                <dt className="inline text-slate-500">Account No: </dt>
                <dd className="inline font-medium text-slate-900">{company.bank_account_no}</dd>
              </div>
            )}
            {company.bank_ifsc && (
              <div>
                <dt className="inline text-slate-500">IFSC Code: </dt>
                <dd className="inline font-medium text-slate-900">{company.bank_ifsc}</dd>
              </div>
            )}
            {company.bank_branch && (
              <div className="sm:col-span-2 print:col-span-2">
                <dt className="inline text-slate-500">Branch: </dt>
                <dd className="inline font-medium text-slate-900">{company.bank_branch}</dd>
              </div>
            )}
          </dl>
        </section>
      )}

      {/* 9. Terms & Conditions */}
      {termsList.length > 0 && (
        <section className="mt-4 print-avoid-break">
          <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200 pb-1 mb-2">
            Terms & Conditions
          </h2>
          <ol className="list-decimal pl-5 space-y-1 text-xs text-slate-800">
            {termsList.map((term, idx) => (
              <li key={idx}>{term}</li>
            ))}
          </ol>
        </section>
      )}

      {/* 10. Signature Section */}
      <footer className="mt-10 pt-4 border-t border-slate-300 grid grid-cols-2 gap-8 print-avoid-break text-xs">
        <div>
          <p className="font-semibold text-slate-700">Customer Acknowledgement</p>
          <div className="h-14" />
          <p className="border-t border-slate-400 pt-1 text-slate-600">
            Receiver&apos;s Signature & Seal
          </p>
        </div>
        <div className="text-right">
          <p className="font-semibold text-slate-900">For {companyName}</p>
          <div className="h-14" />
          <p className="border-t border-slate-400 pt-1 text-slate-600 inline-block min-w-44 text-center">
            Authorized Signatory
          </p>
        </div>
      </footer>
    </article>
  )
}
