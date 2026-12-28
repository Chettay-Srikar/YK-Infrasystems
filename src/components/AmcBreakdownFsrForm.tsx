import {
  AMC_BREAKDOWN_PERFORMANCE_PARAMS,
  type AmcBreakdownEquipmentDetails,
  type AmcBreakdownFsrData,
  type AmcBreakdownPerformanceParams,
  type AmcBreakdownTimingDetails,
} from '../lib/amcBreakdownFsr'
import { resolveYKCompanyBranding, YKDocumentLogo } from './YKDocumentBrandHeader'
import { SignaturePad } from './SignaturePad'
import type { CompanySettings } from '../types/database'

interface AmcBreakdownFsrFormProps {
  value: AmcBreakdownFsrData
  company: CompanySettings | null
  onChange: (next: AmcBreakdownFsrData) => void
  readOnly?: boolean
  onSaveDraft?: () => void
  onRequestSubmit?: () => void
  savingDraft?: boolean
  submitting?: boolean
  draftStatusMessage?: string | null
  validationError?: string | null
}

const inputCls =
  'w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-[#0c4a6e] focus:outline-none disabled:bg-slate-100 disabled:text-slate-700'

const labelCls = 'block text-[11px] font-semibold text-slate-700 mb-0.5'

export function AmcBreakdownFsrForm({
  value,
  company,
  onChange,
  readOnly = false,
  onSaveDraft,
  onRequestSubmit,
  savingDraft = false,
  submitting = false,
  draftStatusMessage,
  validationError,
}: AmcBreakdownFsrFormProps) {
  const brand = resolveYKCompanyBranding(company)
  const disabled = readOnly || savingDraft || submitting

  function updateField<K extends keyof AmcBreakdownFsrData>(
    key: K,
    nextVal: AmcBreakdownFsrData[K]
  ) {
    onChange({
      ...value,
      [key]: nextVal,
      updatedAt: new Date().toISOString(),
    })
  }

  function updateTiming<K extends keyof AmcBreakdownTimingDetails>(key: K, nextVal: string) {
    onChange({
      ...value,
      timing: {
        ...value.timing,
        [key]: nextVal,
      },
      updatedAt: new Date().toISOString(),
    })
  }

  function updateEquipment<K extends keyof AmcBreakdownEquipmentDetails>(key: K, nextVal: string) {
    onChange({
      ...value,
      equipment: {
        ...value.equipment,
        [key]: nextVal,
      },
      updatedAt: new Date().toISOString(),
    })
  }

  function updatePerformance<K extends keyof AmcBreakdownPerformanceParams>(
    key: K,
    nextVal: string
  ) {
    onChange({
      ...value,
      performance: {
        ...value.performance,
        [key]: nextVal,
      },
      updatedAt: new Date().toISOString(),
    })
  }

  return (
    <div className="space-y-5" data-testid="amc-breakdown-fsr-form">
      {/* Official YK Infra Systems Branded Header */}
      <div className="rounded-lg border-2 border-[#1e3a8a] bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2 text-[11px] font-semibold text-slate-700">
          <span>GSTIN: {brand.gstNo}</span>
          <span>Cell: {brand.phone}</span>
        </div>
        <div className="mt-3 flex flex-col sm:flex-row items-center gap-4">
          <YKDocumentLogo heightPx={54} />
          <div className="text-center sm:text-left flex-1">
            <h2 className="text-xl font-black tracking-wide text-[#1e3a8a]">{brand.companyName}</h2>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-800">
              Sales &amp; Service
            </p>
            <p className="text-[11px] text-slate-600 mt-0.5">{brand.address}</p>
          </div>
          <div className="text-center sm:text-right">
            <span className="inline-block rounded bg-red-600 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-white">
              AMC Emergency Breakdown
            </span>
            <p className="mt-1 text-xs font-bold text-slate-900">
              {value.visitCode}
              {value.contractNo ? ` · ${value.contractNo}` : ''}
            </p>
          </div>
        </div>
        <div className="mt-3 border-t border-[#1e3a8a]/30 pt-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-slate-700">
            FSR Ref. No.: <strong className="text-slate-900">{value.reportNumber || 'Auto on Submit'}</strong>
          </p>
          <p className="text-sm font-extrabold uppercase tracking-wide text-[#1e3a8a]">
            FIELD SERVICE JOB CARD
          </p>
          <p className="text-xs font-semibold text-slate-700">
            Complaint No.: <strong className="text-slate-900">{value.complaintNumber || value.visitCode}</strong>
          </p>
        </div>
      </div>

      {/* A & B. Document Identification, Customer & Site Details */}
      <section className="rounded-lg border border-slate-200 bg-slate-50/60 p-4 space-y-3">
        <h4 className="text-xs font-bold uppercase tracking-wide text-[#1e3a8a]">
          A. Document, Customer &amp; Site Details
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label htmlFor="bd_fsr_ref_no" className={labelCls}>
              FSR Reference Number
            </label>
            <input
              id="bd_fsr_ref_no"
              type="text"
              value={value.reportNumber || 'Auto-generated on submit'}
              disabled
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="bd_complaint_no" className={labelCls}>
              Complaint Number
            </label>
            <input
              id="bd_complaint_no"
              type="text"
              value={value.complaintNumber}
              onChange={(e) => updateField('complaintNumber', e.target.value)}
              disabled={disabled}
              placeholder="e.g. BD-AMC-001"
              className={inputCls}
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="bd_customer_name" className={labelCls}>
              Customer Name
            </label>
            <input
              id="bd_customer_name"
              type="text"
              value={value.customerName}
              onChange={(e) => updateField('customerName', e.target.value)}
              disabled={disabled}
              className={inputCls}
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <label htmlFor="bd_site_address" className={labelCls}>
              Complete Postal Address of Site
            </label>
            <textarea
              id="bd_site_address"
              rows={2}
              value={value.siteAddress}
              onChange={(e) => updateField('siteAddress', e.target.value)}
              disabled={disabled}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="bd_equip_sn" className={labelCls}>
              Equipment Serial Number (Equip. SN)
            </label>
            <input
              id="bd_equip_sn"
              type="text"
              value={value.equipment.equipSerialNo}
              onChange={(e) => updateEquipment('equipSerialNo', e.target.value)}
              disabled={disabled}
              className={inputCls}
            />
          </div>
        </div>
      </section>

      {/* C. Failure & Visit Timing Details */}
      <section className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
        <h4 className="text-xs font-bold uppercase tracking-wide text-[#1e3a8a]">
          B. Failure &amp; Visit Timing Details
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-md border border-slate-200 bg-slate-50/70 p-2.5 space-y-2">
            <p className="text-[11px] font-bold uppercase text-slate-700">Failure</p>
            <div>
              <label htmlFor="bd_failure_date" className={labelCls}>
                Failure Date
              </label>
              <input
                id="bd_failure_date"
                type="date"
                value={value.timing.failureDate}
                onChange={(e) => updateTiming('failureDate', e.target.value)}
                disabled={disabled}
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor="bd_failure_time" className={labelCls}>
                Failure Time
              </label>
              <input
                id="bd_failure_time"
                type="time"
                value={value.timing.failureTime}
                onChange={(e) => updateTiming('failureTime', e.target.value)}
                disabled={disabled}
                className={inputCls}
              />
            </div>
          </div>

          <div className="rounded-md border border-slate-200 bg-slate-50/70 p-2.5 space-y-2">
            <p className="text-[11px] font-bold uppercase text-slate-700">Site Reporting</p>
            <div>
              <label htmlFor="bd_site_reporting_date" className={labelCls}>
                Site Reporting Date
              </label>
              <input
                id="bd_site_reporting_date"
                type="date"
                value={value.timing.siteReportingDate}
                onChange={(e) => updateTiming('siteReportingDate', e.target.value)}
                disabled={disabled}
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor="bd_site_reporting_time" className={labelCls}>
                Site Reporting Time
              </label>
              <input
                id="bd_site_reporting_time"
                type="time"
                value={value.timing.siteReportingTime}
                onChange={(e) => updateTiming('siteReportingTime', e.target.value)}
                disabled={disabled}
                className={inputCls}
              />
            </div>
          </div>

          <div className="rounded-md border border-slate-200 bg-slate-50/70 p-2.5 space-y-2">
            <p className="text-[11px] font-bold uppercase text-slate-700">
              Service Request Recd / Planned
            </p>
            <div>
              <label htmlFor="bd_service_req_date" className={labelCls}>
                Received / Planned Date
              </label>
              <input
                id="bd_service_req_date"
                type="date"
                value={value.timing.serviceRequestDate}
                onChange={(e) => updateTiming('serviceRequestDate', e.target.value)}
                disabled={disabled}
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor="bd_service_req_time" className={labelCls}>
                Received / Planned Time
              </label>
              <input
                id="bd_service_req_time"
                type="time"
                value={value.timing.serviceRequestTime}
                onChange={(e) => updateTiming('serviceRequestTime', e.target.value)}
                disabled={disabled}
                className={inputCls}
              />
            </div>
          </div>

          <div className="rounded-md border border-slate-200 bg-slate-50/70 p-2.5 space-y-2">
            <p className="text-[11px] font-bold uppercase text-slate-700">Job Completed</p>
            <div>
              <label htmlFor="bd_job_completed_date" className={labelCls}>
                Job Completed Date
              </label>
              <input
                id="bd_job_completed_date"
                type="date"
                value={value.timing.jobCompletedDate}
                onChange={(e) => updateTiming('jobCompletedDate', e.target.value)}
                disabled={disabled}
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor="bd_job_completed_time" className={labelCls}>
                Job Completed Time
              </label>
              <input
                id="bd_job_completed_time"
                type="time"
                value={value.timing.jobCompletedTime}
                onChange={(e) => updateTiming('jobCompletedTime', e.target.value)}
                disabled={disabled}
                className={inputCls}
              />
            </div>
          </div>
        </div>
      </section>

      {/* D. Generator & Equipment Details */}
      <section className="rounded-lg border border-slate-200 bg-slate-50/60 p-4 space-y-3">
        <h4 className="text-xs font-bold uppercase tracking-wide text-[#1e3a8a]">
          C. Generator &amp; Equipment Details
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label htmlFor="bd_eng_model" className={labelCls}>
              Eng Model
            </label>
            <input
              id="bd_eng_model"
              type="text"
              value={value.equipment.engineModel}
              onChange={(e) => updateEquipment('engineModel', e.target.value)}
              disabled={disabled}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="bd_engine_sr_no" className={labelCls}>
              Engine Sr. No.
            </label>
            <input
              id="bd_engine_sr_no"
              type="text"
              value={value.equipment.engineSerialNo}
              onChange={(e) => updateEquipment('engineSerialNo', e.target.value)}
              disabled={disabled}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="bd_alt_make" className={labelCls}>
              Alt. / Equip Make
            </label>
            <input
              id="bd_alt_make"
              type="text"
              value={value.equipment.alternatorEquipMake}
              onChange={(e) => updateEquipment('alternatorEquipMake', e.target.value)}
              disabled={disabled}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="bd_alt_sr_no" className={labelCls}>
              Alt. Sr. No.
            </label>
            <input
              id="bd_alt_sr_no"
              type="text"
              value={value.equipment.alternatorSerialNo}
              onChange={(e) => updateEquipment('alternatorSerialNo', e.target.value)}
              disabled={disabled}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="bd_oem" className={labelCls}>
              OEM
            </label>
            <input
              id="bd_oem"
              type="text"
              value={value.equipment.oem}
              onChange={(e) => updateEquipment('oem', e.target.value)}
              disabled={disabled}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="bd_kva_application" className={labelCls}>
              KVA / Application
            </label>
            <input
              id="bd_kva_application"
              type="text"
              value={value.equipment.kvaApplication}
              onChange={(e) => updateEquipment('kvaApplication', e.target.value)}
              disabled={disabled}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="bd_running_hrs" className={labelCls}>
              Running Hours (Hrs.)
            </label>
            <input
              id="bd_running_hrs"
              type="text"
              value={value.equipment.runningHours}
              onChange={(e) => updateEquipment('runningHours', e.target.value)}
              disabled={disabled}
              placeholder="e.g. 1420"
              className={inputCls}
            />
          </div>
        </div>
      </section>

      {/* E, F, G, I, J & H. Service Narrative + Performance Parameters */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 space-y-4">
          <section className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wide text-[#1e3a8a]">
              D. Complaint, Observations &amp; Work Done
            </h4>
            <div>
              <label htmlFor="bd_complaint_reported" className={labelCls}>
                Complaint Reported / Visit Objective
              </label>
              <textarea
                id="bd_complaint_reported"
                rows={3}
                value={value.complaintReported}
                onChange={(e) => updateField('complaintReported', e.target.value)}
                disabled={disabled}
                placeholder="Describe the reported breakdown issue and purpose of the visit..."
                className={inputCls}
              />
            </div>

            <div>
              <label htmlFor="bd_observations" className={labelCls}>
                Observations
              </label>
              <textarea
                id="bd_observations"
                rows={4}
                value={value.observations}
                onChange={(e) => updateField('observations', e.target.value)}
                disabled={disabled}
                placeholder="Record site inspection findings and equipment condition..."
                className={inputCls}
              />
            </div>

            <div>
              <label htmlFor="bd_analysis_work_done" className={labelCls}>
                Analysis &amp; Work Done
              </label>
              <textarea
                id="bd_analysis_work_done"
                rows={5}
                value={value.analysisAndWorkDone}
                onChange={(e) => updateField('analysisAndWorkDone', e.target.value)}
                disabled={disabled}
                placeholder="Detail root-cause diagnosis, fault identification, repair work performed, and corrective actions taken..."
                className={inputCls}
              />
            </div>

            <div>
              <label htmlFor="bd_parts_replaced" className={labelCls}>
                Parts Replaced
              </label>
              <textarea
                id="bd_parts_replaced"
                rows={3}
                value={value.partsReplaced}
                onChange={(e) => updateField('partsReplaced', e.target.value)}
                disabled={disabled}
                placeholder="List spare parts replaced (part name, part number, quantity)..."
                className={inputCls}
              />
            </div>

            <div>
              <label htmlFor="bd_recommendations" className={labelCls}>
                Recommendations
              </label>
              <textarea
                id="bd_recommendations"
                rows={3}
                value={value.recommendations}
                onChange={(e) => updateField('recommendations', e.target.value)}
                disabled={disabled}
                placeholder="Future preventive maintenance recommendations or follow-up actions..."
                className={inputCls}
              />
            </div>
          </section>
        </div>

        <div className="lg:col-span-5">
          <section className="rounded-lg border border-slate-200 bg-white p-4 space-y-3 h-full">
            <h4 className="text-xs font-bold uppercase tracking-wide text-[#1e3a8a]">
              E. Performance Parameters
            </h4>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse border border-slate-300">
                <thead className="bg-slate-100">
                  <tr>
                    <th className="border border-slate-300 px-2.5 py-1.5 text-left font-bold text-slate-800">
                      Parameter
                    </th>
                    <th className="border border-slate-300 px-2.5 py-1.5 text-left font-bold text-slate-800">
                      Reading
                    </th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right font-bold text-slate-700 w-20">
                      Unit
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {AMC_BREAKDOWN_PERFORMANCE_PARAMS.map((param) => (
                    <tr key={param.key}>
                      <td className="border border-slate-300 px-2.5 py-1.5 font-medium text-slate-800">
                        {param.label}
                      </td>
                      <td className="border border-slate-300 px-1.5 py-1">
                        {param.inputType === 'yesno' ? (
                          <select
                            id={`bd_perf_${param.key}`}
                            aria-label={param.label}
                            value={value.performance[param.key]}
                            onChange={(e) => updatePerformance(param.key, e.target.value)}
                            disabled={disabled}
                            className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900 focus:border-[#0c4a6e] focus:outline-none disabled:bg-slate-100"
                          >
                            <option value="">Select</option>
                            <option value="Yes">Yes</option>
                            <option value="No">No</option>
                          </select>
                        ) : (
                          <input
                            id={`bd_perf_${param.key}`}
                            type="text"
                            aria-label={param.label}
                            value={value.performance[param.key]}
                            onChange={(e) => updatePerformance(param.key, e.target.value)}
                            disabled={disabled}
                            placeholder="Reading"
                            className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900 focus:border-[#0c4a6e] focus:outline-none disabled:bg-slate-100"
                          />
                        )}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right text-[11px] font-medium text-slate-600 whitespace-nowrap">
                        {param.unit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>

      {/* K. Customer Remarks */}
      <section className="rounded-lg border border-slate-200 bg-white p-4 space-y-2">
        <h4 className="text-xs font-bold uppercase tracking-wide text-[#1e3a8a]">
          F. Customer Remarks
        </h4>
        <textarea
          id="bd_customer_remarks"
          rows={3}
          value={value.customerRemarks}
          onChange={(e) => updateField('customerRemarks', e.target.value)}
          disabled={disabled}
          placeholder="Customer feedback and site remarks..."
          className={inputCls}
        />
      </section>

      {/* L. Signatures & Customer Acknowledgement */}
      <section className="rounded-lg border border-slate-200 bg-slate-50/60 p-4 space-y-4">
        <h4 className="text-xs font-bold uppercase tracking-wide text-[#1e3a8a]">
          G. Name, Signature &amp; Contact Nos
        </h4>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-3">
            <p className="text-xs font-bold text-slate-800">
              Technician / Service Representative
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="bd_tech_name" className={labelCls}>
                  Technician Name
                </label>
                <input
                  id="bd_tech_name"
                  type="text"
                  value={value.technicianName}
                  onChange={(e) => updateField('technicianName', e.target.value)}
                  disabled={disabled}
                  className={inputCls}
                />
              </div>
              <div>
                <label htmlFor="bd_tech_phone" className={labelCls}>
                  Contact Number
                </label>
                <input
                  id="bd_tech_phone"
                  type="text"
                  value={value.technicianPhone}
                  onChange={(e) => updateField('technicianPhone', e.target.value)}
                  disabled={disabled}
                  className={inputCls}
                />
              </div>
            </div>
            <div data-testid="bd-technician-signature-pad">
              <SignaturePad
                label="Technician Signature"
                value={value.technicianSignatureDataUrl || ''}
                onChange={(dataUrl) => updateField('technicianSignatureDataUrl', dataUrl || null)}
                disabled={disabled}
              />
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-3">
            <p className="text-xs font-bold text-slate-800">
              Customer Representative (With Name, Stamp &amp; Contact No.)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="bd_cust_rep_name" className={labelCls}>
                  Customer Representative Name
                </label>
                <input
                  id="bd_cust_rep_name"
                  type="text"
                  value={value.customerRepName}
                  onChange={(e) => updateField('customerRepName', e.target.value)}
                  disabled={disabled}
                  className={inputCls}
                />
              </div>
              <div>
                <label htmlFor="bd_cust_rep_phone" className={labelCls}>
                  Contact Number
                </label>
                <input
                  id="bd_cust_rep_phone"
                  type="text"
                  value={value.customerRepPhone}
                  onChange={(e) => updateField('customerRepPhone', e.target.value)}
                  disabled={disabled}
                  className={inputCls}
                />
              </div>
            </div>
            <div data-testid="bd-customer-signature-pad">
              <SignaturePad
                label="Customer Representative Signature"
                value={value.customerSignatureDataUrl || ''}
                onChange={(dataUrl) => updateField('customerSignatureDataUrl', dataUrl || null)}
                disabled={disabled}
              />
            </div>
          </div>
        </div>
      </section>

      {draftStatusMessage && (
        <div className="rounded-md border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs text-blue-900">
          {draftStatusMessage}
        </div>
      )}

      {validationError && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-700"
        >
          {validationError}
        </div>
      )}

      {!readOnly && (onSaveDraft || onRequestSubmit) && (
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-3 pt-3 border-t border-slate-200">
          {onSaveDraft && (
            <button
              type="button"
              disabled={savingDraft || submitting}
              onClick={onSaveDraft}
              className="rounded-md border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              {savingDraft ? 'Saving Draft...' : 'Save Draft'}
            </button>
          )}
          {onRequestSubmit && (
            <button
              type="button"
              disabled={submitting || savingDraft}
              onClick={onRequestSubmit}
              className="rounded-md bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Submitting...' : 'Submit Breakdown FSR'}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
