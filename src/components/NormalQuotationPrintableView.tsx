import { computeLineItemTotals, round2 } from '../lib/documentPricing'
import { DEFAULT_NORMAL_QUOTATION_TERMS, parseNormalQuotationSnapshot } from '../lib/normalQuotation'
import type {
  CompanySettings,
  Customer,
  Generator,
  Quotation,
  QuotationItem,
} from '../types/database'
import {
  formatYKDocumentShortDate,
  YKItemizedDocumentPrintableView,
  type YKItemizedLineRow,
} from './YKItemizedDocumentPrintableView'

interface NormalQuotationPrintableViewProps {
  quotation: Quotation
  items: QuotationItem[]
  customer: Customer | null
  generator: Generator | null
  company: CompanySettings | null
}

export function NormalQuotationPrintableView({
  quotation,
  items,
  customer,
  generator,
  company,
}: NormalQuotationPrintableViewProps) {
  const snap = parseNormalQuotationSnapshot(quotation)

  const quotationDateLabel = formatYKDocumentShortDate(quotation.quote_date || quotation.created_at)
  const validUntilLabel = formatYKDocumentShortDate(snap?.valid_until || quotation.end_date)
  const quotationNoLabel =
    quotation.version > 1
      ? `${quotation.quotation_no} (v${quotation.version})`
      : quotation.quotation_no || '—'

  const taxRate = Number(quotation.tax_rate ?? 0)

  const rows: YKItemizedLineRow[] =
    snap && snap.items.length > 0
      ? snap.items.map((it, idx) => {
          const calc = computeLineItemTotals(it.qty, it.amount_before_gst, taxRate)
          return {
            key: `snap-${idx}`,
            srNo: idx + 1,
            description: it.name,
            subDescription: it.description || undefined,
            partNo: it.part_no,
            hsn: it.hsn,
            qty: it.qty,
            unitRate: calc.amountBeforeGst,
            totalValue: calc.totalValue,
            taxRate,
            taxAmount: calc.taxAmount,
          }
        })
      : items.map((it, idx) => {
          const calc = computeLineItemTotals(1, Number(it.amount ?? 0), taxRate)
          return {
            key: it.id,
            srNo: idx + 1,
            description: it.description,
            partNo: '',
            hsn: '',
            qty: 1,
            unitRate: calc.amountBeforeGst,
            totalValue: calc.totalValue,
            taxRate,
            taxAmount: calc.taxAmount,
          }
        })

  const savedQuotationTerms = Array.isArray(quotation.terms)
    ? quotation.terms.map((t) => String(t).trim()).filter(Boolean)
    : []
  const termsList =
    savedQuotationTerms.length > 0 ? savedQuotationTerms : [...DEFAULT_NORMAL_QUOTATION_TERMS]

  return (
    <YKItemizedDocumentPrintableView
      testId="yk-normal-quotation-pdf-sheet"
      customerPartitionTestId="yk-nq-customer-partition-row"
      termsTableTestId="yk-nq-terms-table"
      documentTitle="QUOTATION"
      documentNoLabel="Quotation No:"
      documentNo={quotationNoLabel}
      documentDateLabel="Quotation Date:"
      documentDate={quotationDateLabel}
      validUntilLabel={validUntilLabel}
      serviceTypeLabel="SPARE PARTS / SERVICE"
      customer={customer}
      contactPersonOverride={quotation.contact_person}
      contactPhoneOverride={quotation.contact_phone}
      customerGstOverride={snap?.customer_gst_no}
      generator={generator}
      company={company}
      rows={rows}
      subtotal={round2(Number(quotation.subtotal ?? 0))}
      taxRate={taxRate}
      gstType={quotation.gst_type}
      cgst={round2(Number(quotation.cgst ?? 0))}
      sgst={round2(Number(quotation.sgst ?? 0))}
      igst={round2(Number(quotation.igst ?? 0))}
      total={round2(Number(quotation.total ?? 0))}
      termsList={termsList}
      paymentTermsNote={snap?.payment_terms || null}
      remarksNote={snap?.remarks || null}
    />
  )
}
