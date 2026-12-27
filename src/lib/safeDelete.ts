import { supabase } from './supabase'
import type {
  AmcContractView,
  InvoiceStatus,
  Quotation,
  QuotationStatus,
  RepairInvoice,
  VisitStatus,
  VisitView,
} from '../types/database'

export interface SafeDeleteResult {
  ok: boolean
  restricted?: boolean
  message: string
}

function formatPlural(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`
}

export function formatDeleteDbError(
  error: { code?: string; message?: string; details?: string } | null | undefined,
  entityLabel: string
): string {
  if (!error) return `Failed to delete ${entityLabel}.`
  const msg = `${error.message ?? ''} ${error.details ?? ''}`.toLowerCase()

  if (error.code === '42501') {
    return `You do not have permission to delete this ${entityLabel}.`
  }
  if (error.code === '23503') {
    return `Cannot delete this ${entityLabel} because other historical or financial records depend on it.`
  }
  if (msg.includes('approved quotations are frozen')) {
    return 'Approved quotations are frozen by the database and cannot be deleted.'
  }
  if (msg.includes('approved invoices are immutable')) {
    return 'Approved repair invoices are immutable financial records and cannot be deleted.'
  }
  return error.message || `Failed to delete ${entityLabel}.`
}

export async function deleteCustomerSafely(
  customerId: string,
  customerName: string
): Promise<SafeDeleteResult> {
  const [genRes, contractRes, quoteRes, dcRes, invRes, payRes] = await Promise.all([
    supabase.from('generators').select('id').eq('customer_id', customerId),
    supabase.from('amc_contracts').select('id').eq('customer_id', customerId),
    supabase.from('quotations').select('id').eq('customer_id', customerId),
    supabase.from('delivery_challans').select('id').eq('customer_id', customerId),
    supabase.from('repair_invoices').select('id').eq('customer_id', customerId),
    supabase.from('payments').select('id').eq('customer_id', customerId),
  ])

  const queryErr =
    genRes.error ||
    contractRes.error ||
    quoteRes.error ||
    dcRes.error ||
    invRes.error ||
    payRes.error
  if (queryErr) {
    return {
      ok: false,
      message: `Unable to verify customer dependencies: ${queryErr.message}`,
    }
  }

  const depParts: string[] = []
  if ((genRes.data?.length ?? 0) > 0) {
    depParts.push(formatPlural(genRes.data!.length, 'generator'))
  }
  if ((contractRes.data?.length ?? 0) > 0) {
    depParts.push(formatPlural(contractRes.data!.length, 'AMC contract'))
  }
  if ((quoteRes.data?.length ?? 0) > 0) {
    depParts.push(formatPlural(quoteRes.data!.length, 'quotation'))
  }
  if ((dcRes.data?.length ?? 0) > 0) {
    depParts.push(formatPlural(dcRes.data!.length, 'delivery challan'))
  }
  if ((invRes.data?.length ?? 0) > 0) {
    depParts.push(formatPlural(invRes.data!.length, 'repair invoice'))
  }
  if ((payRes.data?.length ?? 0) > 0) {
    depParts.push(formatPlural(payRes.data!.length, 'payment'))
  }

  if (depParts.length > 0) {
    return {
      ok: false,
      restricted: true,
      message: `Cannot delete customer "${customerName}" because dependent records exist (${depParts.join(', ')}). Remove dependent records first to protect historical and financial data.`,
    }
  }

  const { error } = await supabase.from('customers').delete().eq('id', customerId)
  if (error) {
    return { ok: false, message: formatDeleteDbError(error, 'customer') }
  }

  return { ok: true, message: `Customer "${customerName}" deleted successfully.` }
}

export async function deleteGeneratorSafely(
  generatorId: string,
  generatorLabel: string
): Promise<SafeDeleteResult> {
  const [contractRes, quoteRes, invRes] = await Promise.all([
    supabase.from('amc_contracts').select('id').eq('generator_id', generatorId),
    supabase.from('quotations').select('id').eq('generator_id', generatorId),
    supabase.from('repair_invoices').select('id').eq('generator_id', generatorId),
  ])

  const queryErr = contractRes.error || quoteRes.error || invRes.error
  if (queryErr) {
    return {
      ok: false,
      message: `Unable to verify generator dependencies: ${queryErr.message}`,
    }
  }

  const depParts: string[] = []
  if ((contractRes.data?.length ?? 0) > 0) {
    depParts.push(formatPlural(contractRes.data!.length, 'AMC contract'))
  }
  if ((quoteRes.data?.length ?? 0) > 0) {
    depParts.push(formatPlural(quoteRes.data!.length, 'quotation'))
  }
  if ((invRes.data?.length ?? 0) > 0) {
    depParts.push(formatPlural(invRes.data!.length, 'repair invoice'))
  }

  if (depParts.length > 0) {
    return {
      ok: false,
      restricted: true,
      message: `Cannot delete generator "${generatorLabel}" because it is linked to ${depParts.join(', ')}.`,
    }
  }

  const { error } = await supabase.from('generators').delete().eq('id', generatorId)
  if (error) {
    return { ok: false, message: formatDeleteDbError(error, 'generator') }
  }

  return { ok: true, message: `Generator "${generatorLabel}" deleted successfully.` }
}

export function getQuotationDeleteRestriction(
  quotation: Pick<Quotation, 'status' | 'converted_contract_id'>
): string | null {
  if (quotation.status === 'approved') {
    return 'Approved quotations are frozen commercial records and cannot be deleted. Create a new version instead.'
  }
  if (quotation.converted_contract_id) {
    return 'This quotation is linked to a converted AMC contract and cannot be deleted.'
  }
  return null
}

export async function deleteQuotationSafely(
  quotation: Pick<Quotation, 'id' | 'quotation_no' | 'version' | 'status' | 'converted_contract_id'>
): Promise<SafeDeleteResult> {
  const label = `${quotation.quotation_no} (v${quotation.version})`
  const immediateRestriction = getQuotationDeleteRestriction(quotation)
  if (immediateRestriction) {
    return { ok: false, restricted: true, message: immediateRestriction }
  }

  const [contractRes, childVersionsRes] = await Promise.all([
    supabase.from('amc_contracts').select('id, contract_no').eq('quotation_id', quotation.id),
    supabase.from('quotations').select('id, version').eq('parent_quotation_id', quotation.id),
  ])

  const queryErr = contractRes.error || childVersionsRes.error
  if (queryErr) {
    return {
      ok: false,
      message: `Unable to verify quotation dependencies: ${queryErr.message}`,
    }
  }

  if ((contractRes.data?.length ?? 0) > 0) {
    return {
      ok: false,
      restricted: true,
      message: `Cannot delete quotation ${label} because it is referenced by an AMC contract.`,
    }
  }

  if ((childVersionsRes.data?.length ?? 0) > 0) {
    return {
      ok: false,
      restricted: true,
      message: `Cannot delete quotation ${label} because newer quotation versions depend on it.`,
    }
  }

  const { error } = await supabase.from('quotations').delete().eq('id', quotation.id)
  if (error) {
    return { ok: false, message: formatDeleteDbError(error, 'quotation') }
  }

  return { ok: true, message: `Quotation ${label} deleted successfully.` }
}

export async function deleteQuotationItemSafely(
  itemId: string,
  itemLabel: string,
  quotationStatus: QuotationStatus,
  totalItemsCount: number
): Promise<SafeDeleteResult> {
  if (quotationStatus === 'approved') {
    return {
      ok: false,
      restricted: true,
      message: 'Approved quotations are frozen and their line items cannot be deleted.',
    }
  }
  if (totalItemsCount <= 1) {
    return {
      ok: false,
      restricted: true,
      message:
        'A quotation must keep at least one line item. Edit the line item or delete the quotation instead.',
    }
  }

  const { error } = await supabase.from('quotation_items').delete().eq('id', itemId)
  if (error) {
    return { ok: false, message: formatDeleteDbError(error, 'quotation line item') }
  }

  return { ok: true, message: `Quotation item "${itemLabel}" deleted.` }
}

export function getContractDeleteRestriction(
  contract: Pick<AmcContractView, 'status'>,
  opts?: {
    visitCount?: number
    hasChildRenewal?: boolean
  }
): string | null {
  if (contract.status === 'renewed' || opts?.hasChildRenewal) {
    return 'Renewed AMC contracts are part of the historical renewal chain and cannot be deleted.'
  }
  if ((opts?.visitCount ?? 0) > 0) {
    return 'Cannot delete an AMC contract that already has generated maintenance visits. Edit the contract and set its status to Cancelled instead.'
  }
  return null
}

export async function deleteContractSafely(
  contract: Pick<AmcContractView, 'id' | 'contract_no' | 'status'>
): Promise<SafeDeleteResult> {
  const immediateRestriction = getContractDeleteRestriction(contract)
  if (immediateRestriction) {
    return { ok: false, restricted: true, message: immediateRestriction }
  }

  const [visitsRes, invRes, payRes, childRes, quoteRes] = await Promise.all([
    supabase.from('visits').select('id').eq('contract_id', contract.id),
    supabase.from('repair_invoices').select('id').eq('contract_id', contract.id),
    supabase.from('payments').select('id').eq('contract_id', contract.id),
    supabase.from('amc_contracts').select('id').eq('renewed_from', contract.id),
    supabase.from('quotations').select('id').eq('converted_contract_id', contract.id),
  ])

  const queryErr =
    visitsRes.error || invRes.error || payRes.error || childRes.error || quoteRes.error
  if (queryErr) {
    return {
      ok: false,
      message: `Unable to verify contract dependencies: ${queryErr.message}`,
    }
  }

  const depParts: string[] = []
  if ((visitsRes.data?.length ?? 0) > 0) {
    depParts.push(formatPlural(visitsRes.data!.length, 'scheduled/completed visit'))
  }
  if ((invRes.data?.length ?? 0) > 0) {
    depParts.push(formatPlural(invRes.data!.length, 'repair invoice'))
  }
  if ((payRes.data?.length ?? 0) > 0) {
    depParts.push(formatPlural(payRes.data!.length, 'payment'))
  }
  if ((childRes.data?.length ?? 0) > 0) {
    depParts.push('a child renewal contract')
  }
  if ((quoteRes.data?.length ?? 0) > 0) {
    depParts.push('a converted quotation')
  }

  if (depParts.length > 0) {
    return {
      ok: false,
      restricted: true,
      message: `Cannot delete contract ${contract.contract_no} because it has linked records (${depParts.join(', ')}). Edit the contract and set its status to Cancelled instead.`,
    }
  }

  const { error } = await supabase.from('amc_contracts').delete().eq('id', contract.id)
  if (error) {
    return { ok: false, message: formatDeleteDbError(error, 'AMC contract') }
  }

  return { ok: true, message: `AMC contract ${contract.contract_no} deleted successfully.` }
}

export function getVisitDeleteRestriction(
  visit: Pick<VisitView, 'status'>,
  opts?: { hasReport?: boolean; linkedInvoicesCount?: number }
): string | null {
  if (visit.status === 'completed') {
    return 'Completed visits are historical service records and cannot be deleted.'
  }
  if (visit.status === 'in_progress') {
    return 'Visits currently in progress cannot be deleted.'
  }
  if (opts?.hasReport) {
    return 'Cannot delete a visit that already has a submitted service report.'
  }
  if ((opts?.linkedInvoicesCount ?? 0) > 0) {
    return 'Cannot delete a visit that has linked repair invoices.'
  }
  return null
}

export async function deleteVisitSafely(
  visit: Pick<VisitView, 'id' | 'visit_no' | 'status'>,
  contractNo?: string | null
): Promise<SafeDeleteResult> {
  const label = contractNo ? `${contractNo} — Visit #${visit.visit_no}` : `Visit #${visit.visit_no}`
  const immediateRestriction = getVisitDeleteRestriction(visit)
  if (immediateRestriction) {
    return { ok: false, restricted: true, message: immediateRestriction }
  }

  const [reportRes, invRes] = await Promise.all([
    supabase.from('visit_reports').select('id').eq('visit_id', visit.id),
    supabase.from('repair_invoices').select('id').eq('visit_id', visit.id),
  ])

  const queryErr = reportRes.error || invRes.error
  if (queryErr) {
    return {
      ok: false,
      message: `Unable to verify visit dependencies: ${queryErr.message}`,
    }
  }

  if ((reportRes.data?.length ?? 0) > 0 || (invRes.data?.length ?? 0) > 0) {
    const depParts: string[] = []
    if ((reportRes.data?.length ?? 0) > 0) depParts.push('a service report')
    if ((invRes.data?.length ?? 0) > 0) {
      depParts.push(formatPlural(invRes.data!.length, 'repair invoice'))
    }
    return {
      ok: false,
      restricted: true,
      message: `Cannot delete ${label} because it is linked to ${depParts.join(' and ')}.`,
    }
  }

  const { error } = await supabase.from('visits').delete().eq('id', visit.id)
  if (error) {
    return { ok: false, message: formatDeleteDbError(error, 'visit') }
  }

  return { ok: true, message: `${label} deleted successfully.` }
}

