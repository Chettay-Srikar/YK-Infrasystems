import type { AmcContractView, Customer, Generator, NonAmcVisit, Profile } from '../types/database'

export const AMC_BREAKDOWN_FSR_FORMAT = 'yk-amc-breakdown-fsjc-v1' as const

export interface BreakdownPerformanceParamDef {
  key: keyof AmcBreakdownPerformanceParams
  label: string
  unit: string
  inputType?: 'text' | 'yesno'
}

/**
 * Exact 11 Performance Parameters from the authoritative Field Service Job Card reference.
 */
export const AMC_BREAKDOWN_PERFORMANCE_PARAMS: readonly BreakdownPerformanceParamDef[] = [
  { key: 'waterTemp', label: 'Water Temp', unit: '°C' },
  { key: 'lubeOilPressure', label: 'Lube Oil Pre.', unit: 'Kg / Cm²' },
  { key: 'noLoadRpm', label: 'No Load RPM', unit: 'RPM' },
  { key: 'onLoadRpm', label: 'On Load RPM', unit: 'RPM' },
  { key: 'kw', label: 'KW', unit: 'KW' },
  { key: 'loadCurrentR', label: 'Load Current R', unit: 'Amps' },
  { key: 'loadCurrentY', label: 'Load Current Y', unit: 'Amps' },
  { key: 'loadCurrentB', label: 'Load Current B', unit: 'Amps' },
  { key: 'volts', label: 'Volts', unit: 'V' },
  { key: 'frequency', label: 'Frequency', unit: 'Hz' },
  { key: 'batteryCharging', label: 'Batt. Charging', unit: 'Yes / No', inputType: 'yesno' },
]

export interface AmcBreakdownPerformanceParams {
  waterTemp: string
  lubeOilPressure: string
  noLoadRpm: string
  onLoadRpm: string
  kw: string
  loadCurrentR: string
  loadCurrentY: string
  loadCurrentB: string
  volts: string
  frequency: string
  batteryCharging: string
}

export interface AmcBreakdownTimingDetails {
  failureDate: string
  failureTime: string
  siteReportingDate: string
  siteReportingTime: string
  serviceRequestDate: string
  serviceRequestTime: string
  jobCompletedDate: string
  jobCompletedTime: string
}

export interface AmcBreakdownEquipmentDetails {
  equipSerialNo: string
  engineModel: string
  engineSerialNo: string
  alternatorEquipMake: string
  alternatorSerialNo: string
  oem: string
  kvaApplication: string
  runningHours: string
}

export interface AmcBreakdownFsrData {
  format: typeof AMC_BREAKDOWN_FSR_FORMAT
  sheetStatus: 'draft' | 'submitted'
  visitId: string
  visitCode: string
  contractNo: string
  reportNumber: string
  complaintNumber: string
  customerName: string
  siteAddress: string
  timing: AmcBreakdownTimingDetails
  equipment: AmcBreakdownEquipmentDetails
  complaintReported: string
  observations: string
  analysisAndWorkDone: string
  performance: AmcBreakdownPerformanceParams
  partsReplaced: string
  recommendations: string
  customerRemarks: string
  technicianName: string
  technicianPhone: string
  technicianSignatureDataUrl: string | null
  customerRepName: string
  customerRepPhone: string
  customerSignatureDataUrl: string | null
  updatedAt: string
}

function emptyPerformanceParams(): AmcBreakdownPerformanceParams {
  return {
    waterTemp: '',
    lubeOilPressure: '',
    noLoadRpm: '',
    onLoadRpm: '',
    kw: '',
    loadCurrentR: '',
    loadCurrentY: '',
    loadCurrentB: '',
    volts: '',
    frequency: '',
    batteryCharging: '',
  }
}

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10)
}

function currentTimeHm(): string {
  const now = new Date()
  const hh = String(now.getHours()).padStart(2, '0')
  const mm = String(now.getMinutes()).padStart(2, '0')
  return `${hh}:${mm}`
}

function buildPostalAddress(customer: Customer | null): string {
  if (!customer) return ''
  return [
    customer.address,
    customer.site_location && customer.site_location !== customer.address
      ? customer.site_location
      : null,
    customer.state,
    customer.pincode,
  ]
    .filter((part): part is string => Boolean(part && part.trim()))
    .join(', ')
}

