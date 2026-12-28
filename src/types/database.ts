export type UserRole = 'admin' | 'worker'

export type ContractStatus = 'active' | 'renewed' | 'cancelled'
export type EffectiveContractStatus = ContractStatus | 'expiring_soon' | 'expired'

export type VisitStatus = 'scheduled' | 'assigned' | 'in_progress' | 'completed' | 'pending'
export type EffectiveVisitStatus = VisitStatus | 'overdue'

export type QuotationStatus = 'draft' | 'sent' | 'approved' | 'rejected' | 'expired'
export type QuotationType = 'amc' | 'normal'
export type InvoiceStatus = 'draft' | 'submitted' | 'approved' | 'rejected'
export type PaymentStatus = 'unpaid' | 'partially_paid' | 'paid'
export type GstType = 'intra_state' | 'inter_state'

export interface Profile {
  id: string
  full_name: string | null
  phone: string | null
  role: UserRole
  is_active: boolean
  created_at?: string
}

export interface CompanySettings {
  id: number
  company_name: string
  address: string
  phone: string | null
  gst_no: string | null
  dealer_line: string | null
  bank_account_no: string | null
  bank_account_name: string | null
  bank_name: string | null
  bank_branch: string | null
  bank_ifsc: string | null
  logo_url: string | null
  default_terms: unknown
}

export interface Customer {
  id: string
  customer_code: string | null
  name: string
  contact_person: string | null
  phone: string | null
  email: string | null
  address: string | null
  state: string | null
  pincode: string | null
  gst_no: string | null
  site_location: string | null
  created_at?: string
}

export interface CustomerFormInput {
  customer_code: string
  name: string
  contact_person: string
  phone: string
  email: string
  address: string
  state: string
  pincode: string
  gst_no: string
  site_location: string
}

export interface Generator {
  id: string
  customer_id: string
  manufacturer: string | null
  model: string | null
  kva: number | null
  serial_number: string | null
  installation_date: string | null
  created_at?: string
}

export interface GeneratorWithCustomer extends Generator {
  customers: {
    id: string
    name: string
    customer_code: string | null
  } | null
}

export interface GeneratorFormInput {
  manufacturer: string
  model: string
  kva: string
  serial_number: string
  installation_date: string
}

export interface Quotation {
  id: string
  quotation_no: string
  quotation_type?: QuotationType
  version: number
  parent_quotation_id: string | null
  status: QuotationStatus
  customer_id: string
  generator_id: string | null
  quote_date: string
  start_date: string
  end_date: string
  duration_months: number
  visits_count: number
  contact_person: string | null
  contact_phone: string | null
  tax_rate: number
  gst_type: GstType
  subtotal: number
  cgst: number
  sgst: number
  igst: number
  total: number
  terms: unknown
  snapshot: unknown
  converted_contract_id: string | null
  stock_deducted?: boolean
  stock_deducted_at?: string | null
  created_at: string
}

export interface QuotationItem {
  id: string
  quotation_id: string
  sort_order: number
  description: string
  amount: number
}

export interface AmcContractView {
  id: string
  contract_no: string
  customer_id: string
  generator_id: string
  quotation_id: string | null
  renewed_from: string | null
  start_date: string
  end_date: string
  amount: number
  visits_count: number
  default_worker_id: string | null
  terms: unknown
  status: ContractStatus
  created_at: string
  effective_status: EffectiveContractStatus
  next_visit_date: string | null
}

export interface VisitView {
  id: string
  contract_id: string
  visit_no: number
  scheduled_date: string
  worker_id: string | null
  status: VisitStatus
  pending_reason: string | null
  rescheduled_from: string | null
  started_at: string | null
  completed_at: string | null
  effective_status: EffectiveVisitStatus
  scheduled_date_manual?: boolean
}

export interface VisitReport {
  id: string
  visit_id: string
  worker_id: string
  remarks: string | null
  activities: unknown
  photo_paths: string[]
  customer_ack_name: string | null
  customer_signature_path: string | null
  submitted_at: string
}

export interface Material {
  id: string
  name: string
  part_no?: string | null
  hsn?: string | null
  description: string | null
  unit: string
  default_price: number
  stock_quantity?: number | null
  is_active: boolean
}

export interface RepairInvoice {
  id: string
  invoice_no: string | null
  status: InvoiceStatus
  visit_id: string | null
  contract_id: string | null
  customer_id: string
  generator_id: string | null
  repair_description: string | null
  photo_paths: string[]
  technician_remarks: string | null
  labour_charges: number
  additional_charges: number
  tax_rate: number
  gst_type: GstType
  materials_total: number
  subtotal: number
  cgst: number
  sgst: number
  igst: number
  total: number
  created_by: string | null
  approved_by: string | null
  approved_at: string | null
  rejection_reason: string | null
  stock_deducted?: boolean
  stock_deducted_at?: string | null
  created_at: string
}

export interface InvoiceItem {
  id: string
  invoice_id: string
  material_id: string | null
  name: string
  description: string | null
  quantity: number
  unit: string
  unit_price: number
  line_total: number | null
}

export interface Payment {
  id: string
  customer_id: string
  contract_id: string | null
  invoice_id: string | null
  amount: number
  paid_on: string
  method: string | null
  reference: string | null
  notes: string | null
  recorded_by: string | null
}

export interface NotificationRecord {
  id: string
  user_id: string
  type: string
  title: string
  body: string | null
  link: string | null
  is_read: boolean
  created_at: string
}

export type NonAmcVisitPriority = 'urgent' | 'high' | 'normal'

export type NonAmcVisitType =
  | 'emergency_breakdown'
  | 'generator_inspection'
  | 'repair_visit'
  | 'other'

export type NonAmcVisitStatus =
  | 'scheduled'
  | 'assigned'
  | 'in_progress'
  | 'report_submitted'
  | 'under_admin_review'
  | 'completed'
  | 'cancelled'

export interface NonAmcVisit {
  id: string
  visit_code: string
  customer_id: string
  contract_id?: string | null
  generator_id: string | null
  assigned_worker_id: string | null
  complaint_description: string | null
  site_address: string | null
  scheduled_date: string
  scheduled_time: string | null
  priority: NonAmcVisitPriority
  visit_type: NonAmcVisitType
  status: NonAmcVisitStatus
  quotation_id: string | null
  invoice_id: string | null
  admin_remarks: string | null
  started_at: string | null
  completed_at: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface NonAmcVisitReport {
  id: string
  non_amc_visit_id: string
  fsr_no: string
  worker_id: string
  remarks: string | null
  activities: unknown
  photo_paths: string[]
  customer_ack_name: string | null
  customer_signature_path: string | null
  submitted_at: string
}

export interface PushSubscriptionRecord {
  id: string
  user_id: string
  endpoint: string
  p256dh: string
  auth: string
  user_agent: string | null
  device_label: string | null
  is_active: boolean
  last_used_at: string
  created_at: string
  updated_at: string
}

export interface DeliveryChallan {
  id: string
  challan_no: string
  challan_date: string
  customer_id: string
  recipient_name: string
  recipient_address: string
  recipient_gstin: string | null
  your_ref: string | null
  note: string
  signature_data_url: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface DeliveryChallanItem {
  id: string
  delivery_challan_id: string
  sort_order: number
  part_no: string | null
  description: string
  unit_price_mrp: number
  quantity: number
  total_price: number | null
}