export function getVisitReportDeleteRestriction(
  visitStatus: VisitStatus,
  linkedInvoicesCount = 0
): string | null {
  if (visitStatus === 'completed') {
    return 'Service reports for completed visits are permanent historical records and cannot be deleted.'
  }
  if (linkedInvoicesCount > 0) {
    return 'Cannot delete this visit report because repair invoices are linked to this visit.'
  }
  return null
}

export async function deleteVisitReportSafely(
  reportId: string,
  visitStatus: VisitStatus,
  linkedInvoicesCount = 0
): Promise<SafeDeleteResult> {
  const restriction = getVisitReportDeleteRestriction(visitStatus, linkedInvoicesCount)
  if (restriction) {
    return { ok: false, restricted: true, message: restriction }
  }

  const { error } = await supabase.from('visit_reports').delete().eq('id', reportId)
  if (error) {
    return { ok: false, message: formatDeleteDbError(error, 'visit report') }
  }

  return { ok: true, message: 'Visit report deleted successfully.' }
}

export async function deleteMaterialSafely(
  materialId: string,
  materialName: string
): Promise<SafeDeleteResult> {
  const { data: usedItems, error: checkError } = await supabase
    .from('invoice_items')
    .select('id')
    .eq('material_id', materialId)

  if (checkError) {
    return {
      ok: false,
      message: `Unable to verify material usage: ${checkError.message}`,
    }
  }

  if ((usedItems?.length ?? 0) > 0) {
    return {
      ok: false,
      restricted: true,
      message: `Cannot delete material "${materialName}" because it is referenced in ${formatPlural(usedItems!.length, 'repair invoice item')}. Deactivate it instead to preserve invoice history.`,
    }
  }

  const { error } = await supabase.from('materials').delete().eq('id', materialId)
  if (error) {
    return { ok: false, message: formatDeleteDbError(error, 'material') }
  }

  return { ok: true, message: `Material "${materialName}" deleted successfully.` }
}

