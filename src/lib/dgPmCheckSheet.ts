import type { AmcContractView, Customer, Generator, Profile, VisitView } from '../types/database'
import { YK_LOGO_PATH } from './branding'

export const DG_PM_FORMAT_VERSION = 'yk_dg_pm_v1' as const

export const DG_PM_COMPANY_HEADER = {
  companyName: 'YK INFRA SYSTEMS',
  tagline1: 'Undertakes All Kinds of Repairs for DG Sets',
  tagline2: 'Spares & Service, GENSETS HIRING & AMC',
  addressLine1: '2-18-33/4, MAK Towers, Zahid Nagar, St. No. 2, Opp Survey of India,',
  addressLine2: 'Uppal, Hyderabad - 500 039',
  cell: '9063074434',
  email: 'ykinfrasystems@gmail.com',
  gstin: '36DFKPP7441J1ZW',
  sheetTitle: 'DG PREVENTIVE MAINTENANCE CHECK SHEET',
  formatNo: 'FORMAT NO. F/18CUST CARE/12C',
  revNo: 'REV NO. 02',
  logoPath: YK_LOGO_PATH,
} as const

export interface DgPmItemExtraField {
  key: 'brandGrade' | 'voltageFound' | 'makeNo'
  label: string
  placeholder: string
  inputType?: 'text' | 'number'
}

export interface DgPmChecklistItemDef {
  no: number
  description: string
  options: readonly string[]
  extraFields?: readonly DgPmItemExtraField[]
}

export interface DgPmChecklistSectionDef {
  id: string
  title: string
  items: readonly DgPmChecklistItemDef[]
}

