import {
  DG_PM_COMPANY_HEADER,
  DG_PM_PERFORMANCE_ITEMS,
  DG_PM_SECTIONS,
  type DgPmChecklistItemDef,
  type DgPmCheckSheetData,
} from '../lib/dgPmCheckSheet'
import { getYkLogoWidthForHeight } from '../lib/branding'

interface DgPmCheckSheetPrintableViewProps {
  data: DgPmCheckSheetData
}

function CheckBoxMark({ checked, label }: { checked: boolean; label: string }) {
  return (
    <span className="inline-flex items-center gap-1 mr-2 whitespace-nowrap">
      <span>{label}</span>
      <span
        className={`inline-flex items-center justify-center w-[11px] h-[11px] border border-[#0c4a6e] text-[8.5px] font-bold leading-none ${
          checked ? 'bg-[#0c4a6e] text-white' : 'bg-white text-transparent'
        }`}
      >
        ✓
      </span>
    </span>
  )
}

function renderItemColumns(item: DgPmChecklistItemDef, data: DgPmCheckSheetData) {
  const val = data.items[item.no]
  const selected = val?.status ?? ''
  const opts = item.options

  // Split options across the two right columns matching the physical paper check sheet
  const leftOpts: string[] = []
  const rightOpts: string[] = []

  if (item.no === 12) {
    // Item 12: Left has REPLACED / NOT DUE, Right has BRAND & GRADE
    leftOpts.push('REPLACED', 'NOT DUE')
  } else if (item.no === 32 || item.no === 33 || item.no === 42) {
    // Items 32, 33, 42: Left has OK / CORRECTED, Right has MAKE & NO.
    leftOpts.push('OK', 'CORRECTED')
  } else if (opts.length === 1) {
    leftOpts.push(opts[0])
  } else if (opts.length === 2) {
    leftOpts.push(opts[0])
    rightOpts.push(opts[1])
  } else if (opts.length >= 3) {
    leftOpts.push(opts[0])
    rightOpts.push(...opts.slice(1))
  }

  return {
    leftCell: (
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
        {leftOpts.map((opt) => (
          <CheckBoxMark key={opt} label={opt} checked={selected === opt} />
        ))}
        {item.no === 31 && (
          <span>
            VOLTAGE FOUND:{' '}
            <strong className="font-bold">{val?.voltageFound || '_____'}</strong> VDC
          </span>
        )}
      </div>
    ),
    rightCell: (
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
        {rightOpts.map((opt) => (
          <CheckBoxMark key={opt} label={opt} checked={selected === opt} />
        ))}
        {item.no === 12 && (
          <span>
            BRAND &amp; GRADE:{' '}
            <strong className="font-bold">{val?.brandGrade || '___________'}</strong>
          </span>
        )}
        {(item.no === 31 || item.no === 32 || item.no === 33 || item.no === 42) && (
          <span>
            MAKE &amp; NO.: <strong className="font-bold">{val?.makeNo || '___________'}</strong>
          </span>
        )}
        {val?.remarks && (
          <span className="text-[7.5px] italic text-slate-700">({val.remarks})</span>
        )}
      </div>
    ),
  }
}