export function buildInitialAmcBreakdownFsr(params: {
  visit: NonAmcVisit
  customer: Customer | null
  generator: Generator | null
  contract?: Pick<AmcContractView, 'contract_no'> | null
  workerProfile?: Profile | null
  fsrNo?: string | null
}): AmcBreakdownFsrData {
  const { visit, customer, generator, contract, workerProfile, fsrNo } = params

  return {
    format: AMC_BREAKDOWN_FSR_FORMAT,
    sheetStatus: 'draft',
    visitId: visit.id,
    visitCode: visit.visit_code,
    contractNo: contract?.contract_no || '',
    reportNumber: fsrNo || '',
    complaintNumber: visit.visit_code || '',
    customerName: customer?.name || '',
    siteAddress: buildPostalAddress(customer),
    timing: {
      failureDate: visit.scheduled_date || todayIsoDate(),
      failureTime: '',
      siteReportingDate: todayIsoDate(),
      siteReportingTime: currentTimeHm(),
      serviceRequestDate: visit.scheduled_date || todayIsoDate(),
      serviceRequestTime: visit.scheduled_time ? visit.scheduled_time.slice(0, 5) : '',
      jobCompletedDate: '',
      jobCompletedTime: '',
    },
    equipment: {
      equipSerialNo: generator?.serial_number || '',
      engineModel: generator?.model || '',
      engineSerialNo: generator?.serial_number || '',
      alternatorEquipMake: generator?.manufacturer || '',
      alternatorSerialNo: '',
      oem: generator?.manufacturer || '',
      kvaApplication: generator?.kva !== null && generator?.kva !== undefined ? `${generator.kva} KVA` : '',
      runningHours: '',
    },
    complaintReported: visit.complaint_description || '',
    observations: '',
    analysisAndWorkDone: '',
    performance: emptyPerformanceParams(),
    partsReplaced: '',
    recommendations: '',
    customerRemarks: '',
    technicianName: workerProfile?.full_name || '',
    technicianPhone: workerProfile?.phone || '',
    technicianSignatureDataUrl: null,
    customerRepName: customer?.contact_person || '',
    customerRepPhone: customer?.phone || '',
    customerSignatureDataUrl: null,
    updatedAt: new Date().toISOString(),
  }
}

export function parseAmcBreakdownFsr(raw: unknown): AmcBreakdownFsrData | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>
  if (obj.format !== AMC_BREAKDOWN_FSR_FORMAT) return null

  const timingRaw = (obj.timing && typeof obj.timing === 'object' ? obj.timing : {}) as Record<
    string,
    unknown
  >
  const equipRaw = (
    obj.equipment && typeof obj.equipment === 'object' ? obj.equipment : {}
  ) as Record<string, unknown>
  const perfRaw = (
    obj.performance && typeof obj.performance === 'object' ? obj.performance : {}
  ) as Record<string, unknown>

  const perfDefaults = emptyPerformanceParams()
  const performance: AmcBreakdownPerformanceParams = {
    waterTemp: typeof perfRaw.waterTemp === 'string' ? perfRaw.waterTemp : perfDefaults.waterTemp,
    lubeOilPressure:
      typeof perfRaw.lubeOilPressure === 'string'
        ? perfRaw.lubeOilPressure
        : perfDefaults.lubeOilPressure,
    noLoadRpm: typeof perfRaw.noLoadRpm === 'string' ? perfRaw.noLoadRpm : perfDefaults.noLoadRpm,
    onLoadRpm: typeof perfRaw.onLoadRpm === 'string' ? perfRaw.onLoadRpm : perfDefaults.onLoadRpm,
    kw: typeof perfRaw.kw === 'string' ? perfRaw.kw : perfDefaults.kw,
    loadCurrentR:
      typeof perfRaw.loadCurrentR === 'string' ? perfRaw.loadCurrentR : perfDefaults.loadCurrentR,
    loadCurrentY:
      typeof perfRaw.loadCurrentY === 'string' ? perfRaw.loadCurrentY : perfDefaults.loadCurrentY,
    loadCurrentB:
      typeof perfRaw.loadCurrentB === 'string' ? perfRaw.loadCurrentB : perfDefaults.loadCurrentB,
    volts: typeof perfRaw.volts === 'string' ? perfRaw.volts : perfDefaults.volts,
    frequency: typeof perfRaw.frequency === 'string' ? perfRaw.frequency : perfDefaults.frequency,
    batteryCharging:
      typeof perfRaw.batteryCharging === 'string'
        ? perfRaw.batteryCharging
        : perfDefaults.batteryCharging,
  }

  return {
    format: AMC_BREAKDOWN_FSR_FORMAT,
    sheetStatus: obj.sheetStatus === 'submitted' ? 'submitted' : 'draft',
    visitId: typeof obj.visitId === 'string' ? obj.visitId : '',
    visitCode: typeof obj.visitCode === 'string' ? obj.visitCode : '',
    contractNo: typeof obj.contractNo === 'string' ? obj.contractNo : '',
    reportNumber: typeof obj.reportNumber === 'string' ? obj.reportNumber : '',
    complaintNumber: typeof obj.complaintNumber === 'string' ? obj.complaintNumber : '',
    customerName: typeof obj.customerName === 'string' ? obj.customerName : '',
    siteAddress: typeof obj.siteAddress === 'string' ? obj.siteAddress : '',
    timing: {
      failureDate: typeof timingRaw.failureDate === 'string' ? timingRaw.failureDate : '',
      failureTime: typeof timingRaw.failureTime === 'string' ? timingRaw.failureTime : '',
      siteReportingDate:
        typeof timingRaw.siteReportingDate === 'string' ? timingRaw.siteReportingDate : '',
      siteReportingTime:
        typeof timingRaw.siteReportingTime === 'string' ? timingRaw.siteReportingTime : '',
      serviceRequestDate:
        typeof timingRaw.serviceRequestDate === 'string' ? timingRaw.serviceRequestDate : '',
      serviceRequestTime:
        typeof timingRaw.serviceRequestTime === 'string' ? timingRaw.serviceRequestTime : '',
      jobCompletedDate:
        typeof timingRaw.jobCompletedDate === 'string' ? timingRaw.jobCompletedDate : '',
      jobCompletedTime:
        typeof timingRaw.jobCompletedTime === 'string' ? timingRaw.jobCompletedTime : '',
    },
    equipment: {
      equipSerialNo: typeof equipRaw.equipSerialNo === 'string' ? equipRaw.equipSerialNo : '',
      engineModel: typeof equipRaw.engineModel === 'string' ? equipRaw.engineModel : '',
      engineSerialNo: typeof equipRaw.engineSerialNo === 'string' ? equipRaw.engineSerialNo : '',
      alternatorEquipMake:
        typeof equipRaw.alternatorEquipMake === 'string' ? equipRaw.alternatorEquipMake : '',
      alternatorSerialNo:
        typeof equipRaw.alternatorSerialNo === 'string' ? equipRaw.alternatorSerialNo : '',
      oem: typeof equipRaw.oem === 'string' ? equipRaw.oem : '',
      kvaApplication: typeof equipRaw.kvaApplication === 'string' ? equipRaw.kvaApplication : '',
      runningHours: typeof equipRaw.runningHours === 'string' ? equipRaw.runningHours : '',
    },
    complaintReported: typeof obj.complaintReported === 'string' ? obj.complaintReported : '',
    observations: typeof obj.observations === 'string' ? obj.observations : '',
    analysisAndWorkDone: typeof obj.analysisAndWorkDone === 'string' ? obj.analysisAndWorkDone : '',
    performance,
    partsReplaced: typeof obj.partsReplaced === 'string' ? obj.partsReplaced : '',
    recommendations: typeof obj.recommendations === 'string' ? obj.recommendations : '',
    customerRemarks: typeof obj.customerRemarks === 'string' ? obj.customerRemarks : '',
    technicianName: typeof obj.technicianName === 'string' ? obj.technicianName : '',
    technicianPhone: typeof obj.technicianPhone === 'string' ? obj.technicianPhone : '',
    technicianSignatureDataUrl:
      typeof obj.technicianSignatureDataUrl === 'string' ? obj.technicianSignatureDataUrl : null,
    customerRepName: typeof obj.customerRepName === 'string' ? obj.customerRepName : '',
    customerRepPhone: typeof obj.customerRepPhone === 'string' ? obj.customerRepPhone : '',
    customerSignatureDataUrl:
      typeof obj.customerSignatureDataUrl === 'string' ? obj.customerSignatureDataUrl : null,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : new Date().toISOString(),
  }
}