export function getRepairInvoiceDeleteRestriction(
  invoice: Pick<RepairInvoice, 'status'>,
  recordedPaymentsCount = 0
): string | null {
  if (invoice.status === 'approved') {
    return 'Approved repair invoices are immutable official GST records and cannot be deleted.'
  }
  if (recordedPaymentsCount > 0) {
    return 'Cannot delete a repair invoice that has recorded customer payments.'
  }
  return null
}

export async function deleteRepairInvoiceSafely(
  invoice: Pick<RepairInvoice, 'id' | 'invoice_no' | 'status'>
): Promise<SafeDeleteResult> {
  const label = invoice.invoice_no || 'Draft Repair Invoice'
  const immediateRestriction = getRepairInvoiceDeleteRestriction(invoice)
  if (immediateRestriction) {
    return { ok: false, restricted: true, message: immediateRestriction }
  }

  const { data: invPayments, error: payCheckErr } = await supabase
    .from('payments')
    .select('id')
    .eq('invoice_id', invoice.id)

  if (payCheckErr) {
    return {
      ok: false,
      message: `Unable to verify invoice payment records: ${payCheckErr.message}`,
    }
  }

  if ((invPayments?.length ?? 0) > 0) {
    return {
      ok: false,
      restricted: true,
      message: `Cannot delete ${label} because ${formatPlural(invPayments!.length, 'payment')} are recorded against it.`,
    }
  }

  const { error } = await supabase.from('repair_invoices').delete().eq('id', invoice.id)
  if (error) {
    return { ok: false, message: formatDeleteDbError(error, 'repair invoice') }
  }

  return { ok: true, message: `${label} deleted successfully.` }
}

