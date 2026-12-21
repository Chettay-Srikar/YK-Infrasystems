import { YK_LOGO_PATH } from './branding'

export const YK_COMPANY_DEFAULTS = {
  companyName: 'YK INFRA SYSTEMS',
  signatoryCompanyName: 'Y K INFRA SYSTEMS',
  phone: '+91 9063074434',
  addressLine1: '#8-30/5/4/40, Flat No. 204, Dhanalaxmi Apartments, St No. 4,',
  addressLine2: 'Edaiah Nagar Colony, Hemannagar, Boduppal, Hyderabad - 500039.',
  gstNo: '36DFKPP7441J2ZW',
  dealerLine:
    'Dealer for : M/s Mahindra Powerol, M/s Eicher (TMTL), M/s KOEL, M/s Kirloskar, M/s Cummins, M/s Greaves Cotton, M/s Ashok Leyland etc.',
  businessDesignation: 'Sales & Service',
  logoPath: YK_LOGO_PATH,
  bank: {
    accountNo: '50200069821612',
    accountName: 'YK Infrasystems',
    bankName: 'HDFC BANK',
    branch: 'Nacharam',
    ifsc: 'HDFC0007513',
  },
} as const

/**
 * Generates default AMC quotation terms matching the official YK Infra Systems template.
 * Keeps the visit count and day interval consistent with the quotation's configured schedule.
 */
export function buildDefaultQuotationTerms(
  visitsCount?: number | null,
  durationMonths?: number | null
): string[] {
  const visits = visitsCount && visitsCount > 0 ? Math.round(visitsCount) : 12
  const months = durationMonths && durationMonths > 0 ? Math.round(durationMonths) : 12
  const intervalDays = Math.max(1, Math.round((months * 30) / visits))

  return [
    `Under AMC we are agreed for ${visits} visits/ ${intervalDays} days intervals/unlimited Breakdown.`,
    'Customer should maintain sufficient diesel in fuel tank.',
    'We will provide strictly for labour only. If any material required, customer scope.',
    'Any major breakdown due to the natural calamity and other reasons will cost extra.',
    'During visit any one of your person should present.',
    'Payment: 100% in advance.',
  ]
}
