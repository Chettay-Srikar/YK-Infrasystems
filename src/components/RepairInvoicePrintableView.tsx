import { buildCustomerAddressView } from '../lib/addressFormat'
import { amountToIndianWords, derivePaymentSummary, formatINR } from '../lib/currency'
import { YK_COMPANY_DEFAULTS } from '../lib/ykQuotationDefaults'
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

/** Formats timestamp or YYYY-MM-DD as DD-Mon-YY (e.g. 13-Dec-26) matching the reference invoice */
function formatInvoiceShortDate(ts: string | null | undefined): string {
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

/**
 * Extracts optional Part No and HSN tokens if embedded in item.description
 * (e.g. "Part No: 27101980 | HSN: 27101980"), returning any remaining description text.
 */
function parseItemMeta(description: string | null | undefined): {
  partNo: string
  hsn: string
  cleanDesc: string
} {
  if (!description) return { partNo: '', hsn: '', cleanDesc: '' }
  let partNo = ''
  let hsn = ''
  let remaining = description

  const partMatch = remaining.match(/(?:part\s*(?:no|number|#)?\s*[:=-]\s*)([A-Za-z0-9._/-]+)/i)
  if (partMatch) {
    partNo = partMatch[1].trim()
    remaining = remaining.replace(partMatch[0], '')
  }

  const hsnMatch = remaining.match(/(?:hsn(?:\s*\/\s*sac|\s*code)?\s*[:=-]\s*)([A-Za-z0-9._/-]+)/i)
  if (hsnMatch) {
    hsn = hsnMatch[1].trim()
    remaining = remaining.replace(hsnMatch[0], '')
  }

  const cleanDesc = remaining
    .replace(/^[\s|•,;/-]+|[\s|•,;/-]+$/g, '')
    .replace(/\s*\|\s*/g, ' · ')
    .trim()

  return { partNo, hsn, cleanDesc }
}

/** Formats amountToIndianWords into "Rupees ... only." matching the reference invoice phrasing */
function formatGrandTotalInWords(amount: number | string | null | undefined): string {
  const words = amountToIndianWords(amount)
  // amountToIndianWords returns e.g. "Seven Thousand Three Hundred Thirty Rupees Only"
  const withoutTrailing = words.replace(/\s+Rupees?\s+Only$/i, '').replace(/\s+Only$/i, '')
  return `Rupees ${withoutTrailing} only.`
}

interface DisplayLineRow {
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
  // Company header defaults matching the official YK Infra Systems invoice reference
  const companyName = company?.company_name?.trim() || YK_COMPANY_DEFAULTS.signatoryCompanyName
  const companyAddress =
    company?.address?.trim() ||
    '8-3-5/4/40, FlatNo. 204, Dhanalaxmi Appartments, Street No: 4, Edaiah Nagar Colony, Hema Nagar, Boduppal, Hyderabad Pin-500 039'
  const companyGst = company?.gst_no?.trim() || YK_COMPANY_DEFAULTS.gstNo

  // Bank details (prefer company_settings when populated, fall back to official YK bank details)
  const bankAccountNo = company?.bank_account_no?.trim() || YK_COMPANY_DEFAULTS.bank.accountNo
  const bankAccountName = company?.bank_account_name?.trim() || YK_COMPANY_DEFAULTS.bank.accountName
  const bankName = company?.bank_name?.trim() || YK_COMPANY_DEFAULTS.bank.bankName
  const bankBranch = company?.bank_branch?.trim() || YK_COMPANY_DEFAULTS.bank.branch
  const bankIfsc = company?.bank_ifsc?.trim() || YK_COMPANY_DEFAULTS.bank.ifsc

  const invoiceDate = formatInvoiceShortDate(invoice.approved_at || invoice.created_at)
  const invoiceNumberLabel = invoice.invoice_no || `DRAFT-${invoice.id.slice(0, 8).toUpperCase()}`

  const taxRate = Number(invoice.tax_rate ?? 0)
  const halfTaxRate = taxRate / 2
  const cgst = Number(invoice.cgst ?? 0)
  const sgst = Number(invoice.sgst ?? 0)
  const igst = Number(invoice.igst ?? 0)
  const totalTax = Math.round((cgst + sgst + igst) * 100) / 100

  const { amountPaid, balanceDue } = derivePaymentSummary(invoice.total, payments)

  // Left-header technical metadata
  const serviceTypeLabel =
    invoice.repair_description?.trim().split(/\r?\n/)[0]?.slice(0, 48) ||
    (visit ? `SERVICE VISIT #${visit.visit_no}` : 'REPAIR SERVICE')
  const engineNoLabel = generator?.serial_number?.trim() || ''
  const kvaLabel =
    generator?.kva !== null && generator?.kva !== undefined ? `${generator.kva}KVA` : '—'
  const makeLabel = [generator?.manufacturer, generator?.model].filter(Boolean).join(' ') || '—'

  // Deduplicated customer billing & service location (stored customer records untouched)
  const customerName = customer?.name?.trim() || '—'
  const customerAddressView = buildCustomerAddressView(customer)
  const contactPerson = customer?.contact_person?.trim() || ''
  const contactPhone = customer?.phone?.trim() || ''

  // Build unified line rows (materials/parts + optional labour + optional additional charges)
  const rows: DisplayLineRow[] = []
  items.forEach((item) => {
    const qty = Number(item.quantity ?? 0)
    const unitRate = Number(item.unit_price ?? 0)
    const totalValue =
      item.line_total !== null && item.line_total !== undefined
        ? Number(item.line_total)
        : Math.round(qty * unitRate * 100) / 100
    const lineTax = Math.round(totalValue * (taxRate / 100) * 100) / 100
    const meta = parseItemMeta(item.description)

    rows.push({
      key: item.id,
      srNo: rows.length + 1,
      description: item.name,
      subDescription: meta.cleanDesc || undefined,
      partNo: meta.partNo,
      hsn: meta.hsn,
      qty,
      unitRate,
      totalValue,
      taxRate,
      taxAmount: lineTax,
    })
  })

  if (Number(invoice.labour_charges) > 0) {
    const val = Number(invoice.labour_charges)
    rows.push({
      key: '__labour__',
      srNo: rows.length + 1,
      description: 'LABOUR / SERVICE CHARGES',
      partNo: '',
      hsn: '',
      qty: 1,
      unitRate: val,
      totalValue: val,
      taxRate,
      taxAmount: Math.round(val * (taxRate / 100) * 100) / 100,
    })
  }

  if (Number(invoice.additional_charges) > 0) {
    const val = Number(invoice.additional_charges)
    rows.push({
      key: '__additional__',
      srNo: rows.length + 1,
      description: 'ADDITIONAL CHARGES',
      partNo: '',
      hsn: '',
      qty: 1,
      unitRate: val,
      totalValue: val,
      taxRate,
      taxAmount: Math.round(val * (taxRate / 100) * 100) / 100,
    })
  }

  const totalQty = rows.reduce((sum, r) => sum + r.qty, 0)
  const totalUnitAmount = Math.round(rows.reduce((sum, r) => sum + r.unitRate, 0) * 100) / 100
  const taxColumnGroupTitle =
    invoice.gst_type === 'inter_state'
      ? 'Tax (IGST)'
      : taxRate > 0
        ? 'Tax (CGST+SGST)'
        : 'Tax (CGST)'

  const remarksNote = invoice.technician_remarks?.trim() || visitReport?.remarks?.trim() || ''

  return (
    <article
      data-testid="yk-invoice-pdf-sheet"
      className="print-sheet mx-auto w-full max-w-[210mm] bg-white text-black text-[11px] leading-[1.35] font-sans shadow-sm print:shadow-none"
    >
      {/*
        Outer table repeats the official 3-column YK Infra Systems invoice header (<thead>)
        on every page when line items span multiple pages.
      */}
      <table className="yk-invoice-outer-table w-full border-collapse table-fixed">
        {/* REPEATING 3-COLUMN COMPANY & INVOICE HEADER */}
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
                          {serviceTypeLabel}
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

                {/* RIGHT COLUMN: INVOICE NUMBER, DATE & REVERSE CHARGE */}
                <div className="col-span-3 px-2.5 py-3 flex flex-col justify-between text-[10.5px]">
                  <div className="mt-6 space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-normal whitespace-nowrap">Invoice No:</span>
                      <span className="font-semibold text-right break-all">
                        {invoiceNumberLabel}
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-normal whitespace-nowrap">Invoice Date:</span>
                      <span className="font-semibold text-right whitespace-nowrap">
                        {invoiceDate}
                      </span>
                    </div>
                  </div>

                  <p className="mt-4 text-[9.5px] leading-snug whitespace-nowrap">
                    Tax is payable on reverse charge &ndash; NO
                  </p>
                </div>
              </div>
            </th>
          </tr>
        </thead>

        <tbody>
          <tr>
            <td className="p-0 border-0 align-top">
              {/* THIN SEPARATOR BAND + 2-COLUMN CUSTOMER ADDRESS BLOCK + INVOICE TITLE */}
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

                  {/* Customer Billing & Service Location (deduplicated: single address when identical; clearly labeled when distinct) */}
                  {customerAddressView.hasDistinctServiceLocation ? (
                    <tr className="print-avoid-break">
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
                          {customer?.gst_no && (
                            <p className="text-[10px] font-semibold pt-0.5">
                              GSTIN: {customer.gst_no}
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
                    <tr className="print-avoid-break">
                      <td
                        colSpan={2}
                        className="border-x-[1.5px] border-b-[1.5px] border-black px-2.5 py-2 align-top"
                      >
                        <div className="min-h-[64px] flex flex-wrap sm:flex-nowrap items-start justify-between gap-4">
                          <div className="space-y-0.5 text-[11px] font-bold leading-[1.4] break-words">
                            <p className="uppercase">{customerName}</p>
                            {customerAddressView.billingLines.map((line, idx) => (
                              <p key={idx} className="whitespace-pre-line">
                                {line}
                              </p>
                            ))}
                            {customer?.gst_no && (
                              <p className="text-[10px] font-semibold pt-0.5">
                                GSTIN: {customer.gst_no}
                              </p>
                            )}
                          </div>

                          {(contactPerson || contactPhone) && (
                            <div className="shrink-0 text-right text-[10.5px] font-semibold leading-[1.45]">
                              {contactPerson && <p>{contactPerson}</p>}
                              {contactPhone && <p>Contact No: {contactPhone}</p>}
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}

                  {/* Centered Bold "Invoice" Banner */}
                  <tr className="print-avoid-break">
                    <td
                      colSpan={2}
                      className="border-x-[1.5px] border-b-[1.5px] border-black py-1 text-center font-bold text-[13.5px] tracking-wide"
                    >
                      Invoice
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
                      Sr. No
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
                      Part No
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
                      {formatPlainDecimal(invoice.subtotal)}
                    </td>
                    <td className="border-x border-y-[1.5px] border-black px-1 py-1" />
                    <td className="border-r-[1.5px] border-l border-y-[1.5px] border-black px-1 py-1 text-right whitespace-nowrap">
                      {formatPlainDecimal(totalTax)}
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* LOWER SUMMARY, IN WORDS, ACCOUNT DETAILS & AUTHORISED SIGNATORY */}
              <table className="w-full border-collapse table-fixed -mt-[1.5px]">
                <tbody>
                  <tr className="print-avoid-break">
                    <td className="border-[1.5px] border-black px-2.5 pt-3 pb-2.5 align-top">
                      {/* Top Totals & In-Words Grid */}
                      <div className="grid grid-cols-12 gap-4 items-start">
                        {/* Left: In words + Grand Total in words */}
                        <div className="col-span-7 flex flex-col justify-between min-h-[108px]">
                          <p className="font-bold underline text-[11px]">In words:</p>

                          <div className="mt-8 space-y-1">
                            <p className="font-bold text-[11px] leading-snug">
                              Grand Total : {formatGrandTotalInWords(invoice.total)}
                            </p>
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
                                {formatINR(invoice.subtotal)}
                              </span>
                            </div>

                            {totalTax > 0 ? (
                              invoice.gst_type === 'intra_state' ? (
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
                              <div className="flex items-baseline justify-end py-3">
                                <span>-</span>
                              </div>
                            )}

                            <div className="flex items-baseline justify-between gap-2 pt-2">
                              <span>Total Tax</span>
                              <span className="whitespace-nowrap">
                                {totalTax > 0 ? formatINR(totalTax) : '-'}
                              </span>
                            </div>

                            <div className="flex items-baseline justify-between gap-2 pt-0.5">
                              <span className="font-semibold">Grand Total</span>
                              <span className="font-bold whitespace-nowrap">
                                {formatINR(invoice.total)}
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

                      {/* Bottom Footer: Account Details (Left) & For : Y K INFRA SYSTEMS / Authorised Signatory (Right) */}
                      <div className="mt-6 grid grid-cols-12 gap-4 items-end">
                        <div className="col-span-7 text-[11px] leading-[1.5]">
                          <p className="font-bold underline mb-0.5">Account Details:</p>
                          <p>ACCOUNT NUMBER: {bankAccountNo}</p>
                          <p className="font-bold">NAME: {bankAccountName}</p>
                          <p>BANK NAME: {bankName}</p>
                          <p>BRANCH: {bankBranch}</p>
                          <p>IFSC CODE: &nbsp;&nbsp;&nbsp;{bankIfsc}</p>
                        </div>

                        <div className="col-span-5 flex flex-col justify-between min-h-[108px] pl-6">
                          <p className="font-bold text-[11px] mt-4">
                            For : {YK_COMPANY_DEFAULTS.signatoryCompanyName}
                          </p>
                          <p className="text-[11px] mt-14">Authorised Signatory</p>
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
