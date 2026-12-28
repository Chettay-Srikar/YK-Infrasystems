import {
  AMC_BREAKDOWN_PERFORMANCE_PARAMS,
  type AmcBreakdownFsrData,
} from '../lib/amcBreakdownFsr'
import { formatIndianDate } from '../lib/date'
import { resolveYKCompanyBranding, YKDocumentLogo } from './YKDocumentBrandHeader'
import type { CompanySettings } from '../types/database'

interface AmcBreakdownFsrPrintableViewProps {
  data: AmcBreakdownFsrData
  company: CompanySettings | null
}

function fmtDate(val: string): string {
  if (!val) return ''
  return formatIndianDate(val)
}

function RuledSection({
  title,
  value,
  minLines = 2,
}: {
  title: string
  value: string
  minLines?: number
}) {
  const hasText = Boolean(value && value.trim())
  return (
    <div style={{ marginTop: '7px' }}>
      <div
        style={{
          fontSize: '10px',
          fontWeight: 700,
          color: '#0f172a',
          borderBottom: '1px solid #1e293b',
          paddingBottom: '2px',
          marginBottom: '2px',
        }}
      >
        {title}
      </div>
      {hasText ? (
        <div
          style={{
            fontSize: '10px',
            lineHeight: '17px',
            color: '#0f172a',
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
            minHeight: `${minLines * 17}px`,
            padding: '2px 2px 3px 2px',
            backgroundImage:
              'repeating-linear-gradient(to bottom, transparent 0px, transparent 16px, #64748b 16px, #64748b 17px)',
          }}
        >
          {value}
        </div>
      ) : (
        <div>
          {Array.from({ length: minLines }).map((_, i) => (
            <div
              key={i}
              style={{
                height: '17px',
                borderBottom: '1px solid #64748b',
              }}
            />
          ))}
        </div>
      )}
    </div>
  )
}

/**
 * Official YK Infra Systems — FIELD SERVICE JOB CARD (AMC Emergency Breakdown FSR).
 * Matches the authoritative Field Service Job Card reference layout in A4 portrait,
 * with 100% official YK Infra Systems branding and automatic repeating header on multi-page overflow.
 */