export const DG_PM_SECTIONS: readonly DgPmChecklistSectionDef[] = [
  {
    id: 'air_system',
    title: 'AIR SYSTEM',
    items: [
      { no: 1, description: 'PRE CLEANER CLEANLINESS', options: ['CLEANED', 'REPLACED'] },
      { no: 2, description: 'WIRE MISH/BOWL - OIL BATH TYPE', options: ['CHECKED & CLEANED', 'REPLACED'] },
      {
        no: 3,
        description: 'REPLACE OIL IN AIR CLEANER BOWL FOR OIL BATH TYPE (SAME AS ENG OIL)',
        options: ['NOT DUE', 'REPLACED'],
      },
      { no: 4, description: 'PAPER ELEMENT (PRIMARY)', options: ['CLEANED', 'REPLACED'] },
      { no: 5, description: 'SAFETY PAPER ELEMENT (FOR DRY TYPE)', options: ['NOT DUE', 'REPLACED'] },
      {
        no: 6,
        description: 'VACUUM INDICATOR IF PROVIDED - DRY TYPE',
        options: ['NO LOOSENESS AND CRACKS', 'REPLACED'],
      },
      {
        no: 7,
        description: 'LOOSE / CRACKED HOUSES AND CLAMPS - DRY TYPE',
        options: ['CHECKED OK', 'CORRECTED / TIGHTENED'],
      },
      {
        no: 8,
        description: 'EXHAUST LEAKAGE / BELLOW CRACKS',
        options: ['CHECKED OK', 'CORRECTED / TIGHTENED'],
      },
    ],
  },
  {
    id: 'lub_system',
    title: 'LUB SYSTEM',
    items: [
      { no: 9, description: 'OIL LEVEL', options: ['CHECKED OK', 'CHECK & TOPPED UP'] },
      { no: 10, description: 'OIL LEAKAGE', options: ['CHECK & CORRECTED', 'NO LEAKAGE'] },
      {
        no: 11,
        description: 'FILTER (REPLACEMENT WITH EVERY OIL CHANGE)',
        options: ['REPLACED', 'NOT REQUIRED'],
      },
      {
        no: 12,
        description: 'ENGINE OIL (VALVOLINE POWERGEN EXCEL)',
        options: ['REPLACED', 'NOT DUE'],
        extraFields: [
          { key: 'brandGrade', label: 'BRAND & GRADE', placeholder: 'e.g. 15W40 Valvoline' },
        ],
      },
      {
        no: 13,
        description:
          'OIL LEVEL IN FIP (FOR NON EXTERNAL OIL SUPPLY) - CHECK & TOPUP IF REQ. AT EVERY PM VISIT (SAME AS ENGINE OIL)',
        options: ['CHECK & TOPUP', 'NOT REQUIRED'],
      },
    ],
  },
  {
    id: 'cooling_system',
    title: 'COOLING SYSTEM',
    items: [
      { no: 14, description: 'COOLANT LEVEL', options: ['CHECKED OK', 'CORRECTED'] },
      {
        no: 15,
        description: 'COOLANT HOSES FOR LEAKAGE',
        options: ['CHECKED OK', 'TO BE REPLACED', 'REPLACED'],
      },
      { no: 16, description: 'BELT CONDITION AND TENSION', options: ['CHECKED OK', 'CORRECTED'] },
      {
        no: 17,
        description: 'CHECK PRESSURE CAP FOR PROPER RUBBER GASKETS',
        options: ['CHECKED OK', 'TO BE REPLACED', 'REPLACED'],
      },
      { no: 18, description: 'RADIATOR EXTERNAL CLEANLINESS', options: ['CHECKED OK', 'CLEANED'] },
      { no: 19, description: 'GAP BETWEEN COWL & FAN', options: ['CHECKED OK', 'CORRECTED'] },
      {
        no: 20,
        description: 'REPLACE COOLANT - MAHINDRA POWEROL+ SEMI PRE-MIX',
        options: ['REPLACED', 'NOT DUE'],
      },
    ],
  },
  {
    id: 'fuel_system',
    title: 'FUEL SYSTEM',
    items: [
      {
        no: 21,
        description: 'DRAIN FUEL TANK AND WATER SEPARATOR / DUEL FILTER IF APP',
        options: ['CLEANED'],
      },
      { no: 22, description: 'CLEAN FUEL TANK BREATHER', options: ['CHECKED OK', 'CLEANED'] },
      { no: 23, description: 'PRIMARY ELEMENT', options: ['REPLACED', 'NOT DUE'] },
      { no: 24, description: 'SECONDARY ELEMENT', options: ['REPLACED', 'NOT DUE'] },
      { no: 25, description: 'FUEL LEAKAGE', options: ['CHECKED OK', 'CORRECTED'] },
      { no: 26, description: 'FUEL LEVEL GAUGE', options: ['OK', 'CORRECTED / REPLACED'] },
      { no: 27, description: 'FEED PUMP STRAINER', options: ['CLEANED', 'REPLACED'] },
      {
        no: 28,
        description: 'CHECK & ADJUST VALVE CLEARANCE (IF REQUIRED)',
        options: ['ADJUSTED', 'NOT REQUIRED'],
      },
    ],
  },
  {
    id: 'engine_electrical_system',
    title: 'ENGINE ELECTRICAL SYSTEM',
    items: [
      {
        no: 29,
        description: 'BATTERY TERMINAL CLEANLINESS, ELECTROLYTE LEVEL APPLY PETROLEUM JELLY',
        options: ['OK', 'CORRECTED'],
      },
      {
        no: 30,
        description: 'ALL ELECTRICAL CONNECTIONS - NO LOOSE CONNECTIONS',
        options: ['OK', 'CORRECTED'],
      },
      {
        no: 31,
        description: 'BATTERY HEALTHINESS - VOLTAGE DURING CRANKING (MIN. 8V)',
        options: [],
        extraFields: [
          {
            key: 'voltageFound',
            label: 'VOLTAGE FOUND (VDC)',
            placeholder: 'e.g. 12.4',
            inputType: 'number',
          },
          { key: 'makeNo', label: 'MAKE & NO.', placeholder: 'e.g. Exide / 12V' },
        ],
      },
      {
        no: 32,
        description: 'CHARGING ALTERNATOR WORKING (AS PER CONTROLLER)',
        options: ['OK', 'CORRECTED'],
        extraFields: [{ key: 'makeNo', label: 'MAKE & NO.', placeholder: 'Make & Serial No.' }],
      },
      {
        no: 33,
        description: 'STOP SOLENOID ALIGNMENT FOR FUL OPENING',
        options: ['OK', 'CORRECTED'],
        extraFields: [{ key: 'makeNo', label: 'MAKE & NO.', placeholder: 'Make & Serial No.' }],
      },
      { no: 34, description: 'LLOP OPERATION', options: ['OK', 'CORRECTED'] },
      {
        no: 35,
        description: 'HWT SWITCH OPERATION (CONNECTED & CONFIGURED)',
        options: ['OK', 'CORRECTED'],
      },
      { no: 36, description: 'RADIATOR WATER LEVEL SWITCH', options: ['OK', 'CORRECTED'] },
      {
        no: 37,
        description: 'MAGNETIC SWITCH OPERATION / CONNECTION TIGHTNESS',
        options: ['OK', 'CORRECTED'],
      },
    ],
  },
  {
    id: 'main_alternator_amf_panel',
    title: 'MAIN ALTERNATOR & AMF PANEL',
    items: [
      {
        no: 38,
        description: 'INSPECT ALTERNATOR AND TERMINAL BOX FOR ANY DAMAGE',
        options: ['OK', 'TIGHTENED'],
      },
      {
        no: 39,
        description: 'FUNCTIONING OF ALL METERS, LAMPS ON PANEL / GCU ETC',
        options: ['OK', 'CORRECTED'],
      },
      {
        no: 40,
        description: 'ALL CABLE CONNECTIONS & EARTHING FOR TIGHTNESS',
        options: ['OK', 'TIGHTENED'],
      },
      { no: 41, description: 'OPERATION AMF FOR CHANGE OVER', options: ['OK', 'TIGHTENED'] },
      {
        no: 42,
        description: 'SAFETY DEVICES FUNCTION - GSU / PROCOM / GCS ETC',
        options: ['OK', 'CORRECTED'],
        extraFields: [{ key: 'makeNo', label: 'MAKE & NO.', placeholder: 'Make & Serial No.' }],
      },
    ],
  },
  {
    id: 'general_checks',
    title: 'GENERAL CHECKS',
    items: [
      { no: 43, description: 'COMPLETE GENSET CLEANLINESS', options: ['OK', 'CLEANED'] },
      {
        no: 44,
        description: 'ALL FOUNDATION, CANOPY BOLTS, LOCKS TIGHTNESS',
        options: ['OK', 'TIGHTENED'],
      },
    ],
  },
] as const

