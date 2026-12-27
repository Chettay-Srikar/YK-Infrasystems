import { useState } from 'react'
import {
  countCompletedChecklistItems,
  DG_PM_COMPANY_HEADER,
  DG_PM_PERFORMANCE_ITEMS,
  DG_PM_SECTIONS,
  type DgPmChecklistItemDef,
  type DgPmChecklistItemValue,
  type DgPmCheckSheetData,
  type DgPmHeaderDetails,
  type DgPmRecommendedPart,
} from '../lib/dgPmCheckSheet'
import { SignaturePad } from './SignaturePad'
import { TrashIcon } from './DeleteActionButton'
import { YK_LOGO_NATURAL_HEIGHT, YK_LOGO_NATURAL_WIDTH } from '../lib/branding'

interface DgPmCheckSheetFormProps {
  value: DgPmCheckSheetData
  onChange: (next: DgPmCheckSheetData) => void
  onSaveDraft?: () => void
  onRequestSubmit?: () => void
  savingDraft?: boolean
  submitting?: boolean
  readOnly?: boolean
  draftStatusMessage?: string | null
  validationError?: string | null
}

function emptyItemValue(): DgPmChecklistItemValue {
  return { status: '', remarks: '' }
}

export function DgPmCheckSheetForm({
  value,
  onChange,
  onSaveDraft,
  onRequestSubmit,
  savingDraft = false,
  submitting = false,
  readOnly = false,
  draftStatusMessage = null,
  validationError = null,
}: DgPmCheckSheetFormProps) {
  const [expandedRemarks, setExpandedRemarks] = useState<Record<number, boolean>>({})
  const disabled = readOnly || savingDraft || submitting

  const { answered, total } = countCompletedChecklistItems(value)

  function updateHeader<K extends keyof DgPmHeaderDetails>(field: K, val: string) {
    onChange({
      ...value,
      header: { ...value.header, [field]: val },
      updatedAt: new Date().toISOString(),
    })
  }

  function updateItem(no: number, patch: Partial<DgPmChecklistItemValue>) {
    const current = value.items[no] ?? emptyItemValue()
    onChange({
      ...value,
      items: {
        ...value.items,
        [no]: { ...current, ...patch },
      },
      updatedAt: new Date().toISOString(),
    })
  }

  function toggleStatusOption(no: number, option: string) {
    if (disabled) return
    const current = value.items[no]?.status ?? ''
    updateItem(no, { status: current === option ? '' : option })
  }

  function updatePerformanceReading(no: number, col: 'noLoad' | 'onLoad', val: string) {
    const current = value.performance.readings[no] ?? { noLoad: '', onLoad: '' }
    onChange({
      ...value,
      performance: {
        ...value.performance,
        readings: {
          ...value.performance.readings,
          [no]: { ...current, [col]: val },
        },
      },
      updatedAt: new Date().toISOString(),
    })
  }

  function addRecommendedPart() {
    const nextPart: DgPmRecommendedPart = {
      id: crypto.randomUUID(),
      partName: '',
      partNumber: '',
      quantity: '1',
      remarks: '',
    }
    onChange({
      ...value,
      recommendedParts: [...value.recommendedParts, nextPart],
      updatedAt: new Date().toISOString(),
    })
  }

  function updateRecommendedPart(
    partId: string,
    field: keyof Omit<DgPmRecommendedPart, 'id'>,
    val: string
  ) {
    onChange({
      ...value,
      recommendedParts: value.recommendedParts.map((p) =>
        p.id === partId ? { ...p, [field]: val } : p
      ),
      updatedAt: new Date().toISOString(),
    })
  }

  function removeRecommendedPart(partId: string) {
    onChange({
      ...value,
      recommendedParts: value.recommendedParts.filter((p) => p.id !== partId),
      updatedAt: new Date().toISOString(),
    })
  }

  function renderOptionButtons(item: DgPmChecklistItemDef, itemVal: DgPmChecklistItemValue) {
    if (item.options.length === 0) return null
    return (
      <div className="flex flex-wrap gap-2">
        {item.options.map((opt) => {
          const selected = itemVal.status === opt
          return (
            <button
              key={opt}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={`Item ${item.no} - ${opt}`}
              disabled={disabled}
              onClick={() => toggleStatusOption(item.no, opt)}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                selected
                  ? 'border-[#0c4a6e] bg-[#0c4a6e] text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              } ${disabled ? 'opacity-75 cursor-not-allowed' : 'cursor-pointer'}`}
            >
              <span
                aria-hidden="true"
                className={`inline-flex h-3.5 w-3.5 items-center justify-center rounded-sm border text-[10px] leading-none ${
                  selected
                    ? 'border-white bg-white text-[#0c4a6e]'
                    : 'border-slate-400 bg-white text-transparent'
                }`}
              >
                ✓
              </span>
              <span>{opt}</span>
            </button>
          )
        })}
      </div>
    )
  }

  function renderExtraFields(item: DgPmChecklistItemDef, itemVal: DgPmChecklistItemValue) {
    if (!item.extraFields || item.extraFields.length === 0) return null
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2">
        {item.extraFields.map((field) => (
          <div key={field.key}>
            <label className="block text-[11px] font-semibold uppercase text-slate-600 mb-0.5">
              {field.label}
            </label>
            <input
              type={field.inputType ?? 'text'}
              step="any"
              aria-label={`Item ${item.no} ${field.label}`}
              value={itemVal[field.key] ?? ''}
              onChange={(e) => updateItem(item.no, { [field.key]: e.target.value })}
              disabled={disabled}
              placeholder={field.placeholder}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-[#0c4a6e] focus:outline-none disabled:bg-slate-100"
            />
          </div>
        ))}
      </div>
    )
  }

  return (
    <div data-testid="dg-pm-check-sheet-form" className="space-y-5">
      {/* PART 1 — COMPANY HEADER */}
      <div className="rounded-lg border-2 border-[#0c4a6e] bg-white overflow-hidden">
        <div className="p-4 flex flex-col sm:flex-row items-center gap-3 border-b border-[#0c4a6e]/30">
          <img
            src={DG_PM_COMPANY_HEADER.logoPath}
            alt="YK Infra Systems Logo"
            width={YK_LOGO_NATURAL_WIDTH}
            height={YK_LOGO_NATURAL_HEIGHT}
            className="h-12 w-auto object-contain shrink-0"
          />
          <div className="text-center flex-1 space-y-0.5">
            <h3 className="text-lg sm:text-xl font-extrabold tracking-wide text-[#0c4a6e] uppercase">
              {DG_PM_COMPANY_HEADER.companyName}
            </h3>
            <p className="text-xs font-semibold text-[#0c4a6e]">
              {DG_PM_COMPANY_HEADER.tagline1}
            </p>
            <p className="text-xs font-bold text-[#0c4a6e]">
              {DG_PM_COMPANY_HEADER.tagline2}
            </p>
            <p className="text-[11px] text-slate-700 leading-snug">
              {DG_PM_COMPANY_HEADER.addressLine1} {DG_PM_COMPANY_HEADER.addressLine2}
            </p>
            <p className="text-[11px] font-medium text-slate-700">
              Cell: {DG_PM_COMPANY_HEADER.cell} · Email: {DG_PM_COMPANY_HEADER.email}
            </p>
            <p className="text-xs font-bold text-[#0c4a6e]">
              GSTIN: {DG_PM_COMPANY_HEADER.gstin}
            </p>
          </div>
        </div>
        <div className="bg-[#0c4a6e] text-white px-4 py-2 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs sm:text-sm font-bold tracking-wider uppercase">
            {DG_PM_COMPANY_HEADER.sheetTitle}
          </span>
          <span className="text-xs font-medium bg-white/15 rounded px-2 py-0.5">
            {answered} / {total} Checks Filled
          </span>
        </div>
      </div>

      {draftStatusMessage && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800">
          {draftStatusMessage}
        </div>
      )}

      {validationError && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
        >
          {validationError}
        </div>
      )}

      {/* PART 2 — CUSTOMER, GENERATOR AND VISIT DETAILS (2-Column Original Structure) */}
      <section className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
        <h4 className="text-xs font-bold uppercase tracking-wider text-[#0c4a6e] border-b border-slate-200 pb-2">
          Customer, Generator &amp; Visit Details
        </h4>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          {/* Left Column */}
          <div className="space-y-2.5">
            <div>
              <label className="block font-semibold text-slate-700 mb-0.5">CUSTOMER NAME</label>
              <input
                type="text"
                aria-label="Customer Name"
                value={value.header.customerName}
                onChange={(e) => updateHeader('customerName', e.target.value)}
                disabled={disabled}
                className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900 disabled:bg-slate-100"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-0.5">SITE ADDRESS</label>
              <input
                type="text"
                aria-label="Site Address"
                value={value.header.siteAddress}
                onChange={(e) => updateHeader('siteAddress', e.target.value)}
                disabled={disabled}
                className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900 disabled:bg-slate-100"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold text-slate-700 mb-0.5">SITE ID</label>
                <input
                  type="text"
                  aria-label="Site ID"
                  value={value.header.siteId}
                  onChange={(e) => updateHeader('siteId', e.target.value)}
                  disabled={disabled}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900 disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-0.5">PHONE</label>
                <input
                  type="text"
                  aria-label="Phone"
                  value={value.header.phone}
                  onChange={(e) => updateHeader('phone', e.target.value)}
                  disabled={disabled}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900 disabled:bg-slate-100"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold text-slate-700 mb-0.5">ENGINE SR. NO.</label>
                <input
                  type="text"
                  aria-label="Engine Sr. No."
                  value={value.header.engineSrNo}
                  onChange={(e) => updateHeader('engineSrNo', e.target.value)}
                  disabled={disabled}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900 disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-0.5">ENGINE MODEL</label>
                <input
                  type="text"
                  aria-label="Engine Model"
                  value={value.header.engineModel}
                  onChange={(e) => updateHeader('engineModel', e.target.value)}
                  disabled={disabled}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900 disabled:bg-slate-100"
                />
              </div>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-0.5">
                ALT MAKE &amp; SERIAL NO.
              </label>
              <input
                type="text"
                aria-label="Alt Make & Serial No."
                value={value.header.altMakeSerialNo}
                onChange={(e) => updateHeader('altMakeSerialNo', e.target.value)}
                disabled={disabled}
                className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900 disabled:bg-slate-100"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold text-slate-700 mb-0.5">
                  PANEL - AMF / MANUAL (PIU)
                </label>
                <input
                  type="text"
                  aria-label="Panel - AMF / Manual (PIU)"
                  value={value.header.panelAmfManual}
                  onChange={(e) => updateHeader('panelAmfManual', e.target.value)}
                  disabled={disabled}
                  placeholder="AMF / Manual"
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900 disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-0.5">
                  LAST PM HOURS &amp; DATE
                </label>
                <input
                  type="text"
                  aria-label="Last PM Hours & Date"
                  value={value.header.lastPmHoursDate}
                  onChange={(e) => updateHeader('lastPmHoursDate', e.target.value)}
                  disabled={disabled}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900 disabled:bg-slate-100"
                />
              </div>
            </div>
          </div>

          {/* Right Column */}
          <div className="space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold text-slate-700 mb-0.5">REPORT NUMBER</label>
                <input
                  type="text"
                  aria-label="Report Number"
                  value={value.header.reportNumber}
                  onChange={(e) => updateHeader('reportNumber', e.target.value)}
                  disabled={disabled}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900 disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-0.5">
                  DATE &amp; TIME ATTENDED
                </label>
                <input
                  type="text"
                  aria-label="Date & Time Attended"
                  value={value.header.dateTimeAttended}
                  onChange={(e) => updateHeader('dateTimeAttended', e.target.value)}
                  disabled={disabled}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900 disabled:bg-slate-100"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold text-slate-700 mb-0.5">
                  COMPLAINT / REQUEST NO.
                </label>
                <input
                  type="text"
                  aria-label="Complaint / Request No."
                  value={value.header.complaintRequestNo}
                  onChange={(e) => updateHeader('complaintRequestNo', e.target.value)}
                  disabled={disabled}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900 disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-0.5">OEM NAME</label>
                <input
                  type="text"
                  aria-label="OEM Name"
                  value={value.header.oemName}
                  onChange={(e) => updateHeader('oemName', e.target.value)}
                  disabled={disabled}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900 disabled:bg-slate-100"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold text-slate-700 mb-0.5">
                  ALTERNATOR FRAME SIZE
                </label>
                <input
                  type="text"
                  aria-label="Alternator Frame Size"
                  value={value.header.alternatorFrameSize}
                  onChange={(e) => updateHeader('alternatorFrameSize', e.target.value)}
                  disabled={disabled}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900 disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-0.5">
                  GENSET SR. NO. &amp; KVA/PH
                </label>
                <input
                  type="text"
                  aria-label="Genset Sr. No. & KVA/HP"
                  value={value.header.gensetSrNoKvaPh}
                  onChange={(e) => updateHeader('gensetSrNoKvaPh', e.target.value)}
                  disabled={disabled}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900 disabled:bg-slate-100"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold text-slate-700 mb-0.5">
                  GENSET RUNNING HOURS
                </label>
                <input
                  type="text"
                  aria-label="Genset Running Hours"
                  value={value.header.gensetRunningHours}
                  onChange={(e) => updateHeader('gensetRunningHours', e.target.value)}
                  disabled={disabled}
                  placeholder="e.g. 192"
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900 disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-0.5">
                  PIU RUNNING HOURS
                </label>
                <input
                  type="text"
                  aria-label="PIU Running Hours"
                  value={value.header.piuRunningHours}
                  onChange={(e) => updateHeader('piuRunningHours', e.target.value)}
                  disabled={disabled}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900 disabled:bg-slate-100"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold text-slate-700 mb-0.5">
                  AMF PANEL / PIU MAKE
                </label>
                <input
                  type="text"
                  aria-label="AMF Panel / PIU Make"
                  value={value.header.amfPanelPiuMake}
                  onChange={(e) => updateHeader('amfPanelPiuMake', e.target.value)}
                  disabled={disabled}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900 disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-0.5">CHECK EARTHING</label>
                <input
                  type="text"
                  aria-label="Check Earthing"
                  value={value.header.checkEarthing}
                  onChange={(e) => updateHeader('checkEarthing', e.target.value)}
                  disabled={disabled}
                  placeholder="e.g. OK / 1.2 Ohms"
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900 disabled:bg-slate-100"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* PART 3 — COMPLETE CHECKLIST ITEMS 1–44 */}
      {DG_PM_SECTIONS.map((section) => (
        <section
          key={section.id}
          data-testid={`dg-pm-section-${section.id}`}
          className="rounded-lg border border-slate-200 bg-white overflow-hidden"
        >
          <div className="bg-sky-50 border-b border-slate-200 px-4 py-2.5">
            <h4 className="text-xs sm:text-sm font-bold uppercase tracking-wide text-[#0c4a6e]">
              {section.title}
            </h4>
          </div>

          {/* Mobile Card Layout (< lg) */}
          <div className="divide-y divide-slate-200 lg:hidden">
            {section.items.map((item) => {
              const itemVal = value.items[item.no] ?? emptyItemValue()
              const showRemark = Boolean(expandedRemarks[item.no] || itemVal.remarks)
              return (
                <div key={item.no} className="p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-900 leading-snug">
                      <span className="inline-block min-w-6 font-bold text-[#0c4a6e]">
                        {item.no}.
                      </span>{' '}
                      {item.description}
                    </p>
                    {!disabled && !showRemark && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedRemarks((prev) => ({ ...prev, [item.no]: true }))
                        }
                        className="text-[11px] font-medium text-slate-500 hover:text-slate-800 shrink-0 cursor-pointer"
                      >
                        + Note
                      </button>
                    )}
                  </div>

                  {renderOptionButtons(item, itemVal)}
                  {renderExtraFields(item, itemVal)}

                  {showRemark && (
                    <input
                      type="text"
                      aria-label={`Item ${item.no} Remarks`}
                      value={itemVal.remarks ?? ''}
                      onChange={(e) => updateItem(item.no, { remarks: e.target.value })}
                      disabled={disabled}
                      placeholder="Optional item remarks..."
                      className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 disabled:bg-slate-100"
                    />
                  )}
                </div>
              )
            })}
          </div>

          {/* Desktop Tabular Layout (lg+) */}
          <div className="hidden lg:block overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead className="bg-slate-50 text-left uppercase text-[11px] text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2 w-12">No.</th>
                  <th className="px-3 py-2 w-[42%]">Check Activity</th>
                  <th className="px-3 py-2 w-[38%]">Status / Reading</th>
                  <th className="px-3 py-2 w-[20%]">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {section.items.map((item) => {
                  const itemVal = value.items[item.no] ?? emptyItemValue()
                  return (
                    <tr key={item.no} className="hover:bg-slate-50/70 align-top">
                      <td className="px-3 py-2.5 font-bold text-[#0c4a6e]">{item.no}.</td>
                      <td className="px-3 py-2.5 font-medium text-slate-900 leading-snug">
                        {item.description}
                      </td>
                      <td className="px-3 py-2">
                        {renderOptionButtons(item, itemVal)}
                        {renderExtraFields(item, itemVal)}
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="text"
                          aria-label={`Item ${item.no} Remarks`}
                          value={itemVal.remarks ?? ''}
                          onChange={(e) => updateItem(item.no, { remarks: e.target.value })}
                          disabled={disabled}
                          placeholder="Remarks..."
                          className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800 placeholder:text-slate-400 disabled:bg-slate-100"
                        />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      ))}

      {/* PART 4 — PERFORMANCE PARAMETERS (ITEMS 45–52) */}
      <section
        data-testid="dg-pm-section-performance"
        className="rounded-lg border border-slate-200 bg-white overflow-hidden"
      >
        <div className="bg-sky-50 border-b border-slate-200 px-4 py-2.5">
          <h4 className="text-xs sm:text-sm font-bold uppercase tracking-wide text-[#0c4a6e]">
            PERFORMANCE PARAMETERS (RUN-30 MINUTES ON LOAD)
          </h4>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead className="bg-slate-50 text-left uppercase text-[11px] text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-3 py-2 w-10">No.</th>
                <th className="px-3 py-2">Parameter</th>
                <th className="px-3 py-2 w-40">NO LOAD PARAMETERS</th>
                <th className="px-3 py-2 w-40">ON LOAD PARAMETERS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {DG_PM_PERFORMANCE_ITEMS.map((param) => {
                if (param.kind === 'solenoid_battery') {
                  return (
                    <tr key={param.no} className="align-top">
                      <td className="px-3 py-2.5 font-bold text-[#0c4a6e]">{param.no}.</td>
                      <td className="px-3 py-2.5 font-medium text-slate-900">{param.label}</td>
                      <td className="px-3 py-2 space-y-1.5">
                        <input
                          type="text"
                          aria-label="Solenoid Hold Time"
                          value={value.performance.solenoidHoldTime}
                          onChange={(e) =>
                            onChange({
                              ...value,
                              performance: {
                                ...value.performance,
                                solenoidHoldTime: e.target.value,
                              },
                              updatedAt: new Date().toISOString(),
                            })
                          }
                          disabled={disabled}
                          placeholder="e.g. 12 sec"
                          className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 disabled:bg-slate-100"
                        />
                        <div className="flex flex-wrap gap-1.5">
                          {(['OK', 'CORRECTED'] as const).map((st) => {
                            const active = value.performance.solenoidStatus === st
                            return (
                              <button
                                key={st}
                                type="button"
                                role="radio"
                                aria-checked={active}
                                aria-label={`Item 51 - ${st}`}
                                disabled={disabled}
                                onClick={() =>
                                  onChange({
                                    ...value,
                                    performance: {
                                      ...value.performance,
                                      solenoidStatus: active ? '' : st,
                                    },
                                    updatedAt: new Date().toISOString(),
                                  })
                                }
                                className={`rounded border px-2 py-1 text-[11px] font-semibold ${
                                  active
                                    ? 'border-[#0c4a6e] bg-[#0c4a6e] text-white'
                                    : 'border-slate-300 bg-white text-slate-700'
                                } ${disabled ? 'opacity-75 cursor-not-allowed' : 'cursor-pointer'}`}
                              >
                                {st}
                              </button>
                            )
                          })}
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <label className="block text-[10px] font-bold uppercase text-slate-600 mb-0.5">
                          BATTERY BACK UP TIME
                        </label>
                        <input
                          type="text"
                          aria-label="Battery Backup Time"
                          value={value.performance.batteryBackupTime}
                          onChange={(e) =>
                            onChange({
                              ...value,
                              performance: {
                                ...value.performance,
                                batteryBackupTime: e.target.value,
                              },
                              updatedAt: new Date().toISOString(),
                            })
                          }
                          disabled={disabled}
                          placeholder="e.g. 24 hrs"
                          className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 disabled:bg-slate-100"
                        />
                      </td>
                    </tr>
                  )
                }

                const r = value.performance.readings[param.no] ?? { noLoad: '', onLoad: '' }
                return (
                  <tr key={param.no} className="align-middle">
                    <td className="px-3 py-2.5 font-bold text-[#0c4a6e]">{param.no}.</td>
                    <td className="px-3 py-2.5 font-medium text-slate-900">{param.label}</td>
                    <td className="px-3 py-2">
                      <input
                        type="text"
                        aria-label={`Item ${param.no} No Load`}
                        value={r.noLoad}
                        onChange={(e) => updatePerformanceReading(param.no, 'noLoad', e.target.value)}
                        disabled={disabled}
                        placeholder={param.unitHint}
                        className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 disabled:bg-slate-100"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="text"
                        aria-label={`Item ${param.no} On Load`}
                        value={r.onLoad}
                        onChange={(e) => updatePerformanceReading(param.no, 'onLoad', e.target.value)}
                        disabled={disabled}
                        placeholder={param.unitHint}
                        className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 disabled:bg-slate-100"
                      />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* PART 5 — RECOMMENDATION / SUGGESTED PARTS REPLACEMENTS */}
      <section className="rounded-lg border border-slate-200 bg-white p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
          <div>
            <h4 className="text-xs sm:text-sm font-bold uppercase tracking-wide text-[#0c4a6e]">
              RECOMMENDATION / SUGGESTED PARTS REPLACEMENTS BY MAGIEC TECHNICIAN
            </h4>
            <p className="text-[11px] text-slate-500">
              Suggested parts are for quotation/invoice review only and do not deduct inventory stock.
            </p>
          </div>
          {!disabled && (
            <button
              type="button"
              data-testid="add-recommended-part-btn"
              onClick={addRecommendedPart}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
            >
              + Add Suggested Part
            </button>
          )}
        </div>

        {value.recommendedParts.length > 0 && (
          <div className="space-y-2.5">
            {value.recommendedParts.map((part, idx) => (
              <div
                key={part.id}
                className="rounded-md border border-slate-200 bg-slate-50 p-3 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
              >
                <div className="sm:col-span-4">
                  <label className="block text-[11px] font-medium text-slate-700 mb-0.5">
                    Part Name #{idx + 1}
                  </label>
                  <input
                    type="text"
                    aria-label={`Recommended Part ${idx + 1} Name`}
                    value={part.partName}
                    onChange={(e) => updateRecommendedPart(part.id, 'partName', e.target.value)}
                    disabled={disabled}
                    placeholder="e.g. Air Filter"
                    className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 disabled:bg-slate-100"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-medium text-slate-700 mb-0.5">
                    Part Number
                  </label>
                  <input
                    type="text"
                    aria-label={`Recommended Part ${idx + 1} Number`}
                    value={part.partNumber}
                    onChange={(e) => updateRecommendedPart(part.id, 'partNumber', e.target.value)}
                    disabled={disabled}
                    placeholder="Optional"
                    className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 disabled:bg-slate-100"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-medium text-slate-700 mb-0.5">
                    Quantity
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="any"
                    aria-label={`Recommended Part ${idx + 1} Quantity`}
                    value={part.quantity}
                    onChange={(e) => updateRecommendedPart(part.id, 'quantity', e.target.value)}
                    disabled={disabled}
                    className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 disabled:bg-slate-100"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-medium text-slate-700 mb-0.5">
                    Remarks
                  </label>
                  <input
                    type="text"
                    aria-label={`Recommended Part ${idx + 1} Remarks`}
                    value={part.remarks}
                    onChange={(e) => updateRecommendedPart(part.id, 'remarks', e.target.value)}
                    disabled={disabled}
                    placeholder="Notes"
                    className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 disabled:bg-slate-100"
                  />
                </div>
                <div className="sm:col-span-1 flex justify-end">
                  {!disabled && (
                    <button
                      type="button"
                      aria-label={`Remove Recommended Part ${idx + 1}`}
                      onClick={() => removeRecommendedPart(part.id)}
                      className="inline-flex items-center justify-center rounded-md border border-red-200 bg-red-50 p-1.5 text-red-700 hover:bg-red-100 cursor-pointer"
                    >
                      <TrashIcon className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Additional Technician Recommendations / Observations
          </label>
          <textarea
            rows={2}
            aria-label="Technician Recommendations"
            value={value.recommendationNotes}
            onChange={(e) =>
              onChange({
                ...value,
                recommendationNotes: e.target.value,
                updatedAt: new Date().toISOString(),
              })
            }
            disabled={disabled}
            placeholder="Additional service findings or follow-up work recommended..."
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-100"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              NAME OF TECHNICIAN
            </label>
            <input
              type="text"
              aria-label="Name of Technician"
              value={value.technicianName}
              onChange={(e) =>
                onChange({
                  ...value,
                  technicianName: e.target.value,
                  updatedAt: new Date().toISOString(),
                })
              }
              disabled={disabled}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              TECHNICIAN MOBILE
            </label>
            <input
              type="tel"
              aria-label="Technician Mobile"
              value={value.technicianMobile}
              onChange={(e) =>
                onChange({
                  ...value,
                  technicianMobile: e.target.value,
                  updatedAt: new Date().toISOString(),
                })
              }
              disabled={disabled}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-100"
            />
          </div>
          <div className="sm:col-span-2">
            <SignaturePad
              label="TECHNICIAN SIGNATURE"
              testId="technician-signature-pad"
              value={value.technicianSignatureDataUrl}
              onChange={(sig) =>
                onChange({
                  ...value,
                  technicianSignatureDataUrl: sig,
                  updatedAt: new Date().toISOString(),
                })
              }
              disabled={disabled}
            />
          </div>
        </div>
      </section>

      {/* PART 6 — CUSTOMER REMARKS AND SIGN-OFF */}
      <section className="rounded-lg border border-slate-200 bg-white p-4 space-y-4">
        <h4 className="text-xs sm:text-sm font-bold uppercase tracking-wide text-[#0c4a6e] border-b border-slate-200 pb-2">
          CUSTOMER REMARKS
        </h4>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Customer Remarks</label>
          <textarea
            rows={3}
            aria-label="Customer Remarks"
            value={value.customerRemarks}
            onChange={(e) =>
              onChange({
                ...value,
                customerRemarks: e.target.value,
                updatedAt: new Date().toISOString(),
              })
            }
            disabled={disabled}
            placeholder="Customer feedback or remarks..."
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-100"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              CUSTOMER REPRESENTATIVE NAME
            </label>
            <input
              type="text"
              aria-label="Customer Representative Name"
              value={value.customerRepName}
              onChange={(e) =>
                onChange({
                  ...value,
                  customerRepName: e.target.value,
                  updatedAt: new Date().toISOString(),
                })
              }
              disabled={disabled}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">DESIGNATION</label>
            <input
              type="text"
              aria-label="Customer Representative Designation"
              value={value.customerRepDesignation}
              onChange={(e) =>
                onChange({
                  ...value,
                  customerRepDesignation: e.target.value,
                  updatedAt: new Date().toISOString(),
                })
              }
              disabled={disabled}
              placeholder="e.g. Facility Manager"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              MOBILE NUMBER
            </label>
            <input
              type="tel"
              aria-label="Customer Representative Mobile"
              value={value.customerRepMobile}
              onChange={(e) =>
                onChange({
                  ...value,
                  customerRepMobile: e.target.value,
                  updatedAt: new Date().toISOString(),
                })
              }
              disabled={disabled}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-100"
            />
          </div>
        </div>

        <SignaturePad
          label="CUSTOMER SIGNATURE & SEAL"
          testId="customer-signature-pad"
          value={value.customerSignatureDataUrl}
          onChange={(sig) =>
            onChange({
              ...value,
              customerSignatureDataUrl: sig,
              updatedAt: new Date().toISOString(),
            })
          }
          disabled={disabled}
        />

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 text-[11px] text-slate-500">
          <span>{DG_PM_COMPANY_HEADER.formatNo}</span>
          <span>{DG_PM_COMPANY_HEADER.revNo}</span>
          <span>DATE: {value.reportDate}</span>
        </div>
      </section>

      {/* Action Buttons (Draft Save + Submit) */}
      {!readOnly && (
        <div className="flex flex-col sm:flex-row gap-3 pt-1">
          {onSaveDraft && (
            <button
              type="button"
              data-testid="save-pm-draft-btn"
              disabled={disabled}
              onClick={onSaveDraft}
              className="w-full sm:w-auto rounded-md border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              {savingDraft ? 'Saving Draft...' : 'Save as Draft'}
            </button>
          )}
          {onRequestSubmit && (
            <button
              type="button"
              data-testid="submit-pm-report-btn"
              disabled={disabled}
              onClick={onRequestSubmit}
              className="w-full sm:flex-1 rounded-md bg-emerald-700 px-5 py-3 text-sm sm:text-base font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Submitting...' : 'Submit Report & Complete Visit'}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