export function AmcBreakdownFsrPrintableView({
  data,
  company,
}: AmcBreakdownFsrPrintableViewProps) {
  const brand = resolveYKCompanyBranding(company)
  const borderColor = '#0f172a'

  const cellStyle: React.CSSProperties = {
    border: `1px solid ${borderColor}`,
    padding: '3.5px 5px',
    fontSize: '9.5px',
    lineHeight: 1.3,
    verticalAlign: 'top',
    color: '#0f172a',
  }

  const labelCellStyle: React.CSSProperties = {
    ...cellStyle,
    fontWeight: 700,
    backgroundColor: '#f8fafc',
  }

  const equipHeaderStyle: React.CSSProperties = {
    border: `1px solid ${borderColor}`,
    padding: '3.5px 4px',
    fontSize: '9px',
    fontWeight: 700,
    textAlign: 'center',
    backgroundColor: '#f1f5f9',
    color: '#0f172a',
  }

  const equipValueStyle: React.CSSProperties = {
    border: `1px solid ${borderColor}`,
    padding: '4.5px 4px',
    fontSize: '9.5px',
    textAlign: 'center',
    color: '#0f172a',
    minHeight: '22px',
    height: '22px',
    wordBreak: 'break-word',
  }

  return (
    <>
      <style>{`
        @page {
          size: A4 portrait;
          margin: 8mm;
        }
        @media print {
          body {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            background: #ffffff !important;
          }
          .no-print {
            display: none !important;
          }
          .yk-fsjc-sheet {
            box-shadow: none !important;
            border: none !important;
            margin: 0 !important;
            padding: 0 !important;
            width: 100% !important;
            max-width: none !important;
          }
          .yk-fsjc-avoid-break {
            break-inside: avoid;
            page-break-inside: avoid;
          }
          thead.yk-fsjc-repeat-header {
            display: table-header-group;
          }
        }
      `}</style>

      <div
        data-testid="yk-breakdown-fsr-pdf-sheet"
        className="yk-fsjc-sheet mx-auto bg-white text-slate-900 shadow-sm border border-slate-200"
        style={{
          width: '210mm',
          maxWidth: '100%',
          padding: '8mm 9mm',
          fontFamily: "'Segoe UI', Arial, Helvetica, sans-serif",
          boxSizing: 'border-box',
        }}
      >
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          {/* Repeating Header for Multi-Page Support */}
          <thead className="yk-fsjc-repeat-header">
            <tr>
              <td style={{ padding: 0 }}>
                {/* Top GSTIN & Cell Bar */}
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    fontSize: '9.5px',
                    fontWeight: 700,
                    color: '#0f172a',
                    marginBottom: '4px',
                  }}
                >
                  <span>GSTIN : {brand.gstNo}</span>
                  <span>Cell : {brand.phone}</span>
                </div>

                {/* Official YK Infra Systems Brand Block */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    paddingBottom: '6px',
                  }}
                >
                  <div style={{ flexShrink: 0 }}>
                    <YKDocumentLogo heightPx={50} />
                  </div>
                  <div style={{ flex: 1, textAlign: 'center' }}>
                    <div
                      style={{
                        fontSize: '21px',
                        fontWeight: 900,
                        color: '#1e3a8a',
                        letterSpacing: '0.6px',
                        lineHeight: 1.08,
                      }}
                    >
                      {brand.companyName}
                    </div>
                    <div
                      style={{
                        fontSize: '12px',
                        fontWeight: 700,
                        fontStyle: 'italic',
                        color: '#1e3a8a',
                        marginTop: '1px',
                      }}
                    >
                      Sales &amp; Service
                    </div>
                    <div
                      style={{
                        fontSize: '9px',
                        fontWeight: 600,
                        color: '#1e293b',
                        marginTop: '2px',
                        lineHeight: 1.3,
                      }}
                    >
                      {brand.address}
                    </div>
                  </div>
                  <div style={{ width: '86px', flexShrink: 0 }} />
                </div>

                {/* FSR Ref. No. | FIELD SERVICE JOB CARD | Complaint No. */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'baseline',
                    justifyContent: 'space-between',
                    borderTop: `1.5px solid ${borderColor}`,
                    paddingTop: '4px',
                    paddingBottom: '5px',
                    gap: '8px',
                  }}
                >
                  <div style={{ fontSize: '9.5px', fontWeight: 700, minWidth: '170px' }}>
                    FSR Ref. No. :{' '}
                    <span style={{ color: '#b91c1c', fontWeight: 800 }}>
                      {data.reportNumber || '—'}
                    </span>
                  </div>
                  <div
                    style={{
                      fontSize: '13.5px',
                      fontWeight: 900,
                      letterSpacing: '0.5px',
                      textAlign: 'center',
                      color: '#0f172a',
                      textTransform: 'uppercase',
                    }}
                  >
                    FIELD SERVICE JOB CARD
                  </div>
                  <div
                    style={{
                      fontSize: '9.5px',
                      fontWeight: 700,
                      textAlign: 'right',
                      minWidth: '170px',
                    }}
                  >
                    Complaint No. :{' '}
                    <span style={{ color: '#0f172a', fontWeight: 800 }}>
                      {data.complaintNumber || data.visitCode || '—'}
                    </span>
                  </div>
                </div>
              </td>
            </tr>
          </thead>

          <tbody>
            <tr>
              <td style={{ padding: 0 }}>
                {/* B & C. Customer / Site Address + Failure & Visit Timing Details */}
                <table
                  style={{
                    width: '100%',
                    borderCollapse: 'collapse',
                    tableLayout: 'fixed',
                  }}
                >
                  <colgroup>
                    <col style={{ width: '16%' }} />
                    <col style={{ width: '28%' }} />
                    <col style={{ width: '12%' }} />
                    <col style={{ width: '16%' }} />
                    <col style={{ width: '12%' }} />
                    <col style={{ width: '16%' }} />
                  </colgroup>
                  <tbody>
                    {/* Row 1: Customer block (rowspan 3) + Failure Date + Site Reporting Date */}
                    <tr>
                      <td rowSpan={3} style={labelCellStyle}>
                        Customer Name &amp; Complete Postal Address of Site :
                      </td>
                      <td rowSpan={3} style={cellStyle}>
                        <div style={{ fontWeight: 700, marginBottom: '2px' }}>
                          {data.customerName || '—'}
                        </div>
                        <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                          {data.siteAddress || ''}
                        </div>
                        {data.contractNo && (
                          <div style={{ marginTop: '3px', fontSize: '8.5px', color: '#334155' }}>
                            <strong>AMC Contract:</strong> {data.contractNo}
                          </div>
                        )}
                      </td>
                      <td rowSpan={2} style={labelCellStyle}>
                        Failure
                      </td>
                      <td style={cellStyle}>
                        <strong>Date :</strong> {fmtDate(data.timing.failureDate)}
                      </td>
                      <td rowSpan={2} style={labelCellStyle}>
                        Site Reporting
                      </td>
                      <td style={cellStyle}>
                        <strong>Date :</strong> {fmtDate(data.timing.siteReportingDate)}
                      </td>
                    </tr>

                    {/* Row 2: Failure Time + Site Reporting Time */}
                    <tr>
                      <td style={cellStyle}>
                        <strong>Time :</strong> {data.timing.failureTime}
                      </td>
                      <td style={cellStyle}>
                        <strong>Time :</strong> {data.timing.siteReportingTime}
                      </td>
                    </tr>

                    {/* Row 3: Service Request Date + Job Completed Date */}
                    <tr>
                      <td rowSpan={2} style={labelCellStyle}>
                        Service Request Recd / Planned
                      </td>
                      <td style={cellStyle}>
                        <strong>Date :</strong> {fmtDate(data.timing.serviceRequestDate)}
                      </td>
                      <td rowSpan={2} style={labelCellStyle}>
                        Job Completed
                      </td>
                      <td style={cellStyle}>
                        <strong>Date :</strong> {fmtDate(data.timing.jobCompletedDate)}
                      </td>
                    </tr>

                    {/* Row 4: Equip. SN + Service Request Time + Job Completed Time */}
                    <tr>
                      <td style={labelCellStyle}>Equip. SN :</td>
                      <td style={cellStyle}>{data.equipment.equipSerialNo}</td>
                      <td style={cellStyle}>
                        <strong>Time :</strong> {data.timing.serviceRequestTime}
                      </td>
                      <td style={cellStyle}>
                        <strong>Time :</strong> {data.timing.jobCompletedTime}
                      </td>
                    </tr>
                  </tbody>
                </table>

                {/* D. Generator & Equipment Details 7-Column Strip */}
                <table
                  style={{
                    width: '100%',
                    borderCollapse: 'collapse',
                    tableLayout: 'fixed',
                    marginTop: '-1px',
                  }}
                >
                  <colgroup>
                    <col style={{ width: '15%' }} />
                    <col style={{ width: '15%' }} />
                    <col style={{ width: '16%' }} />
                    <col style={{ width: '14%' }} />
                    <col style={{ width: '13%' }} />
                    <col style={{ width: '16%' }} />
                    <col style={{ width: '11%' }} />
                  </colgroup>
                  <thead>
                    <tr>
                      <th style={equipHeaderStyle}>Eng Model</th>
                      <th style={equipHeaderStyle}>Engine Sr. No.</th>
                      <th style={equipHeaderStyle}>Alt. / Equip Make</th>
                      <th style={equipHeaderStyle}>Alt. Sr. No.</th>
                      <th style={equipHeaderStyle}>OEM</th>
                      <th style={equipHeaderStyle}>KVA / Application</th>
                      <th style={equipHeaderStyle}>Hrs.</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td style={equipValueStyle}>{data.equipment.engineModel}</td>
                      <td style={equipValueStyle}>{data.equipment.engineSerialNo}</td>
                      <td style={equipValueStyle}>{data.equipment.alternatorEquipMake}</td>
                      <td style={equipValueStyle}>{data.equipment.alternatorSerialNo}</td>
                      <td style={equipValueStyle}>{data.equipment.oem}</td>
                      <td style={equipValueStyle}>{data.equipment.kvaApplication}</td>
                      <td style={equipValueStyle}>{data.equipment.runningHours}</td>
                    </tr>
                  </tbody>
                </table>

                {/* E. Complaint Reported / Visit Objective */}
                <RuledSection
                  title="Complaint Reported / Visit Objective :"
                  value={data.complaintReported}
                  minLines={2}
                />

                {/* F. Observations */}
                <RuledSection
                  title="Observations :"
                  value={data.observations}
                  minLines={3}
                />

                {/* G, I, J (Left) + H. Performance Parameters (Right) */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '10px',
                    marginTop: '6px',
                  }}
                >
                  {/* Left Column: Analysis & Work Done, Parts Replaced, Recommendations */}
                  <div style={{ flex: '1 1 62%', minWidth: 0 }}>
                    <RuledSection
                      title="Analysis & Work Done :"
                      value={data.analysisAndWorkDone}
                      minLines={5}
                    />
                    <RuledSection
                      title="Parts Replaced :"
                      value={data.partsReplaced}
                      minLines={3}
                    />
                    <RuledSection
                      title="Recommendations :"
                      value={data.recommendations}
                      minLines={3}
                    />
                  </div>

                  {/* Right Column: Performance Parameters Table */}
                  <div
                    className="yk-fsjc-avoid-break"
                    style={{ flex: '0 0 36%', marginTop: '7px' }}
                  >
                    <table
                      style={{
                        width: '100%',
                        borderCollapse: 'collapse',
                        tableLayout: 'fixed',
                      }}
                    >
                      <colgroup>
                        <col style={{ width: '48%' }} />
                        <col style={{ width: '28%' }} />
                        <col style={{ width: '24%' }} />
                      </colgroup>
                      <thead>
                        <tr>
                          <th
                            colSpan={3}
                            style={{
                              border: `1.5px solid ${borderColor}`,
                              padding: '4px 5px',
                              fontSize: '9.5px',
                              fontWeight: 800,
                              textAlign: 'center',
                              backgroundColor: '#f1f5f9',
                              color: '#0f172a',
                            }}
                          >
                            Performance Parameters
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {AMC_BREAKDOWN_PERFORMANCE_PARAMS.map((param) => (
                          <tr key={param.key}>
                            <td
                              style={{
                                border: `1px solid ${borderColor}`,
                                padding: '3.5px 5px',
                                fontSize: '9px',
                                fontWeight: 600,
                                color: '#0f172a',
                              }}
                            >
                              {param.label}
                            </td>
                            <td
                              style={{
                                border: `1px solid ${borderColor}`,
                                padding: '3.5px 4px',
                                fontSize: '9.5px',
                                fontWeight: 700,
                                textAlign: 'center',
                                color: '#0f172a',
                              }}
                            >
                              {data.performance[param.key] || ''}
                            </td>
                            <td
                              style={{
                                border: `1px solid ${borderColor}`,
                                padding: '3.5px 4px',
                                fontSize: '8.5px',
                                fontWeight: 600,
                                textAlign: 'right',
                                color: '#334155',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {param.unit}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* K. Customer Remarks */}
                <RuledSection
                  title="Customer Remarks :"
                  value={data.customerRemarks}
                  minLines={2}
                />

                {/* L. Name, Signature & Contact Nos */}
                <div className="yk-fsjc-avoid-break" style={{ marginTop: '10px' }}>
                  <div
                    style={{
                      fontSize: '10px',
                      fontWeight: 700,
                      color: '#0f172a',
                      marginBottom: '4px',
                    }}
                  >
                    Name, Signature &amp; Contact Nos :
                  </div>
                  <table
                    style={{
                      width: '100%',
                      borderCollapse: 'collapse',
                      tableLayout: 'fixed',
                    }}
                  >
                    <colgroup>
                      <col style={{ width: '50%' }} />
                      <col style={{ width: '50%' }} />
                    </colgroup>
                    <thead>
                      <tr>
                        <th
                          style={{
                            border: `1.2px solid ${borderColor}`,
                            padding: '4px 6px',
                            fontSize: '9.5px',
                            fontWeight: 700,
                            textAlign: 'center',
                            backgroundColor: '#f8fafc',
                            color: '#0f172a',
                          }}
                        >
                          Technician / YK Infra Systems Representative
                        </th>
                        <th
                          style={{
                            border: `1.2px solid ${borderColor}`,
                            padding: '4px 6px',
                            fontSize: '9.5px',
                            fontWeight: 700,
                            textAlign: 'center',
                            backgroundColor: '#f8fafc',
                            color: '#0f172a',
                          }}
                        >
                          Customer Representative (With Name, Stamp &amp; Contact No.)
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td
                          style={{
                            border: `1.2px solid ${borderColor}`,
                            padding: '6px 8px',
                            height: '82px',
                            verticalAlign: 'bottom',
                          }}
                        >
                          <div
                            style={{
                              minHeight: '42px',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              marginBottom: '4px',
                            }}
                          >
                            {data.technicianSignatureDataUrl && (
                              <img
                                src={data.technicianSignatureDataUrl}
                                alt="Technician signature"
                                style={{ maxHeight: '42px', maxWidth: '180px', objectFit: 'contain' }}
                              />
                            )}
                          </div>
                          <div style={{ fontSize: '9px', color: '#0f172a', lineHeight: 1.35 }}>
                            <div>
                              <strong>Name :</strong> {data.technicianName || '—'}
                            </div>
                            <div>
                              <strong>Contact No. :</strong> {data.technicianPhone || '—'}
                            </div>
                          </div>
                        </td>
                        <td
                          style={{
                            border: `1.2px solid ${borderColor}`,
                            padding: '6px 8px',
                            height: '82px',
                            verticalAlign: 'bottom',
                          }}
                        >
                          <div
                            style={{
                              minHeight: '42px',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              marginBottom: '4px',
                            }}
                          >
                            {data.customerSignatureDataUrl && (
                              <img
                                src={data.customerSignatureDataUrl}
                                alt="Customer representative signature"
                                style={{ maxHeight: '42px', maxWidth: '180px', objectFit: 'contain' }}
                              />
                            )}
                          </div>
                          <div style={{ fontSize: '9px', color: '#0f172a', lineHeight: 1.35 }}>
                            <div>
                              <strong>Name :</strong> {data.customerRepName || '—'}
                            </div>
                            <div>
                              <strong>Contact No. :</strong> {data.customerRepPhone || '—'}
                            </div>
                          </div>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </>
  )
}