export interface DgPmPerformanceItemDef {
  no: number
  label: string
  unitHint: string
  kind: 'dual_reading' | 'solenoid_battery'
}

export const DG_PM_PERFORMANCE_ITEMS: readonly DgPmPerformanceItemDef[] = [
  { no: 45, label: 'FREQUENCY (HZ) / ENGINE RPM', unitHint: 'Hz / RPM', kind: 'dual_reading' },
  { no: 46, label: 'OUTPUT VOLTAGE (AC VOLTS)', unitHint: 'VAC', kind: 'dual_reading' },
  { no: 47, label: 'LOAD CURRENT (AMPS)', unitHint: 'Amps (R/Y/B)', kind: 'dual_reading' },
  { no: 48, label: 'KILOWATT (KW) (if applicable)', unitHint: 'kW', kind: 'dual_reading' },
  { no: 49, label: 'POWER FACTOR (LEAD OR LAG)', unitHint: 'PF', kind: 'dual_reading' },
  { no: 50, label: 'ENGINE OIL PRESSURE (BAR)', unitHint: 'Bar', kind: 'dual_reading' },
  {
    no: 51,
    label: 'SOLENOID HOLD TIME IN PIU (10 TO 15 SEC MAX)',
    unitHint: 'Sec',
    kind: 'solenoid_battery',
  },
  { no: 52, label: 'COOLANT TEMPERATURE (DEG C)', unitHint: '°C', kind: 'dual_reading' },
] as const

export interface DgPmHeaderDetails {
  customerName: string
  siteAddress: string
  siteId: string
  phone: string
  engineSrNo: string
  engineModel: string
  altMakeSerialNo: string
  panelAmfManual: string
  lastPmHoursDate: string
  reportNumber: string
  dateTimeAttended: string
  complaintRequestNo: string
  oemName: string
  alternatorFrameSize: string
  gensetSrNoKvaPh: string
  gensetRunningHours: string
  piuRunningHours: string
  amfPanelPiuMake: string
  checkEarthing: string
}

export interface DgPmChecklistItemValue {
  status: string
  remarks?: string
  brandGrade?: string
  voltageFound?: string
  makeNo?: string
}

export interface DgPmPerformanceValue {
  readings: Record<number, { noLoad: string; onLoad: string }>
  solenoidHoldTime: string
  solenoidStatus: string
  batteryBackupTime: string
}

export interface DgPmRecommendedPart {
  id: string
  partName: string
  partNumber: string
  quantity: string
  remarks: string
}

export interface DgPmCheckSheetData {
  format: typeof DG_PM_FORMAT_VERSION
  sheetStatus: 'draft' | 'submitted'
  visitId: string
  reportDate: string
  header: DgPmHeaderDetails
  items: Record<number, DgPmChecklistItemValue>
  performance: DgPmPerformanceValue
  recommendedParts: DgPmRecommendedPart[]
  recommendationNotes: string
  technicianName: string
  technicianMobile: string
  technicianSignatureDataUrl: string
  customerRemarks: string
  customerRepName: string
  customerRepDesignation: string
  customerRepMobile: string
  customerSignatureDataUrl: string
  updatedAt: string
}

function getNowISTDateTimeLabel(): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(new Date())
  } catch {
    return new Date().toISOString().slice(0, 16).replace('T', ' ')
  }
}

function getTodayISTDisplay(): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(new Date())
  } catch {
    return new Date().toISOString().slice(0, 10)
  }
}

