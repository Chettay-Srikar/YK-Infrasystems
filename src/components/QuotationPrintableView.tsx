import type { CompanySettings, Customer, Generator, Quotation, QuotationItem } from '../types/database'
import { buildCustomerAddressView } from '../lib/addressFormat'
import { buildDefaultQuotationTerms, YK_COMPANY_DEFAULTS } from '../lib/ykQuotationDefaults'

interface QuotationPrintableViewProps {
  quotation: Quotation
  items: QuotationItem[]
  customer: Customer | null
  generator: Generator | null
  company: CompanySettings | null
}

const MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

function formatINR(value: number | string | null | undefined): string {
  const num = Number(value ?? 0)
  if (Number.isNaN(num)) return '0.00'
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

function toISTYmd(ts: string): string {
  const date = new Date(ts)
  if (Number.isNaN(date.getTime())) return ts.slice(0, 10)
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

/** Formats YYYY-MM-DD or ISO timestamp as DD/Mon/YYYY (e.g. 31/Oct/2026) matching the reference PDF header */
function formatSlashDate(value: string | null | undefined): string {
  if (!value) return '—'
  const ymd = value.length > 10 ? toISTYmd(value) : value.slice(0, 10)
  const parts = ymd.split('-')
  if (parts.length !== 3) return value
  const year = parts[0]
  const monthIdx = Number(parts[1]) - 1
  const day = parts[2].padStart(2, '0')
  const mon = MONTHS_SHORT[monthIdx]
  if (!mon) return value
  return `${day}/${mon}/${year}`
}

/** Formats YYYY-MM-DD as DD-Mon-YY (e.g. 01-Nov-26) matching the reference PDF schedule */
function formatShortDashDate(ymd: string | null | undefined): string {
  if (!ymd) return '—'
  const parts = ymd.slice(0, 10).split('-')
  if (parts.length !== 3) return ymd
  const shortYear = parts[0].slice(-2)
  const monthIdx = Number(parts[1]) - 1
  const day = parts[2].padStart(2, '0')
  const mon = MONTHS_SHORT[monthIdx]
  if (!mon) return ymd
  return `${day}-${mon}-${shortYear}`
}

function stripLeadingNumber(term: string): string {
  return term.replace(/^\s*\d+\s*[).:-]\s*/, '').trim()
}

export function QuotationPrintableView({
  quotation,
  items,
  customer,
  generator,
  company,
}: QuotationPrintableViewProps) {
  // Company header & official YK Infra Systems defaults
  const companyName = company?.company_name?.trim() || YK_COMPANY_DEFAULTS.companyName
  const companyPhone = company?.phone?.trim() || YK_COMPANY_DEFAULTS.phone
  const companyGst = company?.gst_no?.trim() || YK_COMPANY_DEFAULTS.gstNo
  const companyAddress =
    company?.address?.trim() ||
    `${YK_COMPANY_DEFAULTS.addressLine1}\n${YK_COMPANY_DEFAULTS.addressLine2}`
  const dealerLine = company?.dealer_line?.trim() || YK_COMPANY_DEFAULTS.dealerLine

  // Bank details (prefer company_settings when populated, fall back to official YK bank details)
  const bankAccountNo = company?.bank_account_no?.trim() || YK_COMPANY_DEFAULTS.bank.accountNo
  const bankAccountName = company?.bank_account_name?.trim() || YK_COMPANY_DEFAULTS.bank.accountName
  const bankName = company?.bank_name?.trim() || YK_COMPANY_DEFAULTS.bank.bankName
  const bankBranch = company?.bank_branch?.trim() || YK_COMPANY_DEFAULTS.bank.branch
  const bankIfsc = company?.bank_ifsc?.trim() || YK_COMPANY_DEFAULTS.bank.ifsc

  // Terms resolution: quotation.terms -> company.default_terms -> official default terms matched to schedule
  const savedQuotationTerms = Array.isArray(quotation.terms)
    ? quotation.terms.map((t) => String(t).trim()).filter((t) => t.length > 0)
    : []
  const savedCompanyTerms = Array.isArray(company?.default_terms)
    ? company.default_terms.map((t) => String(t).trim()).filter((t) => t.length > 0)
    : []

  const termsList =
    savedQuotationTerms.length > 0
      ? savedQuotationTerms
      : savedCompanyTerms.length > 0
        ? savedCompanyTerms
        : buildDefaultQuotationTerms(quotation.visits_count, quotation.duration_months)

  // Customer & contact details (deduplicated address rendering; stored customer data untouched)
  const contactPerson = quotation.contact_person?.trim() || customer?.contact_person?.trim() || ''
  const contactPhone = quotation.contact_phone?.trim() || customer?.phone?.trim() || ''
  const customerAddressView = buildCustomerAddressView(customer)

  // Generator details: Engine Number (serial_number), Model (model only, no manufacturer), KVA
  const engineNumber = generator?.serial_number?.trim() || '—'
  const generatorModelOnly = generator?.model?.trim() || '—'
  const generatorKva =
    generator?.kva !== null && generator?.kva !== undefined ? `${generator.kva} KVA` : '—'

  // Quotation issue/created date (use DB created_at; never AMC start_date/end_date)
  const quotationIssueDate = quotation.created_at || quotation.quote_date

  // Financial & GST calculations (using authoritative DB totals)
  const taxRate = Number(quotation.tax_rate ?? 0)
  const halfTaxRate = taxRate / 2
  const totalTaxAmount =
    Math.round((Number(quotation.cgst ?? 0) + Number(quotation.sgst ?? 0) + Number(quotation.igst ?? 0)) * 100) /
    100

  const visitsLabel = `${String(quotation.visits_count).padStart(2, '0')} Visits`
  const durationLabel = `${quotation.duration_months} ${quotation.duration_months === 1 ? 'Month' : 'Months'}`
  const termsSerialNo = items.length + 1

  return (
    <article
      data-testid="yk-quotation-pdf-sheet"
      className="print-sheet mx-auto w-full max-w-[210mm] bg-white text-black text-[12px] leading-[1.35] font-sans shadow-sm print:shadow-none"
    >
      {/*
        Outer table repeats the official YK Infra Systems header (<thead>) at the top of every page.
        Seamless inner tables share the exact 6-column grid so:
          - Single-page quotations match the approved master layout pixel-for-pixel.
          - Multi-page quotations automatically repeat BOTH the company header AND the pricing table
            column headings (S.NO | Particulars | Amount Rs. | TAX Rs. | Total Rs.) when line items
            span across pages, without repeating pricing headings on terms/footer-only pages.
      */}
      <table className="yk-quotation-outer-table w-full border-collapse table-fixed">
        {/* REPEATING OFFICIAL COMPANY HEADER */}
        <thead className="print-repeat-header">
          <tr>
            <th className="border border-black p-0 text-left font-normal bg-white">
              {/* Top Company Header Band */}
              <div className="px-3 pt-2.5 pb-2 flex items-start justify-between gap-3">
                {/* Upper-left Official Local Logo */}
                <div className="shrink-0 pt-0.5">
                  <img
                    src={YK_COMPANY_DEFAULTS.logoPath}
                    alt="YK Infra Systems Logo"
                    className="h-[68px] w-auto object-contain block"
                  />
                </div>

                {/* Center Company Name & Address Strip */}
                <div className="flex-1 min-w-0 text-center">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 text-center">
                      <h1
                        className="text-[24px] sm:text-[26px] font-black italic tracking-wide text-black uppercase leading-none"
                        style={{ textShadow: '1px 1px 0px rgba(0,0,0,0.18)' }}
                      >
                        {companyName}
                      </h1>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-[17px] sm:text-[18px] font-extrabold tracking-tight text-[#2f6f5e] leading-none whitespace-nowrap">
                        M: {companyPhone}
                      </p>
                    </div>
                  </div>

                  <div className="mt-1.5 flex flex-wrap sm:flex-nowrap items-end justify-between gap-2">
                    <div className="flex-1 bg-[#e9f5d8] px-2.5 py-1 text-[10.5px] font-semibold text-black leading-[1.3] text-center whitespace-pre-line">
                      {companyAddress}
                    </div>
                    <div className="shrink-0 text-right pb-0.5">
                      <p className="text-[11.5px] font-semibold text-black whitespace-nowrap">
                        GST NO : {companyGst}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Dealer & Business Designation Band */}
              <div className="border-t border-black px-3 py-1.5 text-[11.5px] leading-[1.35] text-black">
                <p className="font-normal">{dealerLine}</p>
                <div className="flex justify-end pr-10 sm:pr-24">
                  <span className="font-semibold text-black">
                    {YK_COMPANY_DEFAULTS.businessDesignation}
                  </span>
                </div>
              </div>
            </th>
          </tr>
        </thead>

        <tbody>
          <tr>
            <td className="p-0 border-0 align-top">
              {/* SECTION 1: QUOTATION HEADER, CUSTOMER, GENERATOR & AMC SCHEDULE */}
              <table className="yk-quotation-table w-full border-collapse table-fixed -mt-[1px]">
                <colgroup>
                  <col style={{ width: '5%' }} />
                  <col style={{ width: '38%' }} />
                  <col style={{ width: '14%' }} />
                  <col style={{ width: '13%' }} />
                  <col style={{ width: '13%' }} />
                  <col style={{ width: '17%' }} />
                </colgroup>
                <tbody>
                  {/* QUOTATION HEADER ROW */}
          <tr className="print-avoid-break">
            <td colSpan={2} className="border border-black px-3 py-2 text-center font-bold">
              <span>Quotation No:&nbsp;&nbsp;</span>
              <span>{quotation.quotation_no}</span>
              {quotation.version > 1 && (
                <span className="font-semibold"> (v{quotation.version})</span>
              )}
            </td>
            <td
              colSpan={3}
              className="border border-black px-2 py-2 text-center font-semibold uppercase text-[11.5px] leading-snug"
            >
              QUOTATION FOR DGSET ANNUAL MAINTENANCE CONTRACT
            </td>
            <td className="border border-black px-1.5 py-2 text-center font-bold whitespace-nowrap text-[11px]">
              Date: {formatSlashDate(quotationIssueDate)}
            </td>
          </tr>

          {/* CUSTOMER DETAILS HEADER */}
          <tr className="print-avoid-break">
            <td colSpan={2} className="border border-black px-3 py-1 text-center font-medium">
              Customer Name &amp; Address
            </td>
            <td colSpan={4} className="border border-black px-3 py-1 text-center font-medium">
              CONTACT PERSON NAME &amp; CONTACT NO :
            </td>
          </tr>

          {/* CUSTOMER DETAILS BODY */}
          <tr className="print-avoid-break">
            <td
              colSpan={2}
              className="border border-black px-3 py-2 align-top font-bold text-[11.5px] leading-[1.45] break-words"
            >
              <p>{customer?.name || '—'}</p>
              {customerAddressView.singleColumnLines.map((line, idx) => (
                <p key={idx} className="whitespace-pre-line">
                  {line}
                </p>
              ))}
              {customer?.gst_no && (
                <p className="font-semibold text-[11px] mt-0.5">GST NO: {customer.gst_no}</p>
              )}
            </td>
            <td
              colSpan={4}
              className="border border-black px-3 py-2 align-middle text-center font-bold text-[12px] break-words"
            >
              {contactPerson && <p className="mb-1">{contactPerson}</p>}
              <p>CONTACT NO : {contactPhone || '—'}</p>
            </td>
          </tr>

          {/* ENGINE DETAILS HEADER (directly above AMC VISITS) */}
          <tr className="print-avoid-break">
            <td colSpan={2} className="border border-black px-2 py-1 text-center font-medium">
              Engine Number :
            </td>
            <td colSpan={2} className="border border-black px-2 py-1 text-center font-medium">
              Model
            </td>
            <td colSpan={2} className="border border-black px-2 py-1 text-center font-medium">
              KVA
            </td>
          </tr>

          {/* ENGINE DETAILS VALUES */}
          <tr className="print-avoid-break">
            <td
              colSpan={2}
              data-testid="yk-quotation-engine-number-cell"
              className="border border-black px-2 py-1 text-center font-semibold break-words"
            >
              {engineNumber}
            </td>
            <td
              colSpan={2}
              data-testid="yk-quotation-model-cell"
              className="border border-black px-2 py-1 text-center font-semibold break-words"
            >
              {generatorModelOnly}
            </td>
            <td
              colSpan={2}
              data-testid="yk-quotation-kva-cell"
              className="border border-black px-2 py-1 text-center font-semibold"
            >
              {generatorKva}
            </td>
          </tr>

          {/* AMC SCHEDULE HEADER */}
          <tr className="print-avoid-break">
            <td colSpan={2} className="border border-black px-2 py-1.5 text-center font-medium">
              AMC VISITS
            </td>
            <td className="border border-black px-1.5 py-1.5 text-center font-medium text-[11px]">
              AMC Start Date
            </td>
            <td className="border border-black px-1.5 py-1.5 text-center font-medium text-[11px] leading-tight">
              From the Date of Payment
            </td>
            <td className="border border-black px-1.5 py-1.5 text-center font-medium text-[11px]">
              CAMC End Date
            </td>
            <td className="border border-black px-1.5 py-1.5 text-center font-bold text-[11px]">
              Duration
            </td>
          </tr>

                  {/* AMC SCHEDULE VALUES */}
                  <tr className="print-avoid-break">
                    <td colSpan={2} className="border border-black px-2 py-1.5 text-center font-semibold">
                      {visitsLabel}
                    </td>
                    <td className="border border-black px-1.5 py-1.5 text-center font-bold whitespace-nowrap">
                      {formatShortDashDate(quotation.start_date)}
                    </td>
                    <td className="border border-black px-1.5 py-1.5 text-center text-[11px]" />
                    <td className="border border-black px-1.5 py-1.5 text-center font-bold whitespace-nowrap">
                      {formatShortDashDate(quotation.end_date)}
                    </td>
                    <td className="border border-black px-1.5 py-1.5 text-center font-bold whitespace-nowrap">
                      {durationLabel}
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* SECTION 2: PRICING TABLE (REPEATS COLUMN HEADINGS AUTOMATICALLY ACROSS PAGES) */}
              <table className="yk-quotation-table w-full border-collapse table-fixed -mt-[1px]">
                <colgroup>
                  <col style={{ width: '5%' }} />
                  <col style={{ width: '38%' }} />
                  <col style={{ width: '14%' }} />
                  <col style={{ width: '13%' }} />
                  <col style={{ width: '13%' }} />
                  <col style={{ width: '17%' }} />
                </colgroup>
                <thead className="print-repeat-header">
                  {/* PRICING TABLE HEADER */}
                  <tr className="print-avoid-break bg-white">
                    <th className="border border-black px-1.5 py-1.5 text-center font-semibold">S.NO</th>
                    <th colSpan={2} className="border border-black px-3 py-1.5 text-center font-semibold">
                      Particulars
                    </th>
                    <th className="border border-black px-2 py-1.5 text-center font-semibold leading-tight">
                      Amount Rs.
                    </th>
                    <th className="border border-black px-2 py-1.5 text-center font-semibold">TAX Rs.</th>
                    <th className="border border-black px-2 py-1.5 text-center font-semibold">Total Rs.</th>
                  </tr>
                </thead>
                <tbody>

          {/* PRICING LINE ITEMS */}
          {items.length === 0 ? (
            <tr className="print-avoid-break">
              <td className="border border-black px-1.5 py-3 text-center">—</td>
              <td colSpan={2} className="border border-black px-3 py-3 text-neutral-600">
                No line items listed.
              </td>
              <td className="border border-black px-2 py-3 text-right">0.00</td>
              <td className="border border-black px-2 py-3 text-center">{taxRate}%</td>
              <td className="border border-black px-2 py-3 text-right">0.00</td>
            </tr>
          ) : (
            items.map((item, idx) => {
              const baseAmt = Number(item.amount ?? 0)
              const lineTax = Math.round(baseAmt * (taxRate / 100) * 100) / 100
              const lineTotal = Math.round((baseAmt + lineTax) * 100) / 100

              return (
                <tr key={item.id} className="print-avoid-break">
                  <td className="border border-black px-1.5 py-2 text-center align-top">
                    {idx + 1}
                  </td>
                  <td
                    colSpan={2}
                    className="border border-black px-3 py-2 align-top whitespace-pre-wrap break-words"
                  >
                    {item.description}
                  </td>
                  <td className="border border-black px-2 py-2 text-right align-top whitespace-nowrap">
                    {formatINR(baseAmt)}
                  </td>
                  <td className="border border-black px-2 py-2 text-center align-top whitespace-nowrap">
                    <div>{taxRate}%</div>
                    <div className="text-[10px] text-neutral-700">{formatINR(lineTax)}</div>
                  </td>
                  <td className="border border-black px-2 py-2 text-right align-top font-semibold whitespace-nowrap">
                    {formatINR(lineTotal)}
                  </td>
                </tr>
              )
            })
          )}

                  {/* SUBTOTAL, GST & GRAND TOTAL SUMMARY ROW */}
                  <tr className="print-avoid-break bg-neutral-50/70">
                    <td className="border border-black px-1.5 py-1.5" />
                    <td colSpan={2} className="border border-black px-3 py-1.5 text-right font-bold">
                      <span>Total </span>
                      <span className="font-normal text-[10.5px] text-neutral-700">
                        (
                        {quotation.gst_type === 'intra_state'
                          ? `CGST ${halfTaxRate}%: ₹${formatINR(quotation.cgst)} + SGST ${halfTaxRate}%: ₹${formatINR(quotation.sgst)}`
                          : `IGST ${taxRate}%: ₹${formatINR(quotation.igst)}`}
                        )
                      </span>
                    </td>
                    <td className="border border-black px-2 py-1.5 text-right font-bold whitespace-nowrap">
                      {formatINR(quotation.subtotal)}
                    </td>
                    <td className="border border-black px-2 py-1.5 text-right font-bold whitespace-nowrap">
                      {formatINR(totalTaxAmount)}
                    </td>
                    <td className="border border-black px-2 py-1.5 text-right font-bold whitespace-nowrap">
                      ₹ {formatINR(quotation.total)}
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* SECTION 3: TERMS & CONDITIONS AND FOOTER */}
              <table className="yk-quotation-table w-full border-collapse table-fixed -mt-[1px]">
                <colgroup>
                  <col style={{ width: '5%' }} />
                  <col style={{ width: '38%' }} />
                  <col style={{ width: '14%' }} />
                  <col style={{ width: '13%' }} />
                  <col style={{ width: '13%' }} />
                  <col style={{ width: '17%' }} />
                </colgroup>
                <tbody>

          {/* SPACER ROW MATCHING ORIGINAL TABLE */}
          <tr className="print-avoid-break">
            <td className="border border-black h-4" />
            <td colSpan={2} className="border border-black h-4" />
            <td className="border border-black h-4" />
            <td className="border border-black h-4" />
            <td className="border border-black h-4" />
          </tr>

          {/* TERMS & CONDITIONS HEADING ROW */}
          <tr className="print-avoid-break">
            <td className="border border-black px-1.5 py-1.5 text-center font-semibold">
              {termsSerialNo}
            </td>
            <td colSpan={2} className="border border-black px-3 py-1.5 font-bold">
              Pls find the terms &amp; Conditions:
            </td>
            <td className="border border-black" />
            <td className="border border-black" />
            <td className="border border-black" />
          </tr>

          {/* TERMS & CONDITIONS ROWS */}
          {termsList.map((term, idx) => (
            <tr key={idx} className="print-avoid-break">
              <td className="border border-black px-1.5 py-1.5" />
              <td colSpan={2} className="border border-black px-3 py-1.5 break-words">
                {idx + 1}) {stripLeadingNumber(term)}
              </td>
              <td className="border border-black" />
              <td className="border border-black" />
              <td className="border border-black" />
            </tr>
          ))}

          {/* BOTTOM CLOSING SPACER ROW BEFORE FOOTER */}
          <tr className="print-avoid-break">
            <td className="border border-black h-4" />
            <td colSpan={2} className="border border-black h-4" />
            <td className="border border-black h-4" />
            <td className="border border-black h-4" />
            <td className="border border-black h-4" />
          </tr>

                  {/* FOOTER: AUTHORISED SIGNATORY (LEFT) & BANK ACCOUNT DETAILS (RIGHT) */}
                  <tr className="print-avoid-break">
                    <td colSpan={6} className="border border-black px-5 py-4 align-top">
                      <div className="grid grid-cols-2 gap-8 items-start">
                        {/* Left Side: Signatory */}
                        <div className="flex flex-col justify-between min-h-[115px]">
                          <p className="font-bold text-[12px]">
                            For : {YK_COMPANY_DEFAULTS.signatoryCompanyName}
                          </p>
                          <p className="text-[12px] font-medium mt-14">Authorised Signatory</p>
                        </div>

                        {/* Right Side: Account Details */}
                        <div className="text-[11.5px] leading-[1.55] pl-4 sm:pl-10">
                          <p className="font-bold mb-2">Account Details:</p>
                          <p>ACCOUNT NUMBER: {bankAccountNo}</p>
                          <p>NAME: {bankAccountName}</p>
                          <p>BANK NAME: {bankName}</p>
                          <p>BRANCH: {bankBranch}</p>
                          <p>IFSC CODE: {bankIfsc}</p>
                        </div>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </td>
          </tr>
        </tbody>
      </table>
    </article>
  )
}