export function hasBreakdownFsrContent(data: AmcBreakdownFsrData): boolean {
  if (
    data.complaintReported.trim() ||
    data.observations.trim() ||
    data.analysisAndWorkDone.trim() ||
    data.partsReplaced.trim() ||
    data.recommendations.trim() ||
    data.customerRemarks.trim()
  ) {
    return true
  }
  return Object.values(data.performance).some((v) => v.trim().length > 0)
}

export function buildBreakdownFsrSummaryRemarks(data: AmcBreakdownFsrData): string {
  const parts = [
    data.analysisAndWorkDone.trim(),
    data.observations.trim(),
    data.partsReplaced.trim() ? `Parts Replaced: ${data.partsReplaced.trim()}` : '',
    data.customerRemarks.trim(),
  ].filter(Boolean)
  return parts.join(' | ') || 'Field Service Job Card submitted.'
}

function draftKey(visitId: string): string {
  return `yk_amc_breakdown_fsjc_draft_${visitId}`
}

export function saveLocalBreakdownFsrDraft(visitId: string, data: AmcBreakdownFsrData): void {
  try {
    localStorage.setItem(draftKey(visitId), JSON.stringify(data))
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLocalBreakdownFsrDraft(visitId: string): AmcBreakdownFsrData | null {
  try {
    const raw = localStorage.getItem(draftKey(visitId))
    if (!raw) return null
    return parseAmcBreakdownFsr(JSON.parse(raw))
  } catch {
    return null
  }
}

export function clearLocalBreakdownFsrDraft(visitId: string): void {
  try {
    localStorage.removeItem(draftKey(visitId))
  } catch {
    // Ignore storage errors
  }
}