export function buildInitialDgPmCheckSheet(params: {
  visit: VisitView
  contract: AmcContractView | null
  customer: Customer | null
  generator: Generator | null
  workerProfile: Profile | null
  lastCompletedVisitDate?: string | null
}): DgPmCheckSheetData {
  const { visit, contract, customer, generator, workerProfile, lastCompletedVisitDate } = params

  const addressParts = [
    customer?.site_location,
    customer?.address,
    customer?.state,
    customer?.pincode,
  ]
    .map((s) => (s ?? '').trim())
    .filter(Boolean)
  const uniqueAddress = Array.from(new Set(addressParts)).join(', ')

  const reportNo = contract
    ? `${contract.contract_no}/V${String(visit.visit_no).padStart(2, '0')}`
    : `PM-V${visit.visit_no}`

  const kvaLabel =
    generator?.kva !== null && generator?.kva !== undefined ? `${generator.kva} KVA` : ''
  const gensetSrKva = [generator?.serial_number, kvaLabel].filter(Boolean).join(' / ')

  const emptyReadings: Record<number, { noLoad: string; onLoad: string }> = {}
  for (const p of DG_PM_PERFORMANCE_ITEMS) {
    if (p.kind === 'dual_reading') {
      emptyReadings[p.no] = { noLoad: '', onLoad: '' }
    }
  }

  return {
    format: DG_PM_FORMAT_VERSION,
    sheetStatus: 'draft',
    visitId: visit.id,
    reportDate: getTodayISTDisplay(),
    header: {
      customerName: customer?.name ?? '',
      siteAddress: uniqueAddress,
      siteId: customer?.customer_code ?? '',
      phone: customer?.phone ?? '',
      engineSrNo: generator?.serial_number ?? '',
      engineModel: generator?.model ?? '',
      altMakeSerialNo: '',
      panelAmfManual: '',
      lastPmHoursDate: lastCompletedVisitDate ? `Last PM: ${lastCompletedVisitDate}` : '',
      reportNumber: reportNo,
      dateTimeAttended: getNowISTDateTimeLabel(),
      complaintRequestNo: contract ? `${contract.contract_no} (Visit #${visit.visit_no})` : `Visit #${visit.visit_no}`,
      oemName: generator?.manufacturer ?? '',
      alternatorFrameSize: '',
      gensetSrNoKvaPh: gensetSrKva,
      gensetRunningHours: '',
      piuRunningHours: '',
      amfPanelPiuMake: '',
      checkEarthing: '',
    },
    items: {},
    performance: {
      readings: emptyReadings,
      solenoidHoldTime: '',
      solenoidStatus: '',
      batteryBackupTime: '',
    },
    recommendedParts: [],
    recommendationNotes: '',
    technicianName: workerProfile?.full_name ?? '',
    technicianMobile: workerProfile?.phone ?? '',
    technicianSignatureDataUrl: '',
    customerRemarks: '',
    customerRepName: customer?.contact_person ?? '',
    customerRepDesignation: '',
    customerRepMobile: customer?.phone ?? '',
    customerSignatureDataUrl: '',
    updatedAt: new Date().toISOString(),
  }
}

export function parseDgPmCheckSheet(raw: unknown): DgPmCheckSheetData | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const rec = raw as Record<string, unknown>
  if (rec.format !== DG_PM_FORMAT_VERSION) return null
  return rec as unknown as DgPmCheckSheetData
}

function getDraftKey(visitId: string): string {
  return `yk_dg_pm_draft_${visitId}`
}

export function loadLocalDgPmDraft(visitId: string): DgPmCheckSheetData | null {
  try {
    const raw = window.localStorage.getItem(getDraftKey(visitId))
    if (!raw) return null
    const parsed = JSON.parse(raw)
    const sheet = parseDgPmCheckSheet(parsed)
    if (!sheet || sheet.visitId !== visitId) return null
    return sheet
  } catch {
    return null
  }
}

export function saveLocalDgPmDraft(visitId: string, data: DgPmCheckSheetData): void {
  try {
    window.localStorage.setItem(getDraftKey(visitId), JSON.stringify(data))
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function clearLocalDgPmDraft(visitId: string): void {
  try {
    window.localStorage.removeItem(getDraftKey(visitId))
  } catch {
    // Ignore
  }
}

export function countCompletedChecklistItems(data: DgPmCheckSheetData): {
  answered: number
  total: number
} {
  let answered = 0
  let total = 0
  for (const section of DG_PM_SECTIONS) {
    for (const item of section.items) {
      total += 1
      const val = data.items[item.no]
      if (
        val &&
        (Boolean(val.status?.trim()) ||
          Boolean(val.voltageFound?.trim()) ||
          Boolean(val.brandGrade?.trim()) ||
          Boolean(val.makeNo?.trim()))
      ) {
        answered += 1
      }
    }
  }
  return { answered, total }
}
