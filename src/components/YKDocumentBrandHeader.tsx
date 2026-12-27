import { getYkLogoWidthForHeight } from '../lib/branding'
import { formatDcDate } from '../lib/deliveryChallan'
import { YK_COMPANY_DEFAULTS } from '../lib/ykQuotationDefaults'
import type { CompanySettings } from '../types/database'

export interface ResolvedYKCompanyBranding {
  companyName: string
  signatoryCompanyName: string
  phone: string
  address: string
  addressLine1: string
  addressLine2: string
  gstNo: string
  dealerLine: string
  businessDesignation: string
  logoPath: string
}

/**
 * Single source of truth for YK Infra Systems branding across Quotations,
 * Invoices, and Delivery Challans. Always falls back to official defaults
 * when `company_settings` is unpopulated.
 */
export function resolveYKCompanyBranding(
  company: CompanySettings | null | undefined
): ResolvedYKCompanyBranding {
  const companyName = company?.company_name?.trim() || YK_COMPANY_DEFAULTS.companyName
  const signatoryCompanyName =
    company?.company_name?.trim() || YK_COMPANY_DEFAULTS.signatoryCompanyName
  const phone = company?.phone?.trim() || YK_COMPANY_DEFAULTS.phone
  const gstNo = company?.gst_no?.trim() || YK_COMPANY_DEFAULTS.gstNo
  const address =
    company?.address?.trim() ||
    `${YK_COMPANY_DEFAULTS.addressLine1}\n${YK_COMPANY_DEFAULTS.addressLine2}`
  const addressLines = address
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)

  return {
    companyName,
    signatoryCompanyName,
    phone,
    address,
    addressLine1: addressLines[0] || YK_COMPANY_DEFAULTS.addressLine1,
    addressLine2: addressLines.slice(1).join(', ') || YK_COMPANY_DEFAULTS.addressLine2,
    gstNo,
    dealerLine: company?.dealer_line?.trim() || YK_COMPANY_DEFAULTS.dealerLine,
    businessDesignation: YK_COMPANY_DEFAULTS.businessDesignation,
    logoPath: YK_COMPANY_DEFAULTS.logoPath,
  }
}

interface YKDocumentLogoProps {
  heightPx: number
  className?: string
  alt?: string
}

/**
 * Shared YK Infra Systems logo renderer preserving exact natural aspect ratio
 * (`width = height * (naturalWidth / naturalHeight)`). Never stretched.
 */
export function YKDocumentLogo({
  heightPx,
  className = '',
  alt = 'YK Infra Systems Logo',
}: YKDocumentLogoProps) {
  const widthPx = getYkLogoWidthForHeight(heightPx)
  return (
    <img
      src={YK_COMPANY_DEFAULTS.logoPath}
      alt={alt}
      width={widthPx}
      height={heightPx}
      style={{ height: `${heightPx}px`, width: `${widthPx}px` }}
      className={`object-contain block ${className}`.trim()}
    />
  )
}

export type YKDocumentBrandHeaderProps =
  | {
      variant: 'quotation'
      company: CompanySettings | null | undefined
    }
  | {
      variant: 'itemized-center'
      company: CompanySettings | null | undefined
    }
  | {
      variant: 'delivery-challan'
      company: CompanySettings | null | undefined
      challanNo: string
      challanDate: string
      documentTitle?: string
    }

/**
 * Shared company letterhead header used by AMC Quotations, Normal Quotations,
 * Repair Invoices, and Delivery Challans. Each variant keeps its exact document
 * layout proportions while sharing one branding source and logo component.
 */
