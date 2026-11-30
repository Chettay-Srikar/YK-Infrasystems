export type UserRole = 'admin' | 'worker'

export interface Profile {
  id: string
  full_name: string | null
  phone: string | null
  role: UserRole
  is_active: boolean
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
