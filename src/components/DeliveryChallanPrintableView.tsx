import {
  computeDcLineTotal,
  DC_COMPANY_HEADER,
  DC_MIN_RULED_ROWS,
  DEFAULT_DC_NOTE,
  formatDcAmount,
  formatDcQuantity,
  formatDcUnitPrice,
} from '../lib/deliveryChallan'
import type { CompanySettings, DeliveryChallan, DeliveryChallanItem } from '../types/database'
import { resolveYKCompanyBranding, YKDocumentBrandHeader } from './YKDocumentBrandHeader'

interface DeliveryChallanPrintableViewProps {
  challan: DeliveryChallan
  items: DeliveryChallanItem[]
  company?: CompanySettings | null
}

export function DeliveryChallanPrintableView({
  challan,
  items,
  company = null,
}: DeliveryChallanPrintableViewProps) {
  const branding = resolveYKCompanyBranding(company)
  const totalRows = Math.max(DC_MIN_RULED_ROWS, items.length)
  const noteText = (challan.note ?? '').trim() || DEFAULT_DC_NOTE
  const signatureUrl = (challan.signature_data_url ?? '').trim()

  return (
    <article
      data-testid="yk-dc-pdf-sheet"
      className="print-sheet mx-auto w-full max-w-[210mm] bg-white text-black font-sans rounded-none shadow-sm print:shadow-none"
    >
      <table className="w-full border-collapse table-fixed border-[2px] border-black rounded-none">
        <colgroup>
          <col style={{ width: '6.5%' }} />
          <col style={{ width: '26.5%' }} />
          <col style={{ width: '28%' }} />
          <col style={{ width: '12.5%' }} />
          <col style={{ width: '9%' }} />
          <col style={{ width: '17.5%' }} />
        </colgroup>

        {/* REPEATING OFFICIAL SHARED HEADER (repeats automatically on page 2+ for overflowing items) */}
        <thead className="print-repeat-header">
          <tr>
            <th
              colSpan={6}
              className="p-0 text-left font-normal bg-white border-b-[1.5px] border-black rounded-none"
            >
              <YKDocumentBrandHeader
                variant="delivery-challan"
                company={company}
                challanNo={challan.challan_no}
                challanDate={challan.challan_date}
                documentTitle={DC_COMPANY_HEADER.title}
              />
            </th>
          </tr>
        </thead>

        <tbody>
          {/* CUSTOMER & YOUR REF BLOCK */}
          <tr className="print-avoid-break">
            <td
              colSpan={3}
              className="border-r-[1.5px] border-b-[1.5px] border-black px-2.5 py-2 align-top rounded-none"
            >
              <div className="min-h-[112px] flex flex-col justify-between text-[13px] leading-[1.42] text-black">
                <div className="flex items-start gap-2">
                  <span className="font-bold text-black shrink-0">To,</span>
                  <div className="min-w-0">
                    <p className="font-bold uppercase text-black break-words">
                      {challan.recipient_name}
                    </p>
                    <p className="whitespace-pre-line font-medium text-black break-words mt-0.5">
                      {challan.recipient_address}
                    </p>
                  </div>
                </div>

                {challan.recipient_gstin && (
                  <p className="pt-1.5 pl-6 text-[12px] font-bold text-black uppercase">
                    GSTIN : {challan.recipient_gstin}
                  </p>
                )}
              </div>
            </td>

            <td
              colSpan={3}
              className="border-b-[1.5px] border-black px-2.5 py-2 align-top rounded-none"
            >
              <div className="min-h-[112px] flex flex-col text-[13px] text-black">
                <p className="font-bold uppercase text-black tracking-wide">YOUR REF :</p>
                {challan.your_ref && (
                  <p className="mt-3 whitespace-pre-line font-semibold text-black break-words">
                    {challan.your_ref}
                  </p>
                )}
              </div>
            </td>
          </tr>

          {/* TABLE COLUMN HEADERS */}
          <tr className="text-[11.5px] font-bold text-black text-center bg-white print-avoid-break">
            <td className="border-r-[1.25px] border-b-[1.5px] border-black px-1 py-1.5 leading-tight rounded-none">
              Sl.
              <br />
              No.
            </td>
            <td className="border-r-[1.25px] border-b-[1.5px] border-black px-2 py-1.5 align-middle rounded-none">
              Part No.
            </td>
            <td className="border-r-[1.25px] border-b-[1.5px] border-black px-2 py-1.5 align-middle uppercase tracking-wide rounded-none">
              DESCRIPTION
            </td>
            <td className="border-r-[1.25px] border-b-[1.5px] border-black px-1 py-1.5 leading-tight rounded-none">
              Unit Price
              <br />
              Rs.
            </td>
            <td className="border-r-[1.25px] border-b-[1.5px] border-black px-1 py-1.5 align-middle rounded-none">
              Qty.
            </td>
            <td className="border-b-[1.5px] border-black px-1.5 py-1.5 leading-tight rounded-none">
              Total Price
              <br />
              Rs.
            </td>
          </tr>

          {/* ITEM ROWS (minimum 17 ruled rows, blank ones included; no grand total / no tax rows) */}
          {Array.from({ length: totalRows }, (_, idx) => {
            const item = items[idx]
            const isFilled = Boolean(item)
            const lineTotal = item ? computeDcLineTotal(item.unit_price_mrp, item.quantity) : 0

            return (
              <tr
                key={item ? item.id : `blank-${idx}`}
                data-testid={isFilled ? `dc-item-row-${idx + 1}` : `dc-blank-row-${idx + 1}`}
                data-dc-row="true"
                className="h-[30px] text-[12px] text-black print-avoid-break"
              >
                <td className="border-r-[1.25px] border-b-[1.25px] border-black px-1 py-1 text-center font-semibold align-middle rounded-none">
                  {isFilled ? String(idx + 1).padStart(2, '0') : '\u00A0'}
                </td>
                <td className="border-r-[1.25px] border-b-[1.25px] border-black px-2 py-1 text-left font-medium align-middle break-words rounded-none">
                  {isFilled ? item.part_no || '' : '\u00A0'}
                </td>
                <td className="border-r-[1.25px] border-b-[1.25px] border-black px-2 py-1 text-left font-medium align-middle break-words rounded-none">
                  {isFilled ? item.description : '\u00A0'}
                </td>
                <td className="border-r-[1.25px] border-b-[1.25px] border-black px-1.5 py-1 text-right font-medium align-middle whitespace-nowrap tabular-nums rounded-none">
                  {isFilled ? formatDcUnitPrice(item.unit_price_mrp) : '\u00A0'}
                </td>
                <td className="border-r-[1.25px] border-b-[1.25px] border-black px-1.5 py-1 text-center font-medium align-middle whitespace-nowrap tabular-nums rounded-none">
                  {isFilled ? formatDcQuantity(item.quantity) : '\u00A0'}
                </td>
                <td className="border-b-[1.25px] border-black px-2 py-1 text-right font-semibold align-middle whitespace-nowrap tabular-nums rounded-none">
                  {isFilled ? formatDcAmount(lineTotal) : '\u00A0'}
                </td>
              </tr>
            )
          })}

          {/* FOOTER */}
          <tr className="print-avoid-break">
            <td
              colSpan={3}
              className="border-r-[1.5px] border-t-[1.5px] border-black px-2.5 py-2.5 align-top text-[12px] text-black rounded-none"
            >
              <span className="font-bold">Note :</span>{' '}
              <span className="font-semibold text-black">{noteText}</span>
            </td>

            <td
              colSpan={3}
              className="border-t-[1.5px] border-black px-3 py-2 align-top rounded-none"
            >
              <div className="min-h-[114px] flex flex-col justify-between text-black">
                <div className="text-center leading-tight">
                  <p className="text-[12.5px] font-bold text-black">
                    For{' '}
                    <span className="font-black italic text-[14.5px] tracking-wide uppercase">
                      {branding.companyName}
                    </span>
                  </p>
                  <p className="text-[11px] font-bold text-black mt-0.5">
                    {company?.company_name?.trim()
                      ? `For M/s. ${company.company_name.trim()}`
                      : DC_COMPANY_HEADER.signatorySubline}
                  </p>
                </div>

                {/* Optional digital signature above "Signature" (blank when disabled/empty) */}
                <div className="h-14 flex items-center justify-center my-0.5">
                  {signatureUrl ? (
                    <img
                      data-testid="dc-print-signature"
                      src={signatureUrl}
                      alt="Authorized Signature"
                      className="max-h-14 max-w-full w-auto object-contain block mx-auto"
                    />
                  ) : null}
                </div>

                <div className="pt-0.5">
                  <p className="text-[11px] font-bold text-right text-black">Proprietor</p>
                  <p className="text-[12px] font-bold text-center text-black mt-0.5">
                    Signature
                  </p>
                </div>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </article>
  )
}
