import type { CompanySettings, Customer, Generator, Quotation, QuotationItem } from '../types/database'

interface QuotationPrintableViewProps {
  quotation: Quotation
  items: QuotationItem[]
  customer: Customer | null
  generator: Generator | null
  company: CompanySettings | null
}

function formatINR(value: number | string | null | undefined): string {
  const num = Number(value ?? 0)
  if (Number.isNaN(num)) return '0.00'
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

export function QuotationPrintableView({
  quotation,
  items,
  customer,
  generator,
  company,
}: QuotationPrintableViewProps) {
  const companyName = company?.company_name || 'YK Infra Systems'
  const termsList = Array.isArray(quotation.terms)
    ? quotation.terms.map((t) => String(t).trim()).filter((t) => t.length > 0)
    : []

  const hasBankDetails = Boolean(
    company &&
      (company.bank_name ||
        company.bank_account_name ||
        company.bank_account_no ||
        company.bank_ifsc ||
        company.bank_branch)
  )

  const halfTaxRate = Number(quotation.tax_rate) / 2
  const customerAddress = customer
    ? [customer.address, customer.state, customer.pincode].filter(Boolean).join(', ')
    : ''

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
            QUOTATION
          </div>
          <p className="mt-2 text-xs text-slate-600">
            No: <strong className="text-slate-900">{quotation.quotation_no}</strong>
            {quotation.version > 1 ? ` (Rev v${quotation.version})` : ''}
          </p>
          <p className="text-xs text-slate-600">
            Date: <strong className="text-slate-900">{quotation.quote_date}</strong>
          </p>
        </div>
      </header>

      {/* 2. Customer & Quotation Metadata */}
      <section className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4 print:grid-cols-2">
        <div className="border border-slate-300 rounded p-3.5">
          <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200 pb-1 mb-2">
            To / Customer Details
          </h2>
          <p className="font-semibold text-slate-900 text-sm">{customer?.name || '—'}</p>
          {customer?.customer_code && (
            <p className="text-xs text-slate-600">Customer Code: {customer.customer_code}</p>
          )}
          {(quotation.contact_person || customer?.contact_person) && (
            <p className="text-xs text-slate-700 mt-1">
              Kind Attn: <span className="font-medium">{quotation.contact_person || customer?.contact_person}</span>
            </p>
          )}
          {(quotation.contact_phone || customer?.phone) && (
            <p className="text-xs text-slate-700">
              Phone: {quotation.contact_phone || customer?.phone}
            </p>
          )}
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
            Quotation & Service Summary
          </h2>
          <dl className="grid grid-cols-2 gap-y-1.5 text-xs">
            <dt className="text-slate-600">Quotation No:</dt>
            <dd className="font-semibold text-slate-900 text-right">{quotation.quotation_no}</dd>

            <dt className="text-slate-600">Version:</dt>
            <dd className="text-slate-900 text-right">v{quotation.version}</dd>

            <dt className="text-slate-600">Quotation Date:</dt>
            <dd className="text-slate-900 text-right">{quotation.quote_date}</dd>

            <dt className="text-slate-600">Service Period:</dt>
            <dd className="text-slate-900 text-right">
              {quotation.start_date} to {quotation.end_date}
            </dd>

            <dt className="text-slate-600">Duration:</dt>
            <dd className="text-slate-900 text-right">{quotation.duration_months} Months</dd>

            <dt className="text-slate-600">Scheduled Visits:</dt>
            <dd className="font-semibold text-slate-900 text-right">
              {quotation.visits_count} Visits
            </dd>

            <dt className="text-slate-600">GST Category:</dt>
            <dd className="text-slate-900 text-right">
              {quotation.gst_type === 'intra_state'
                ? 'Intra-State (CGST + SGST)'
                : 'Inter-State (IGST)'}
            </dd>
          </dl>
        </div>
      </section>

      {/* 3. Equipment / Generator Details */}
      <section className="mt-4 border border-slate-300 rounded p-3.5 print-avoid-break">
        <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200 pb-1 mb-2">
          Equipment / DG Set Details
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-5 print:grid-cols-5 gap-3 text-xs">
          <div>
            <p className="text-slate-500">Manufacturer</p>
            <p className="font-medium text-slate-900">{generator?.manufacturer || '—'}</p>
          </div>
          <div>
            <p className="text-slate-500">Model</p>
            <p className="font-medium text-slate-900">{generator?.model || '—'}</p>
          </div>
          <div>
            <p className="text-slate-500">Capacity</p>
            <p className="font-medium text-slate-900">
              {generator?.kva !== null && generator?.kva !== undefined ? `${generator.kva} kVA` : '—'}
            </p>
          </div>
          <div>
            <p className="text-slate-500">Serial Number</p>
            <p className="font-medium text-slate-900">{generator?.serial_number || '—'}</p>
          </div>
          <div>
            <p className="text-slate-500">Installation Date</p>
            <p className="font-medium text-slate-900">{generator?.installation_date || '—'}</p>
          </div>
        </div>
      </section>

      {/* 4. Line Items Table */}
      <section className="mt-5">
        <table className="print-table w-full border-collapse border border-slate-300 text-xs">
          <thead>
            <tr className="bg-slate-100 text-slate-800">
              <th className="border border-slate-300 px-3 py-2 text-center w-14 font-semibold">
                S.No
              </th>
              <th className="border border-slate-300 px-3 py-2 text-left font-semibold">
                Description of Services / Scope
              </th>
              <th className="border border-slate-300 px-3 py-2 text-right w-36 font-semibold">
                Amount (INR)
              </th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td
                  colSpan={3}
                  className="border border-slate-300 px-3 py-4 text-center text-slate-500"
                >
                  No line items listed.
                </td>
              </tr>
            ) : (
              items.map((item, idx) => (
                <tr key={item.id}>
                  <td className="border border-slate-300 px-3 py-2 text-center align-top text-slate-700">
                    {idx + 1}
                  </td>
                  <td className="border border-slate-300 px-3 py-2 align-top text-slate-900 whitespace-pre-wrap">
                    {item.description}
                  </td>
                  <td className="border border-slate-300 px-3 py-2 text-right align-top font-medium text-slate-900 whitespace-nowrap">
                    {formatINR(item.amount)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>

      {/* 5. Financial Totals (Authoritative Database-Calculated Values) */}
      <section className="mt-4 flex justify-end print-avoid-break">
        <table className="w-full sm:w-80 print:w-80 border-collapse border border-slate-300 text-xs">
          <tbody>
            <tr>
              <td className="border border-slate-300 px-3 py-1.5 text-slate-700">Subtotal</td>
              <td className="border border-slate-300 px-3 py-1.5 text-right font-medium text-slate-900 whitespace-nowrap">
                {formatINR(quotation.subtotal)}
              </td>
            </tr>

            {quotation.gst_type === 'intra_state' ? (
              <>
                <tr>
                  <td className="border border-slate-300 px-3 py-1.5 text-slate-700">
                    CGST ({halfTaxRate}%)
                  </td>
                  <td className="border border-slate-300 px-3 py-1.5 text-right text-slate-900 whitespace-nowrap">
                    {formatINR(quotation.cgst)}
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-300 px-3 py-1.5 text-slate-700">
                    SGST ({halfTaxRate}%)
                  </td>
                  <td className="border border-slate-300 px-3 py-1.5 text-right text-slate-900 whitespace-nowrap">
                    {formatINR(quotation.sgst)}
                  </td>
                </tr>
              </>
            ) : (
              <tr>
                <td className="border border-slate-300 px-3 py-1.5 text-slate-700">
                  IGST ({quotation.tax_rate}%)
                </td>
                <td className="border border-slate-300 px-3 py-1.5 text-right text-slate-900 whitespace-nowrap">
                  {formatINR(quotation.igst)}
                </td>
              </tr>
            )}

            <tr className="bg-slate-100 font-bold text-slate-900 text-sm">
              <td className="border border-slate-300 px-3 py-2">Grand Total (INR)</td>
              <td className="border border-slate-300 px-3 py-2 text-right whitespace-nowrap">
                ₹ {formatINR(quotation.total)}
              </td>
            </tr>
          </tbody>
        </table>
      </section>

      {/* 6. Bank Details (from company_settings) */}
      {hasBankDetails && company && (
        <section className="mt-5 border border-slate-300 rounded p-3.5 print-avoid-break">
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

      {/* 7. Terms & Conditions (Sequentially Numbered) */}
      {termsList.length > 0 && (
        <section className="mt-5 print-avoid-break">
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

      {/* 8. Authorized Signature & Customer Acceptance */}
      <footer className="mt-10 pt-4 border-t border-slate-300 grid grid-cols-2 gap-8 print-avoid-break text-xs">
        <div>
          <p className="font-semibold text-slate-700">Customer Acceptance</p>
          <div className="h-14" />
          <p className="border-t border-slate-400 pt-1 text-slate-600">
            Authorized Signature & Seal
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
