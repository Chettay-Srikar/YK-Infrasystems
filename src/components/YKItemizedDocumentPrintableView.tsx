import { buildCustomerAddressView } from '../lib/addressFormat'
import { amountToIndianWords, derivePaymentSummary, formatINR } from '../lib/currency'
import { round2 } from '../lib/documentPricing'
import { YK_COMPANY_DEFAULTS } from '../lib/ykQuotationDefaults'
import type {
  CompanySettings,
  Customer,
  Generator,
  GstType,
  Payment,
} from '../types/database'

export interface YKItemizedLineRow {
  key: string
  srNo: number
  description: string
  subDescription?: string
  partNo: string
  hsn: string
  qty: number
  unitRate: number
  totalValue: number
  taxRate: number
  taxAmount: number
}

export interface YKItemizedDocumentPrintableViewProps {
  testId: string
  customerPartitionTestId: string
  termsTableTestId: string
  documentTitle: 'INVOICE' | 'QUOTATION'
  documentNoLabel: 'Invoice No:' | 'Quotation No:'
  documentNo: string
  documentDateLabel: 'Invoice Date:' | 'Quotation Date:'
  documentDate: string
  validUntilLabel?: string | null
  serviceTypeLabel?: string | null
  customer: Customer | null
  contactPersonOverride?: string | null
  contactPhoneOverride?: string | null
  customerGstOverride?: string | null
  generator: Generator | null
  company: CompanySettings | null
  rows: YKItemizedLineRow[]
  subtotal: number
  taxRate: number
  gstType: GstType
  cgst: number
  sgst: number
  igst: number
  total: number
  termsList: string[]
  remarksNote?: string | null
  paymentTermsNote?: string | null
  payments?: Payment[]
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

/** Formats timestamp or YYYY-MM-DD as DD-Mon-YY (e.g. 13-Dec-26) matching the approved YK template */
export function formatYKDocumentShortDate(ts: string | null | undefined): string {
  if (!ts) return '—'
  const ymd = ts.length > 10 ? toISTYmd(ts) : ts.slice(0, 10)
  const parts = ymd.split('-')
  if (parts.length !== 3) return ymd
  const shortYear = parts[0].slice(-2)
  const monthIdx = Number(parts[1]) - 1
  const day = parts[2].padStart(2, '0')
  const mon = MONTHS_SHORT[monthIdx]
  if (!mon) return ymd
  return `${day}-${mon}-${shortYear}`
}

function formatQty(value: number | string | null | undefined): string {
  const num = Number(value ?? 0)
  if (Number.isNaN(num)) return '0.00'
  return num.toFixed(2)
}

function formatPlainDecimal(value: number | string | null | undefined): string {
  const num = Number(value ?? 0)
  if (Number.isNaN(num)) return '0.00'
  return num.toFixed(2)
}

function stripLeadingNumber(term: string): string {
  return term.replace(/^\s*\d+\s*[).:-]\s*/, '').trim()
}

function renderFormattedTermText(rawTerm: string) {
  const cleaned = stripLeadingNumber(rawTerm)
  const colonIdx = cleaned.indexOf(':')
  if (colonIdx > 0 && colonIdx <= 35) {
    const label = cleaned.slice(0, colonIdx + 1)
    const rest = cleaned.slice(colonIdx + 1)
    return (
      <>
        <strong className="font-bold">{label}</strong>
        {rest}
      </>
    )
  }
  return cleaned
}

function formatGrandTotalInWords(amount: number | string | null | undefined): string {
  const words = amountToIndianWords(amount)
  const withoutTrailing = words.replace(/\s+Rupees?\s+Only$/i, '').replace(/\s+Only$/i, '')
  return `Rupees ${withoutTrailing} only.`
}

/**
 * Shared printable A4 layout used identically by BOTH Repair Invoices (`INVOICE`)
 * and Normal Quotations (`QUOTATION`) so layout, borders, column widths, typography,
 * GST summary, Terms & Conditions, Bank Details, and pagination stay 100% consistent.
 */