export function DgPmCheckSheetPrintableView({ data }: DgPmCheckSheetPrintableViewProps) {
  const h = data.header
  const logoHeightPx = 42
  const logoWidthPx = getYkLogoWidthForHeight(logoHeightPx)

  return (
    <article
      data-testid="yk-dg-pm-pdf-sheet"
      className="print-sheet mx-auto w-full max-w-[210mm] bg-white text-[#0f172a] text-[8.5px] leading-[1.2] font-sans shadow-sm print:shadow-none p-2 print:p-0"
    >
      {/* COMPANY HEADER */}
      <div className="border-[1.25px] border-[#0c4a6e] px-2.5 py-1.5 flex items-center gap-3">
        <img
          src={DG_PM_COMPANY_HEADER.logoPath}
          alt="YK Infra Systems Logo"
          width={logoWidthPx}
          height={logoHeightPx}
          style={{ height: `${logoHeightPx}px`, width: `${logoWidthPx}px` }}
          className="object-contain shrink-0 block"
        />
        <div className="flex-1 text-center leading-tight">
          <h1 className="text-[16px] font-extrabold tracking-wide text-[#0c4a6e] uppercase">
            {DG_PM_COMPANY_HEADER.companyName}
          </h1>
          <p className="text-[9.5px] font-bold text-[#0c4a6e]">
            {DG_PM_COMPANY_HEADER.tagline1}
          </p>
          <p className="text-[9px] font-bold text-[#0c4a6e]">
            {DG_PM_COMPANY_HEADER.tagline2}
          </p>
          <p className="text-[8px] text-[#0c4a6e]">
            {DG_PM_COMPANY_HEADER.addressLine1} {DG_PM_COMPANY_HEADER.addressLine2}, Cell :{' '}
            {DG_PM_COMPANY_HEADER.cell}, E-mail : {DG_PM_COMPANY_HEADER.email}
          </p>
          <p className="text-[10px] font-extrabold text-[#0c4a6e] mt-0.5">
            GSTIN : {DG_PM_COMPANY_HEADER.gstin}
          </p>
        </div>
      </div>

      {/* SHEET TITLE & REPORT NUMBER */}
      <table className="w-full border-collapse table-fixed -mt-[1px] border-[1.25px] border-[#0c4a6e]">
        <colgroup>
          <col style={{ width: '74%' }} />
          <col style={{ width: '26%' }} />
        </colgroup>
        <tbody>
          <tr>
            <td className="border-r border-b border-[#0c4a6e] py-1 px-2 text-center font-extrabold text-[11px] tracking-wide text-[#0c4a6e] uppercase">
              {DG_PM_COMPANY_HEADER.sheetTitle}
            </td>
            <td className="border-b border-[#0c4a6e] py-1 px-2 text-[8.5px]">
              <span className="font-bold text-[#0c4a6e]">REPORT NUMBER : </span>
              <span className="font-bold text-black">{h.reportNumber || '—'}</span>
            </td>
          </tr>
        </tbody>
      </table>

      {/* PART 2 — CUSTOMER, GENERATOR AND VISIT DETAILS */}
      <table className="w-full border-collapse table-fixed -mt-[1px] border-[1.25px] border-[#0c4a6e] text-[8px]">
        <colgroup>
          <col style={{ width: '18%' }} />
          <col style={{ width: '32%' }} />
          <col style={{ width: '22%' }} />
          <col style={{ width: '28%' }} />
        </colgroup>
        <tbody>
          {[
            ['CUSTOMER NAME', h.customerName, 'DATE & TIME ATTENDED', h.dateTimeAttended],
            ['SITE ADDRESS', h.siteAddress, 'COMPLAINT / REQUEST NO.', h.complaintRequestNo],
            ['SITE ID', h.siteId, 'OEM NAME', h.oemName],
            ['PHONE', h.phone, 'ALTERNATOR FRAME SIZE', h.alternatorFrameSize],
            ['ENGINE SR. NO.', h.engineSrNo, 'GENSET SR. NO. & KVA/PH', h.gensetSrNoKvaPh],
            ['ENGINE MODEL', h.engineModel, 'GENSET RUNNING HOURS', h.gensetRunningHours],
            ['ALT MAKE & SERIAL NO.', h.altMakeSerialNo, 'PIU RUNNING HOURS', h.piuRunningHours],
            ['PANEL - AMF / MANUAL (PIU)', h.panelAmfManual, 'AMF PANEL / PIU MAKE', h.amfPanelPiuMake],
            ['LAST PM HOURS & DATE', h.lastPmHoursDate, 'CHECK EARTHING', h.checkEarthing],
          ].map(([lLabel, lVal, rLabel, rVal], idx) => (
            <tr key={idx} className="print-avoid-break">
              <td className="border border-[#0c4a6e] px-1.5 py-0.5 font-semibold text-[#0c4a6e] whitespace-nowrap">
                {lLabel}
              </td>
              <td className="border border-[#0c4a6e] px-1.5 py-0.5 font-semibold text-black break-words">
                {lVal || '\u00A0'}
              </td>
              <td className="border border-[#0c4a6e] px-1.5 py-0.5 font-semibold text-[#0c4a6e] whitespace-nowrap">
                {rLabel}
              </td>
              <td className="border border-[#0c4a6e] px-1.5 py-0.5 font-semibold text-black break-words">
                {rVal || '\u00A0'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* PART 3 — CHECKLIST ITEMS 1–44 */}
      <table className="w-full border-collapse table-fixed -mt-[1px] border-[1.25px] border-[#0c4a6e] text-[7.8px]">
        <colgroup>
          <col style={{ width: '4.5%' }} />
          <col style={{ width: '44.5%' }} />
          <col style={{ width: '24.5%' }} />
          <col style={{ width: '26.5%' }} />
        </colgroup>
        <tbody>
          {DG_PM_SECTIONS.map((section) => (
            <SectionRows key={section.id} section={section} data={data} />
          ))}

          {/* PART 4 — PERFORMANCE PARAMETERS (ITEMS 45–52) */}
          <tr className="print-avoid-break bg-sky-50/70">
            <td
              colSpan={2}
              className="border border-[#0c4a6e] px-1.5 py-0.5 font-extrabold text-[#0c4a6e] uppercase"
            >
              PERFORMANCE PARAMETERS (RUN-30 MINUTES ON LOAD)
            </td>
            <td className="border border-[#0c4a6e] px-1.5 py-0.5 font-extrabold text-[#0c4a6e] uppercase text-center">
              NO LOAD PARAMETERS
            </td>
            <td className="border border-[#0c4a6e] px-1.5 py-0.5 font-extrabold text-[#0c4a6e] uppercase text-center">
              ON LOAD PARAMETERS
            </td>
          </tr>

          {DG_PM_PERFORMANCE_ITEMS.map((param) => {
            if (param.kind === 'solenoid_battery') {
              return (
                <tr key={param.no} className="print-avoid-break">
                  <td className="border border-[#0c4a6e] px-1 py-0.5 text-center font-bold text-[#0c4a6e]">
                    {param.no}.
                  </td>
                  <td className="border border-[#0c4a6e] px-1.5 py-0.5 font-semibold text-[#0c4a6e]">
                    {param.label}
                  </td>
                  <td className="border border-[#0c4a6e] px-1.5 py-0.5 text-black">
                    <span className="mr-2 font-bold">
                      {data.performance.solenoidHoldTime || ''}
                    </span>
                    <CheckBoxMark label="OK" checked={data.performance.solenoidStatus === 'OK'} />
                    <CheckBoxMark
                      label="CORRECTED"
                      checked={data.performance.solenoidStatus === 'CORRECTED'}
                    />
                  </td>
                  <td className="border border-[#0c4a6e] px-1.5 py-0.5 text-black">
                    <span className="font-semibold text-[#0c4a6e]">BATTERY BACK UP (TIME): </span>
                    <strong className="font-bold">{data.performance.batteryBackupTime || '—'}</strong>
                  </td>
                </tr>
              )
            }

            const r = data.performance.readings[param.no] ?? { noLoad: '', onLoad: '' }
            return (
              <tr key={param.no} className="print-avoid-break">
                <td className="border border-[#0c4a6e] px-1 py-0.5 text-center font-bold text-[#0c4a6e]">
                  {param.no}.
                </td>
                <td className="border border-[#0c4a6e] px-1.5 py-0.5 font-semibold text-[#0c4a6e]">
                  {param.label}
                </td>
                <td className="border border-[#0c4a6e] px-1.5 py-0.5 font-bold text-black text-center">
                  {r.noLoad || '\u00A0'}
                </td>
                <td className="border border-[#0c4a6e] px-1.5 py-0.5 font-bold text-black text-center">
                  {r.onLoad || '\u00A0'}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>

      {/* PART 5 — RECOMMENDATION / SUGGESTED PARTS REPLACEMENTS */}
      <div className="border-[1.25px] border-[#0c4a6e] -mt-[1px] px-2 py-1.5 print-avoid-break space-y-1.5">
        <p className="font-extrabold text-[#0c4a6e] text-[8.5px] uppercase">
          RECOMMENDATION / SUGGESTED PARTS REPLACEMENTS BY MAGIEC TECHNICIAN :
        </p>

        {data.recommendedParts.length > 0 && (
          <table className="w-full border-collapse text-[7.8px] border border-[#0c4a6e]">
            <thead>
              <tr className="bg-sky-50/70 text-[#0c4a6e] font-bold">
                <th className="border border-[#0c4a6e] px-1.5 py-0.5 text-left w-8">#</th>
                <th className="border border-[#0c4a6e] px-1.5 py-0.5 text-left">Part Name</th>
                <th className="border border-[#0c4a6e] px-1.5 py-0.5 text-left w-28">Part No.</th>
                <th className="border border-[#0c4a6e] px-1.5 py-0.5 text-right w-14">Qty</th>
                <th className="border border-[#0c4a6e] px-1.5 py-0.5 text-left">Remarks</th>
              </tr>
            </thead>
            <tbody>
              {data.recommendedParts.map((part, idx) => (
                <tr key={part.id}>
                  <td className="border border-[#0c4a6e] px-1.5 py-0.5">{idx + 1}</td>
                  <td className="border border-[#0c4a6e] px-1.5 py-0.5 font-semibold">
                    {part.partName || '—'}
                  </td>
                  <td className="border border-[#0c4a6e] px-1.5 py-0.5">{part.partNumber || '—'}</td>
                  <td className="border border-[#0c4a6e] px-1.5 py-0.5 text-right">
                    {part.quantity || '1'}
                  </td>
                  <td className="border border-[#0c4a6e] px-1.5 py-0.5">{part.remarks || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {data.recommendationNotes && (
          <p className="text-[8px] text-black whitespace-pre-wrap">{data.recommendationNotes}</p>
        )}

        <div className="grid grid-cols-12 gap-2 items-end pt-1">
          <div className="col-span-5">
            <p className="text-[8.5px] font-bold text-black min-h-[16px]">
              {data.technicianName || '\u00A0'}
            </p>
            <p className="text-[7.5px] font-bold text-[#0c4a6e] border-t border-[#0c4a6e]/40 pt-0.5">
              NAME OF TECHNICIAN :
            </p>
          </div>
          <div className="col-span-4">
            <p className="text-[8.5px] font-bold text-black min-h-[16px]">
              {data.technicianMobile || '\u00A0'}
            </p>
            <p className="text-[7.5px] font-bold text-[#0c4a6e] border-t border-[#0c4a6e]/40 pt-0.5">
              MOBILE :
            </p>
          </div>
          <div className="col-span-3 text-center">
            <div className="h-[34px] flex items-end justify-center">
              {data.technicianSignatureDataUrl && (
                <img
                  src={data.technicianSignatureDataUrl}
                  alt="Technician Signature"
                  className="max-h-[32px] w-auto object-contain"
                />
              )}
            </div>
            <p className="text-[7.5px] font-bold text-[#0c4a6e] border-t border-[#0c4a6e]/40 pt-0.5">
              SIGNATURE
            </p>
          </div>
        </div>
      </div>

      {/* PART 6 — CUSTOMER REMARKS & SIGN-OFF */}
      <div className="border-[1.25px] border-[#0c4a6e] -mt-[1px] px-2 py-1.5 print-avoid-break space-y-1.5">
        <p className="font-extrabold text-[#0c4a6e] text-[8.5px] uppercase">CUSTOMER REMARKS :</p>
        <p className="text-[8.5px] text-black min-h-[18px] whitespace-pre-wrap">
          {data.customerRemarks || '\u00A0'}
        </p>

        <div className="grid grid-cols-12 gap-2 items-end pt-1">
          <div className="col-span-5">
            <p className="text-[8.5px] font-bold text-black min-h-[16px]">
              {[data.customerRepName, data.customerRepDesignation].filter(Boolean).join(' — ') ||
                '\u00A0'}
            </p>
            <p className="text-[7.5px] font-bold text-[#0c4a6e] border-t border-[#0c4a6e]/40 pt-0.5">
              CUSTOMER REPRESENTATIVE NAME / DESIGNATION
            </p>
          </div>
          <div className="col-span-4">
            <p className="text-[8.5px] font-bold text-black min-h-[16px]">
              {data.customerRepMobile || '\u00A0'}
            </p>
            <p className="text-[7.5px] font-bold text-[#0c4a6e] border-t border-[#0c4a6e]/40 pt-0.5">
              MOBILE
            </p>
          </div>
          <div className="col-span-3 text-center">
            <div className="h-[34px] flex items-end justify-center">
              {data.customerSignatureDataUrl && (
                <img
                  src={data.customerSignatureDataUrl}
                  alt="Customer Signature"
                  className="max-h-[32px] w-auto object-contain"
                />
              )}
            </div>
            <p className="text-[7.5px] font-bold text-[#0c4a6e] border-t border-[#0c4a6e]/40 pt-0.5">
              SIGNATURE &amp; SEAL
            </p>
          </div>
        </div>
      </div>

      {/* BOTTOM FORMAT FOOTER */}
      <div className="flex items-center justify-between pt-1 px-0.5 text-[7.5px] font-bold text-[#0c4a6e]">
        <span>{DG_PM_COMPANY_HEADER.formatNo}</span>
        <span>{DG_PM_COMPANY_HEADER.revNo}</span>
        <span>DATE : {data.reportDate || '—'}</span>
      </div>
    </article>
  )
}

function SectionRows({
  section,
  data,
}: {
  section: (typeof DG_PM_SECTIONS)[number]
  data: DgPmCheckSheetData
}) {
  return (
    <>
      <tr className="print-avoid-break bg-sky-50/70">
        <td
          colSpan={4}
          className="border border-[#0c4a6e] px-1.5 py-0.5 font-extrabold text-[#0c4a6e] uppercase"
        >
          {section.title}
        </td>
      </tr>
      {section.items.map((item) => {
        const { leftCell, rightCell } = renderItemColumns(item, data)
        return (
          <tr key={item.no} className="print-avoid-break">
            <td className="border border-[#0c4a6e] px-1 py-0.5 text-center font-bold text-[#0c4a6e] align-top">
              {item.no}.
            </td>
            <td className="border border-[#0c4a6e] px-1.5 py-0.5 font-semibold text-[#0c4a6e] align-top break-words">
              {item.description}
            </td>
            <td className="border border-[#0c4a6e] px-1.5 py-0.5 text-black align-top">
              {leftCell}
            </td>
            <td className="border border-[#0c4a6e] px-1.5 py-0.5 text-black align-top">
              {rightCell}
            </td>
          </tr>
        )
      })}
    </>
  )
}
