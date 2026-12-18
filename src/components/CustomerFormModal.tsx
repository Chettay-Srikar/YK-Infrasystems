import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import type { Customer, CustomerFormInput } from '../types/database'

interface CustomerFormModalProps {
  customer?: Customer | null
  onClose: () => void
  onSaved: (customer: Customer) => void
}

function toNull(value: string): string | null {
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function formatCustomerError(error: { code?: string; message?: string; details?: string }): string {
  if (error.code === '23505') {
    const combined = `${error.message ?? ''} ${error.details ?? ''}`.toLowerCase()
    if (combined.includes('customer_code')) {
      return 'A customer with this customer code already exists.'
    }
    return 'A customer with this name and phone number already exists.'
  }
  if (error.code === '23502') {
    const combined = `${error.message ?? ''} ${error.details ?? ''}`.toLowerCase()
    if (combined.includes('phone') || combined.includes('contact_person')) {
      return 'Database schema update required: please run the migration to make customers.phone and customers.contact_person nullable in Supabase.'
    }
  }
  return error.message || 'Failed to save customer. Please try again.'
}

export function CustomerFormModal({ customer, onClose, onSaved }: CustomerFormModalProps) {
  const isEditing = Boolean(customer)

  const [form, setForm] = useState<CustomerFormInput>({
    customer_code: customer?.customer_code ?? '',
    name: customer?.name ?? '',
    contact_person: customer?.contact_person ?? '',
    phone: customer?.phone ?? '',
    email: customer?.email ?? '',
    address: customer?.address ?? '',
    state: customer?.state ?? '',
    pincode: customer?.pincode ?? '',
    gst_no: customer?.gst_no ?? '',
    site_location: customer?.site_location ?? '',
  })

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function updateField(field: keyof CustomerFormInput, value: string) {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)

    const trimmedName = form.name.trim()
    if (!trimmedName) {
      setError('Customer name is required.')
      return
    }

    const payload = {
      customer_code: toNull(form.customer_code),
      name: trimmedName,
      contact_person: toNull(form.contact_person),
      phone: toNull(form.phone),
      email: toNull(form.email),
      address: toNull(form.address),
      state: toNull(form.state),
      pincode: toNull(form.pincode),
      gst_no: toNull(form.gst_no),
      site_location: toNull(form.site_location),
    }

    setSubmitting(true)

    if (isEditing && customer) {
      const { data, error: updateError } = await supabase
        .from('customers')
        .update(payload)
        .eq('id', customer.id)
        .select('*')
        .single()

      setSubmitting(false)

      if (updateError) {
        setError(formatCustomerError(updateError))
        return
      }

      onSaved(data as Customer)
    } else {
      const { data, error: insertError } = await supabase
        .from('customers')
        .insert(payload)
        .select('*')
        .single()

      setSubmitting(false)

      if (insertError) {
        setError(formatCustomerError(insertError))
        return
      }

      onSaved(data as Customer)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-lg bg-white border border-slate-200 shadow-lg">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h3 className="text-lg font-semibold text-slate-900">
            {isEditing ? 'Edit Customer' : 'Add Customer'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="text-sm text-slate-500 hover:text-slate-700 cursor-pointer"
          >
            Close
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
            >
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="customer_code" className="block text-sm font-medium text-slate-700 mb-1">
                Customer Code
              </label>
              <input
                id="customer_code"
                type="text"
                value={form.customer_code}
                onChange={(e) => updateField('customer_code', e.target.value)}
                disabled={submitting}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              />
            </div>

            <div>
              <label htmlFor="name" className="block text-sm font-medium text-slate-700 mb-1">
                Name <span className="text-red-600">*</span>
              </label>
              <input
                id="name"
                type="text"
                required
                value={form.name}
                onChange={(e) => updateField('name', e.target.value)}
                disabled={submitting}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              />
            </div>

            <div>
              <label htmlFor="contact_person" className="block text-sm font-medium text-slate-700 mb-1">
                Contact Person <span className="text-xs font-normal text-slate-400">(optional)</span>
              </label>
              <input
                id="contact_person"
                type="text"
                value={form.contact_person}
                onChange={(e) => updateField('contact_person', e.target.value)}
                disabled={submitting}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              />
            </div>

            <div>
              <label htmlFor="phone" className="block text-sm font-medium text-slate-700 mb-1">
                Phone <span className="text-xs font-normal text-slate-400">(optional)</span>
              </label>
              <input
                id="phone"
                type="tel"
                value={form.phone}
                onChange={(e) => updateField('phone', e.target.value)}
                disabled={submitting}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              />
            </div>

            <div>
              <label htmlFor="email" className="block text-sm font-medium text-slate-700 mb-1">
                Email
              </label>
              <input
                id="email"
                type="email"
                value={form.email}
                onChange={(e) => updateField('email', e.target.value)}
                disabled={submitting}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              />
            </div>

            <div>
              <label htmlFor="gst_no" className="block text-sm font-medium text-slate-700 mb-1">
                GST No
              </label>
              <input
                id="gst_no"
                type="text"
                value={form.gst_no}
                onChange={(e) => updateField('gst_no', e.target.value)}
                disabled={submitting}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="address" className="block text-sm font-medium text-slate-700 mb-1">
                Address
              </label>
              <textarea
                id="address"
                rows={2}
                value={form.address}
                onChange={(e) => updateField('address', e.target.value)}
                disabled={submitting}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              />
            </div>

            <div>
              <label htmlFor="state" className="block text-sm font-medium text-slate-700 mb-1">
                State
              </label>
              <input
                id="state"
                type="text"
                value={form.state}
                onChange={(e) => updateField('state', e.target.value)}
                disabled={submitting}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              />
            </div>

            <div>
              <label htmlFor="pincode" className="block text-sm font-medium text-slate-700 mb-1">
                Pincode
              </label>
              <input
                id="pincode"
                type="text"
                value={form.pincode}
                onChange={(e) => updateField('pincode', e.target.value)}
                disabled={submitting}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="site_location" className="block text-sm font-medium text-slate-700 mb-1">
                Site Location
              </label>
              <input
                id="site_location"
                type="text"
                value={form.site_location}
                onChange={(e) => updateField('site_location', e.target.value)}
                disabled={submitting}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Saving...' : isEditing ? 'Save Changes' : 'Add Customer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