export async function deleteInvoiceItemSafely(
  itemId: string,
  itemName: string,
  invoiceStatus: InvoiceStatus,
  totalItemsCount: number,
  hasNonItemCharges: boolean
): Promise<SafeDeleteResult> {
  if (invoiceStatus === 'approved') {
    return {
      ok: false,
      restricted: true,
      message: 'Approved repair invoices are immutable and their line items cannot be deleted.',
    }
  }

  if (totalItemsCount <= 1 && !hasNonItemCharges) {
    return {
      ok: false,
      restricted: true,
      message:
        'Cannot remove the only line item when labour and additional charges are ₹0. Add charges first or delete the draft invoice instead.',
    }
  }

  const { error } = await supabase.from('invoice_items').delete().eq('id', itemId)
  if (error) {
    return { ok: false, message: formatDeleteDbError(error, 'invoice item') }
  }

  return { ok: true, message: `Invoice item "${itemName}" deleted and GST totals updated.` }
}

export async function deleteNotificationSafely(
  notificationId: string,
  isAdmin: boolean
): Promise<SafeDeleteResult> {
  if (!isAdmin) {
    return {
      ok: false,
      restricted: true,
      message: 'Worker notifications can only be marked as read per database security policies.',
    }
  }

  const { error } = await supabase.from('notifications').delete().eq('id', notificationId)
  if (error) {
    return { ok: false, message: formatDeleteDbError(error, 'notification') }
  }

  return { ok: true, message: 'Notification deleted.' }
}

export async function deleteDeliveryChallanSafely(
  challanId: string,
  challanNo: string
): Promise<SafeDeleteResult> {
  const label = `Delivery Challan #${challanNo}`
  const { error } = await supabase.from('delivery_challans').delete().eq('id', challanId)
  if (error) {
    return { ok: false, message: formatDeleteDbError(error, 'delivery challan') }
  }
  return { ok: true, message: `${label} deleted successfully.` }
}
