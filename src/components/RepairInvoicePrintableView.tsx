import { computeLineItemTotals, round2 } from '../lib/documentPricing'
import { parseInvoiceItemMeta } from '../lib/invoiceItemMeta'
import { parseInvoiceTermsAndRemarks } from '../lib/invoiceTerms'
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
import {
  formatYKDocumentShortDate,
  YKItemizedDocumentPrintableView,
  type YKItemizedLineRow,
} from './YKItemizedDocumentPrintableView'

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
  const invoiceDate = formatYKDocumentShortDate(invoice.approved_at || invoice.created_at)
  const invoiceNumberLabel = invoice.invoice_no?.trim() || '—'
  const parsedTermsAndRemarks = parseInvoiceTermsAndRemarks(invoice, company)
  const taxRate = Number(invoice.tax_rate ?? 0)

  const serviceTypeLabel =
    invoice.repair_description?.trim().split(/\r?\n/)[0]?.slice(0, 48) ||
    (visit ? `SERVICE VISIT #${visit.visit_no}` : 'REPAIR SERVICE')

  const rows: YKItemizedLineRow[] = []

  items.forEach((item) => {
    const qty = Number(item.quantity ?? 0)
    const calc = computeLineItemTotals(qty, Number(item.unit_price ?? 0), taxRate)
    const meta = parseInvoiceItemMeta(item)

    rows.push({
      key: item.id,
      srNo: rows.length + 1,
      description: item.name,
      subDescription: meta.notes || undefined,
      partNo: meta.partNo,
      hsn: meta.hsn,
      qty,
      unitRate: calc.amountBeforeGst,
      totalValue: calc.totalValue,
      taxRate,
      taxAmount: calc.taxAmount,
    })
  })

  if (Number(invoice.additional_charges) > 0) {
    const calc = computeLineItemTotals(1, Number(invoice.additional_charges), taxRate)
    rows.push({
      key: '__additional__',
      srNo: rows.length + 1,
      description: 'ADDITIONAL CHARGES',
      partNo: '',
      hsn: '',
      qty: 1,
      unitRate: calc.amountBeforeGst,
      totalValue: calc.totalValue,
      taxRate,
      taxAmount: calc.taxAmount,
    })
  }

  const remarksNote = parsedTermsAndRemarks.remarks || visitReport?.remarks?.trim() || ''

  return (
    <YKItemizedDocumentPrintableView
      testId="yk-invoice-pdf-sheet"
      customerPartitionTestId="yk-invoice-customer-partition-row"
      termsTableTestId="yk-invoice-terms-table"
      documentTitle="INVOICE"
      documentNoLabel="Invoice No:"
      documentNo={invoiceNumberLabel}
      documentDateLabel="Invoice Date:"
      documentDate={invoiceDate}
      serviceTypeLabel={serviceTypeLabel}
      customer={customer}
      generator={generator}
      company={company}
      rows={rows}
      subtotal={round2(Number(invoice.subtotal ?? 0))}
      taxRate={taxRate}
      gstType={invoice.gst_type}
      cgst={round2(Number(invoice.cgst ?? 0))}
      sgst={round2(Number(invoice.sgst ?? 0))}
      igst={round2(Number(invoice.igst ?? 0))}
      total={round2(Number(invoice.total ?? 0))}
      termsList={parsedTermsAndRemarks.terms}
      remarksNote={remarksNote || null}
      payments={payments}
    />
  )
}