export function YKDocumentBrandHeader(props: YKDocumentBrandHeaderProps) {
  const branding = resolveYKCompanyBranding(props.company)

  if (props.variant === 'quotation') {
    return (
      <>
        {/* Top Company Header Band */}
        <div className="px-3 pt-2.5 pb-2 flex items-start justify-between gap-3">
          {/* Upper-left Official Local Logo */}
          <div className="shrink-0 pt-0.5">
            <YKDocumentLogo heightPx={58} />
          </div>

          {/* Center Company Name & Address Strip */}
          <div className="flex-1 min-w-0 text-center">
            <div className="flex items-start justify-between gap-2">
              <div className="flex-1 text-center">
                <h1
                  className="text-[24px] sm:text-[26px] font-black italic tracking-wide text-black uppercase leading-none"
                  style={{ textShadow: '1px 1px 0px rgba(0,0,0,0.18)' }}
                >
                  {branding.companyName}
                </h1>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-[17px] sm:text-[18px] font-extrabold tracking-tight text-[#2f6f5e] leading-none whitespace-nowrap">
                  M: {branding.phone}
                </p>
              </div>
            </div>

            <div className="mt-1.5 flex flex-wrap sm:flex-nowrap items-end justify-between gap-2">
              <div className="flex-1 bg-[#e9f5d8] px-2.5 py-1 text-[10.5px] font-semibold text-black leading-[1.3] text-center whitespace-pre-line">
                {branding.address}
              </div>
              <div className="shrink-0 text-right pb-0.5">
                <p className="text-[11.5px] font-semibold text-black whitespace-nowrap">
                  GST NO : {branding.gstNo}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Dealer & Business Designation Band */}
        <div className="border-t border-black px-3 py-1.5 text-[11.5px] leading-[1.35] text-black">
          <p className="font-normal">{branding.dealerLine}</p>
          <div className="flex justify-end pr-10 sm:pr-24">
            <span className="font-semibold text-black">{branding.businessDesignation}</span>
          </div>
        </div>
      </>
    )
  }

  if (props.variant === 'itemized-center') {
    const itemizedCompanyName =
      props.company?.company_name?.trim() || YK_COMPANY_DEFAULTS.signatoryCompanyName
    const itemizedAddress =
      props.company?.address?.trim() ||
      '8-3-5/4/40, FlatNo. 204, Dhanalaxmi Appartments, Street No: 4, Edaiah Nagar Colony, Hema Nagar, Boduppal, Hyderabad Pin-500 039'

    return (
      <>
        <h1 className="text-[15px] font-bold tracking-wide text-black uppercase leading-snug">
          {itemizedCompanyName}
        </h1>
        <p className="mt-1 text-[11px] font-bold text-black leading-[1.35] whitespace-pre-line">
          {itemizedAddress}
        </p>
        <p className="mt-1.5 text-[11.5px] font-bold text-black">GSTIN: {branding.gstNo}</p>
      </>
    )
  }

  // Delivery Challan bold letterhead variant — matches reference photo proportions
  // while reusing the shared YK branding, logo, fonts, and square black border style.
  const hasMultipleAddressLines = Boolean(props.company?.address?.trim())
  return (
    <div className="bg-white text-black">
      {/* Top center solid dark square label */}
      <div className="flex justify-center">
        <div className="inline-block bg-black text-white text-[12px] font-extrabold tracking-[0.1em] px-6 py-0.5 uppercase rounded-none">
          {props.documentTitle || 'DELIVERY CHALLAN'}
        </div>
      </div>

      {/* Main Header Row: Large Logo + Bold Italic Company Name & Service Lines */}
      <div className="px-3 pt-1.5 pb-1.5 flex items-start gap-3">
        <div className="shrink-0 flex items-start justify-center -mt-2.5">
          <YKDocumentLogo heightPx={74} />
        </div>

        <div className="flex-1 min-w-0 text-center">
          <h1
            className="text-[32px] sm:text-[34px] font-black italic tracking-[0.03em] text-black uppercase leading-[0.95] whitespace-nowrap"
            style={{ textShadow: '1px 1px 0px rgba(0,0,0,0.16)' }}
          >
            {branding.companyName}
          </h1>
          <p className="text-[12.5px] font-extrabold text-black leading-tight mt-1">
            Undertakes All Kinds of Repairs for DG Sets
          </p>
          <p className="text-[12px] font-extrabold text-black leading-tight">
            Spares &amp; Service, GENSETS HIRING &amp; AMC
          </p>
          {hasMultipleAddressLines ? (
            <p className="text-[10.5px] font-bold text-black leading-[1.28] mt-1 whitespace-pre-line">
              {branding.address}
              {branding.phone ? ` · Cell : ${branding.phone}` : ''}
            </p>
          ) : (
            <div className="text-[10.5px] font-bold text-black leading-[1.28] mt-1">
              <p>{YK_COMPANY_DEFAULTS.addressLine1}</p>
              <p>
                {YK_COMPANY_DEFAULTS.addressLine2} Cell : {branding.phone}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Header Strip: No. (Red) | GSTIN (Bold) | Date. */}
      <div className="px-3 pt-0.5 pb-1.5 flex items-baseline justify-between gap-2 text-[13px]">
        <div className="whitespace-nowrap">
          <span className="font-bold text-black">No. :</span>
          <span
            data-testid="dc-print-number"
            className="ml-1.5 text-[18px] font-extrabold text-[#c11d1d] tracking-wide tabular-nums"
          >
            {props.challanNo}
          </span>
        </div>

        <div className="text-center text-[13.5px] font-extrabold text-black tracking-tight whitespace-nowrap">
          GSTIN : {branding.gstNo}
        </div>

        <div className="text-right whitespace-nowrap">
          <span className="font-bold text-black">Date. :</span>
          <span className="ml-1.5 text-[13px] font-bold text-black tabular-nums">
            {formatDcDate(props.challanDate)}
          </span>
        </div>
      </div>
    </div>
  )
}