export function YKItemizedDocumentPrintableView({
  testId,
  customerPartitionTestId,
  termsTableTestId,
  documentTitle,
  documentNoLabel,
  documentNo,
  documentDateLabel,
  documentDate,
  validUntilLabel,
  serviceTypeLabel,
  customer,
  contactPersonOverride,
  contactPhoneOverride,
  customerGstOverride,
  generator,
  company,
  rows,
  subtotal,
  taxRate,
  gstType,
  cgst,
  sgst,
  igst,
  total,
  termsList,
  remarksNote,
  paymentTermsNote,
  payments = [],
}: YKItemizedDocumentPrintableViewProps) {
  const companyName = company?.company_name?.trim() || YK_COMPANY_DEFAULTS.signatoryCompanyName
  const companyAddress =
    company?.address?.trim() ||
    '8-3-5/4/40, FlatNo. 204, Dhanalaxmi Appartments, Street No: 4, Edaiah Nagar Colony, Hema Nagar, Boduppal, Hyderabad Pin-500 039'
  const companyGst = company?.gst_no?.trim() || YK_COMPANY_DEFAULTS.gstNo

  const bankAccountNo = company?.bank_account_no?.trim() || YK_COMPANY_DEFAULTS.bank.accountNo
  const bankAccountName = company?.bank_account_name?.trim() || YK_COMPANY_DEFAULTS.bank.accountName
  const bankName = company?.bank_name?.trim() || YK_COMPANY_DEFAULTS.bank.bankName
  const bankBranch = company?.bank_branch?.trim() || YK_COMPANY_DEFAULTS.bank.branch
  const bankIfsc = company?.bank_ifsc?.trim() || YK_COMPANY_DEFAULTS.bank.ifsc

  const halfTaxRate = taxRate / 2
  const totalTax = round2(cgst + sgst + igst)
  const { amountPaid, balanceDue } = derivePaymentSummary(total, payments)

  const engineNoLabel = generator?.serial_number?.trim() || ''
  const kvaLabel =
    generator?.kva !== null && generator?.kva !== undefined ? `${generator.kva}KVA` : '—'
  const makeLabel = [generator?.manufacturer, generator?.model].filter(Boolean).join(' ') || '—'

  const customerName = customer?.name?.trim() || '—'
  const customerAddressView = buildCustomerAddressView(customer)
  const contactPerson = contactPersonOverride?.trim() || customer?.contact_person?.trim() || ''
  const contactPhone = contactPhoneOverride?.trim() || customer?.phone?.trim() || ''
  const customerGst = customerGstOverride?.trim() || customer?.gst_no?.trim() || ''

  const totalQty = rows.reduce((sum, r) => sum + r.qty, 0)
  const totalUnitAmount = round2(rows.reduce((sum, r) => sum + r.unitRate, 0))
  const taxColumnGroupTitle =
    gstType === 'inter_state'
      ? 'Tax (IGST)'
      : taxRate > 0
        ? 'Tax (CGST+SGST)'
        : 'Tax (CGST)'

  return (
    <article
      data-testid={testId}
      className="print-sheet mx-auto w-full max-w-[210mm] bg-white text-black text-[11px] leading-[1.35] font-sans shadow-sm print:shadow-none"
    >
      {/*
        Outer table repeats the official 3-column YK Infra Systems header (<thead>)
        on every page when line items span multiple pages.
      */}
      <table className="yk-invoice-outer-table w-full border-collapse table-fixed">
        {/* REPEATING 3-COLUMN COMPANY & DOCUMENT HEADER */}
        <thead className="print-repeat-header">
          <tr>
            <th className="border-[1.5px] border-black p-0 text-left font-normal bg-white">
              <div className="grid grid-cols-12">
                {/* LEFT COLUMN: LOGO + SERVICE / GENERATOR METADATA */}
                <div className="col-span-5 border-r-[1.5px] border-black flex flex-col justify-between">
                  <div className="px-2.5 pt-2 pb-1">
                    <img
                      src={YK_COMPANY_DEFAULTS.logoPath}
                      alt="YK Infra Systems Logo"
                      className="h-[58px] w-auto object-contain block"
                    />
                  </div>

                  <table className="w-full border-collapse text-[10.5px]">
                    <colgroup>
                      <col style={{ width: '34%' }} />
                      <col style={{ width: '66%' }} />
                    </colgroup>
                    <tbody>
                      <tr>
                        <td className="px-2 py-0.5 font-normal align-bottom whitespace-nowrap">
                          Service Type:
                        </td>
                        <td className="px-1.5 py-0.5 font-bold uppercase border-b border-black break-words">
                          {serviceTypeLabel || (documentTitle === 'QUOTATION' ? 'SPARE PARTS / SERVICE' : 'REPAIR SERVICE')}
                        </td>
                      </tr>
                      <tr>
                        <td className="px-2 py-0.5 font-normal align-bottom whitespace-nowrap">
                          Engine No:
                        </td>
                        <td className="px-1.5 py-0.5 font-semibold border-b border-black break-words min-h-[16px]">
                          {engineNoLabel || '\u00A0'}
                        </td>
                      </tr>
                      <tr>
                        <td className="px-2 py-0.5 font-normal whitespace-nowrap">KVA</td>
                        <td className="px-1.5 py-0.5 font-bold uppercase">{kvaLabel}</td>
                      </tr>
                      <tr>
                        <td className="px-2 py-0.5 pb-1 font-normal whitespace-nowrap">Make</td>
                        <td className="px-1.5 py-0.5 pb-1 font-bold break-words">{makeLabel}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* CENTER COLUMN: COMPANY NAME, ADDRESS & GSTIN */}
                <div className="col-span-4 border-r-[1.5px] border-black px-2.5 py-3 flex flex-col items-center justify-center text-center">
                  <h1 className="text-[15px] font-bold tracking-wide text-black uppercase leading-snug">
                    {companyName}
                  </h1>
                  <p className="mt-1 text-[11px] font-bold text-black leading-[1.35] whitespace-pre-line">
                    {companyAddress}
                  </p>
                  <p className="mt-1.5 text-[11.5px] font-bold text-black">
                    GSTIN: {companyGst}
                  </p>
                </div>

                {/* RIGHT COLUMN: DOCUMENT NUMBER & DATES */}
                <div className="col-span-3 px-2.5 py-3 flex flex-col justify-center text-[10.5px]">
                  <div className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-normal whitespace-nowrap">{documentNoLabel}</span>
                      <span className="font-semibold text-right break-all">{documentNo}</span>
                    </div>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-normal whitespace-nowrap">{documentDateLabel}</span>
                      <span className="font-semibold text-right whitespace-nowrap">
                        {documentDate}
                      </span>
                    </div>
                    {validUntilLabel && (
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-normal whitespace-nowrap">Valid Until:</span>
                        <span className="font-semibold text-right whitespace-nowrap">
                          {validUntilLabel}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </th>
          </tr>
        </thead>

        <tbody>
          <tr>
            <td className="p-0 border-0 align-top">
              {/* THIN SEPARATOR BAND + 2-COLUMN CUSTOMER ADDRESS BLOCK + DOCUMENT TITLE */}
              <table className="w-full border-collapse table-fixed -mt-[1.5px]">
                <colgroup>
                  <col style={{ width: '50%' }} />
                  <col style={{ width: '50%' }} />
                </colgroup>
                <tbody>
                  {/* Thin blank horizontal separator strip matching reference */}
                  <tr className="print-avoid-break">
                    <td colSpan={2} className="border-x-[1.5px] border-y-[1.5px] border-black h-3" />
                  </tr>

                  {/* Customer Address (Left) | Vertical Partition | Service Location / Contact Details (Right) */}
                  {customerAddressView.hasDistinctServiceLocation ? (
                    <tr className="print-avoid-break" data-testid={customerPartitionTestId}>
                      <td className="border-l-[1.5px] border-r-[1.5px] border-b-[1.5px] border-black px-2.5 py-2 align-top">
                        <div className="min-h-[68px] space-y-0.5 text-[11px] font-bold leading-[1.4] break-words">
                          <p className="text-[9.5px] uppercase tracking-wide text-neutral-700 font-semibold">
                            Billing Address
                          </p>
                          <p className="uppercase">{customerName}</p>
                          {customerAddressView.billingLines.map((line, idx) => (
                            <p key={idx} className="whitespace-pre-line">
                              {line}
                            </p>
                          ))}
                          {customerGst && (
                            <p className="text-[10px] font-semibold pt-0.5">
                              GSTIN: {customerGst}
                            </p>
                          )}
                        </div>
                      </td>
                      <td className="border-r-[1.5px] border-b-[1.5px] border-black px-2.5 py-2 align-top">
                        <div className="min-h-[68px] space-y-0.5 text-[11px] font-bold leading-[1.4] break-words">
                          <p className="text-[9.5px] uppercase tracking-wide text-neutral-700 font-semibold">
                            Service Location
                          </p>
                          <p className="whitespace-pre-line uppercase">
                            {customerAddressView.serviceLocation}
                          </p>
                          {(contactPerson || contactPhone) && (
                            <p className="text-[10px] font-semibold pt-1">
                              {[contactPerson, contactPhone ? `Contact: ${contactPhone}` : '']
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          )}
                        </div>
                      </td>
                    </tr>
                  ) : (
                    <tr className="print-avoid-break" data-testid={customerPartitionTestId}>
                      <td className="border-l-[1.5px] border-r-[1.5px] border-b-[1.5px] border-black px-2.5 py-2 align-top">
                        <div className="min-h-[64px] space-y-0.5 text-[11px] font-bold leading-[1.4] break-words">
                          <p className="uppercase">{customerName}</p>
                          {customerAddressView.billingLines.map((line, idx) => (
                            <p key={idx} className="whitespace-pre-line">
                              {line}
                            </p>
                          ))}
                          {customerGst && (
                            <p className="text-[10px] font-semibold pt-0.5">
                              GSTIN: {customerGst}
                            </p>
                          )}
                        </div>
                      </td>
                      <td className="border-r-[1.5px] border-b-[1.5px] border-black px-2.5 py-2 align-top">
                        <div className="min-h-[64px] space-y-0.5 text-[10.5px] font-semibold leading-[1.45] break-words">
                          {contactPerson && <p className="font-bold text-[11px]">{contactPerson}</p>}
                          {contactPhone && <p>Contact No: {contactPhone}</p>}
                          {!contactPerson && !contactPhone && <p>&nbsp;</p>}
                        </div>
                      </td>
                    </tr>
                  )}

                  {/* Centered Bold Document Title Banner ("INVOICE" or "QUOTATION") */}
                  <tr className="print-avoid-break">
                    <td
                      colSpan={2}
                      className="border-x-[1.5px] border-b-[1.5px] border-black py-1 text-center font-bold text-[13.5px] tracking-wider uppercase"
                    >
                      {documentTitle}
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* ITEMIZED TABLE WITH AUTOMATICALLY REPEATING COLUMN HEADERS ACROSS PAGES */}
              <table className="yk-quotation-table w-full border-collapse table-fixed -mt-[1.5px]">
                <colgroup>
                  <col style={{ width: '5.5%' }} />
                  <col style={{ width: '29.5%' }} />
                  <col style={{ width: '14%' }} />
                  <col style={{ width: '9%' }} />
                  <col style={{ width: '7%' }} />
                  <col style={{ width: '9.5%' }} />
                  <col style={{ width: '10.5%' }} />
                  <col style={{ width: '6.5%' }} />
                  <col style={{ width: '8.5%' }} />
                </colgroup>
                <thead className="print-repeat-header">
                  <tr className="print-avoid-break bg-white">
                    <th
                      rowSpan={2}
                      className="border-l-[1.5px] border-r border-y border-black px-1 py-1 text-center font-bold text-[10.5px]"
                    >
                      Sr. No.
                    </th>
                    <th
                      rowSpan={2}
                      className="border border-black px-1.5 py-1 text-center font-bold text-[10.5px]"
                    >
                      Description
                    </th>
                    <th
                      rowSpan={2}
                      className="border border-black px-1 py-1 text-center font-bold text-[10.5px]"
                    >
                      Part No.
                    </th>
                    <th
                      rowSpan={2}
                      className="border border-black px-1 py-1 text-center font-bold text-[10.5px]"
                    >
                      HSN
                    </th>
                    <th
                      rowSpan={2}
                      className="border border-black px-1 py-1 text-center font-bold text-[10.5px]"
                    >
                      Qty.
                    </th>
                    <th
                      rowSpan={2}
                      className="border border-black px-1 py-1 text-center font-bold text-[10.5px]"
                    >
                      Amount
                    </th>
                    <th
                      rowSpan={2}
                      className="border border-black px-1 py-1 text-center font-bold text-[10.5px]"
                    >
                      Total Value
                    </th>
                    <th
                      colSpan={2}
                      className="border-r-[1.5px] border-l border-y border-black px-1 py-0.5 text-center font-bold text-[10px]"
                    >
                      {taxColumnGroupTitle}
                    </th>
                  </tr>
                  <tr className="print-avoid-break bg-white">
                    <th className="border border-black px-1 py-0.5 text-center font-bold text-[10px]">
                      Rate
                    </th>
                    <th className="border-r-[1.5px] border-l border-y border-black px-1 py-0.5 text-center font-bold text-[10px]">
                      Amount
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 ? (
                    <tr className="print-avoid-break">
                      <td
                        colSpan={9}
                        className="border-x-[1.5px] border-y border-black px-3 py-4 text-center text-neutral-600"
                      >
                        No line items listed.
                      </td>
                    </tr>
                  ) : (
                    rows.map((row) => (
                      <tr key={row.key} className="print-avoid-break">
                        <td className="border-l-[1.5px] border-r border-y border-black px-1 py-1 text-center align-top">
                          {row.srNo}
                        </td>
                        <td className="border border-black px-1.5 py-1 align-top break-words">
                          <div className="leading-snug">{row.description}</div>
                          {row.subDescription && (
                            <div className="text-[9.5px] text-neutral-700 leading-tight mt-0.5">
                              {row.subDescription}
                            </div>
                          )}
                        </td>
                        <td className="border border-black px-1 py-1 text-center align-top break-all text-[10px]">
                          {row.partNo}
                        </td>
                        <td className="border border-black px-1 py-1 text-center align-top break-all text-[10px]">
                          {row.hsn}
                        </td>
                        <td className="border border-black px-1 py-1 text-right align-top whitespace-nowrap">
                          {formatQty(row.qty)}
                        </td>
                        <td className="border border-black px-1 py-1 text-right align-top whitespace-nowrap">
                          {formatPlainDecimal(row.unitRate)}
                        </td>
                        <td className="border border-black px-1 py-1 text-right align-top whitespace-nowrap">
                          {formatPlainDecimal(row.totalValue)}
                        </td>
                        <td className="border border-black px-1 py-1 text-center align-top whitespace-nowrap">
                          {row.taxRate}%
                        </td>
                        <td className="border-r-[1.5px] border-l border-y border-black px-1 py-1 text-right align-top whitespace-nowrap">
                          {formatPlainDecimal(row.taxAmount)}
                        </td>
                      </tr>
                    ))
                  )}

                  {/* TOTAL SUMMARY BAR */}
                  <tr className="print-avoid-break font-bold">
                    <td className="border-l-[1.5px] border-r border-y-[1.5px] border-black px-1 py-1" />
                    <td className="border-x border-y-[1.5px] border-black px-1.5 py-1 text-center">
                      Total
                    </td>
                    <td className="border-x border-y-[1.5px] border-black px-1 py-1" />
                    <td className="border-x border-y-[1.5px] border-black px-1 py-1" />
                    <td className="border-x border-y-[1.5px] border-black px-1 py-1 text-right whitespace-nowrap">
                      {formatQty(totalQty)}
                    </td>
                    <td className="border-x border-y-[1.5px] border-black px-1 py-1 text-right whitespace-nowrap">
                      {formatPlainDecimal(totalUnitAmount)}
                    </td>
                    <td className="border-x border-y-[1.5px] border-black px-1 py-1 text-right whitespace-nowrap">
                      {formatPlainDecimal(subtotal)}
                    </td>
                    <td className="border-x border-y-[1.5px] border-black px-1 py-1" />
                    <td className="border-r-[1.5px] border-l border-y-[1.5px] border-black px-1 py-1 text-right whitespace-nowrap">
                      {formatPlainDecimal(totalTax)}
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* LOWER SUMMARY & IN WORDS */}
              <table className="w-full border-collapse table-fixed -mt-[1.5px]">
                <tbody>
                  <tr className="print-avoid-break">
                    <td className="border-[1.5px] border-black px-2.5 pt-3 pb-2.5 align-top">
                      <div className="grid grid-cols-12 gap-4 items-start">
                        {/* Left: In words + Grand Total in words + optional Payment Terms / Remarks */}
                        <div className="col-span-7 flex flex-col justify-between min-h-[100px]">
                          <p className="font-bold underline text-[11px]">In words:</p>

                          <div className="mt-6 space-y-1">
                            <p className="font-bold text-[11px] leading-snug">
                              Grand Total : {formatGrandTotalInWords(total)}
                            </p>
                            {paymentTermsNote && (
                              <p className="text-[10.5px] leading-snug">
                                <span className="font-semibold">Payment Terms:</span>{' '}
                                {paymentTermsNote}
                              </p>
                            )}
                            {remarksNote && (
                              <p className="text-[10px] text-neutral-700 leading-snug">
                                Remarks: {remarksNote}
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Right: Total Amount Before Tax, Tax Breakdown, Total Tax, Grand Total */}
                        <div className="col-span-5 text-[11px]">
                          <div className="space-y-1">
                            <div className="flex items-baseline justify-between gap-2">
                              <span>Total Amount Before Tax</span>
                              <span className="font-bold whitespace-nowrap">
                                {formatINR(subtotal)}
                              </span>
                            </div>

                            {totalTax > 0 ? (
                              gstType === 'intra_state' ? (
                                <>
                                  <div className="flex items-baseline justify-between gap-2">
                                    <span>CGST ({halfTaxRate}%)</span>
                                    <span className="whitespace-nowrap">{formatINR(cgst)}</span>
                                  </div>
                                  <div className="flex items-baseline justify-between gap-2">
                                    <span>SGST ({halfTaxRate}%)</span>
                                    <span className="whitespace-nowrap">{formatINR(sgst)}</span>
                                  </div>
                                </>
                              ) : (
                                <div className="flex items-baseline justify-between gap-2">
                                  <span>IGST ({taxRate}%)</span>
                                  <span className="whitespace-nowrap">{formatINR(igst)}</span>
                                </div>
                              )
                            ) : (
                              <div className="flex items-baseline justify-end py-2">
                                <span>-</span>
                              </div>
                            )}

                            <div className="flex items-baseline justify-between gap-2 pt-1.5">
                              <span>Total Tax</span>
                              <span className="whitespace-nowrap">
                                {totalTax > 0 ? formatINR(totalTax) : '-'}
                              </span>
                            </div>

                            <div className="flex items-baseline justify-between gap-2 pt-0.5">
                              <span className="font-semibold">Grand Total</span>
                              <span className="font-bold whitespace-nowrap">
                                {formatINR(total)}
                              </span>
                            </div>

                            {payments.length > 0 && (
                              <div className="pt-1.5 mt-1.5 border-t border-neutral-300 space-y-0.5 text-[10px]">
                                <div className="flex items-baseline justify-between gap-2">
                                  <span>Amount Paid</span>
                                  <span className="font-semibold whitespace-nowrap">
                                    {formatINR(amountPaid)}
                                  </span>
                                </div>
                                <div className="flex items-baseline justify-between gap-2">
                                  <span>Balance Due</span>
                                  <span className="font-bold whitespace-nowrap">
                                    {formatINR(balanceDue)}
                                  </span>
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* TERMS & CONDITIONS TABLE */}
              {termsList.length > 0 && (
                <table
                  data-testid={termsTableTestId}
                  className="yk-quotation-table w-full border-collapse table-fixed -mt-[1.5px]"
                >
                  <colgroup>
                    <col style={{ width: '5.5%' }} />
                    <col style={{ width: '94.5%' }} />
                  </colgroup>
                  <tbody>
                    <tr className="print-avoid-break">
                      <td className="border-l-[1.5px] border-r border-y border-black px-1 py-1 text-center font-semibold">
                        &nbsp;
                      </td>
                      <td className="border-r-[1.5px] border-l border-y border-black px-2.5 py-1 font-bold text-[11px]">
                        Pls find the terms &amp; Conditions:
                      </td>
                    </tr>
                    {termsList.map((term, idx) => (
                      <tr key={idx} className="print-avoid-break">
                        <td className="border-l-[1.5px] border-r border-y border-black px-1 py-1" />
                        <td className="border-r-[1.5px] border-l border-y border-black px-2.5 py-1 text-[10.5px] leading-snug break-words">
                          {idx + 1}) {renderFormattedTermText(term)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {/* FOOTER: ACCOUNT DETAILS (LEFT) & AUTHORISED SIGNATORY (RIGHT) */}
              <table className="w-full border-collapse table-fixed -mt-[1.5px]">
                <tbody>
                  <tr className="print-avoid-break">
                    <td className="border-[1.5px] border-black px-2.5 py-3 align-top">
                      <div className="grid grid-cols-12 gap-4 items-end">
                        <div className="col-span-7 text-[11px] leading-[1.5]">
                          <p className="font-bold underline mb-0.5">Account Details:</p>
                          <p>ACCOUNT NUMBER: {bankAccountNo}</p>
                          <p className="font-bold">NAME: {bankAccountName}</p>
                          <p>BANK NAME: {bankName}</p>
                          <p>BRANCH: {bankBranch}</p>
                          <p>IFSC CODE: &nbsp;&nbsp;&nbsp;{bankIfsc}</p>
                        </div>

                        <div className="col-span-5 flex flex-col justify-between min-h-[104px] pl-6">
                          <p className="font-bold text-[11px] mt-2">
                            For : {YK_COMPANY_DEFAULTS.signatoryCompanyName}
                          </p>
                          <p className="text-[11px] mt-12">Authorised Signatory</p>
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
