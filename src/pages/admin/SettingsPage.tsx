import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import type { CompanySettings } from '../../types/database'

interface SettingsFormState {
  company_name: string
  dealer_line: string
  address: string
  phone: string
  gst_no: string
  bank_name: string
  bank_account_name: string
  bank_account_no: string
  bank_ifsc: string
  bank_branch: string
  logo_url: string
  default_terms: string[]
}

const EMPTY_FORM: SettingsFormState = {
  company_name: '',
  dealer_line: '',
  address: '',
  phone: '',
  gst_no: '',
  bank_name: '',
  bank_account_name: '',
  bank_account_no: '',
  bank_ifsc: '',
  bank_branch: '',
  logo_url: '',
  default_terms: [],
}

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/

function parseTerms(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  return raw.map((item) => String(item))
}

function toNull(val: string): string | null {
  const trimmed = val.trim()
  return trimmed.length > 0 ? trimmed : null
}

function toFormState(row: CompanySettings | null): SettingsFormState {
  if (!row) return EMPTY_FORM
  return {
    company_name: row.company_name ?? '',
    dealer_line: row.dealer_line ?? '',
    address: row.address ?? '',
    phone: row.phone ?? '',
    gst_no: row.gst_no ?? '',
    bank_name: row.bank_name ?? '',
    bank_account_name: row.bank_account_name ?? '',
    bank_account_no: row.bank_account_no ?? '',
    bank_ifsc: row.bank_ifsc ?? '',
    bank_branch: row.bank_branch ?? '',
    logo_url: row.logo_url ?? '',
    default_terms: parseTerms(row.default_terms),
  }
}

export function SettingsPage() {
  const [savedForm, setSavedForm] = useState<SettingsFormState>(EMPTY_FORM)
  const [form, setForm] = useState<SettingsFormState>(EMPTY_FORM)
  const [hasExistingRow, setHasExistingRow] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null)

  const [logoPreviewFailed, setLogoPreviewFailed] = useState(false)
  const [confirmRemoveLogoOpen, setConfirmRemoveLogoOpen] = useState(false)

  const fetchSettings = useCallback(async () => {
    setLoading(true)
    setLoadError(null)

    const { data, error } = await supabase
      .from('company_settings')
      .select('*')
      .eq('id', 1)
      .maybeSingle()

    if (error) {
      setLoadError(error.message)
      setLoading(false)
      return
    }

    const row = (data as CompanySettings | null) ?? null
    setHasExistingRow(Boolean(row))
    const nextState = toFormState(row)
    setSavedForm(nextState)
    setForm(nextState)
    setLogoPreviewFailed(false)
    setLoading(false)
  }, [])

  useEffect(() => {
    void fetchSettings()
  }, [fetchSettings])

  const isDirty = useMemo(
    () => JSON.stringify(form) !== JSON.stringify(savedForm),
    [form, savedForm]
  )

  useEffect(() => {
    if (!isDirty) return
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [isDirty])

  function updateField<K extends keyof SettingsFormState>(field: K, value: SettingsFormState[K]) {
    setForm((prev) => ({ ...prev, [field]: value }))
    setSaveSuccess(null)
    setSaveError(null)
    if (field === 'logo_url') {
      setLogoPreviewFailed(false)
    }
  }

  function handleUpdateTerm(index: number, value: string) {
    setForm((prev) => {
      const next = [...prev.default_terms]
      next[index] = value
      return { ...prev, default_terms: next }
    })
    setSaveSuccess(null)
    setSaveError(null)
  }

  function handleAddTerm() {
    setForm((prev) => ({ ...prev, default_terms: [...prev.default_terms, ''] }))
    setSaveSuccess(null)
  }

  function handleRemoveTerm(index: number) {
    setForm((prev) => ({
      ...prev,
      default_terms: prev.default_terms.filter((_, i) => i !== index),
    }))
    setSaveSuccess(null)
  }

  function handleMoveTerm(index: number, direction: -1 | 1) {
    setForm((prev) => {
      const target = index + direction
      if (target < 0 || target >= prev.default_terms.length) return prev
      const next = [...prev.default_terms]
      const temp = next[index]
      next[index] = next[target]
      next[target] = temp
      return { ...prev, default_terms: next }
    })
    setSaveSuccess(null)
  }

  function handleDiscard() {
    setForm(savedForm)
    setLogoPreviewFailed(false)
    setSaveError(null)
    setSaveSuccess(null)
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setSaveError(null)
    setSaveSuccess(null)

    const companyName = form.company_name.trim()
    const address = form.address.trim()
    const gstNo = form.gst_no.trim().toUpperCase()
    const ifsc = form.bank_ifsc.trim().toUpperCase()
    const logoUrl = form.logo_url.trim()

    if (!companyName) {
      setSaveError('Company name is required.')
      return
    }
    if (!address) {
      setSaveError('Company address is required.')
      return
    }
    if (gstNo && !GSTIN_REGEX.test(gstNo)) {
      setSaveError(
        'Invalid GSTIN format. Expected 15 characters (e.g. 36AABCU9603R1ZM), or leave blank.'
      )
      return
    }
    if (ifsc && !IFSC_REGEX.test(ifsc)) {
      setSaveError('Invalid IFSC code format. Expected 11 characters (e.g. SBIN0001234), or leave blank.')
      return
    }
    if (
      logoUrl &&
      !logoUrl.startsWith('https://') &&
      !logoUrl.startsWith('http://') &&
      !logoUrl.startsWith('/')
    ) {
      setSaveError('Logo URL must start with https:// or a relative / path.')
      return
    }

    const cleanedTerms = form.default_terms.map((t) => t.trim()).filter((t) => t.length > 0)

    const payload = {
      id: 1,
      company_name: companyName,
      dealer_line: toNull(form.dealer_line),
      address,
      phone: toNull(form.phone),
      gst_no: gstNo || null,
      bank_name: toNull(form.bank_name),
      bank_account_name: toNull(form.bank_account_name),
      bank_account_no: toNull(form.bank_account_no),
      bank_ifsc: ifsc || null,
      bank_branch: toNull(form.bank_branch),
      logo_url: logoUrl || null,
      default_terms: cleanedTerms,
    }

    setSaving(true)

    const { data, error } = await supabase
      .from('company_settings')
      .upsert(payload, { onConflict: 'id' })
      .select('*')
      .single()

    setSaving(false)

    if (error) {
      if (error.code === '42501') {
        setSaveError('You do not have permission to update company settings.')
      } else {
        setSaveError(error.message || 'Failed to save company settings.')
      }
      return
    }

    const saved = toFormState(data as CompanySettings)
    setHasExistingRow(true)
    setSavedForm(saved)
    setForm(saved)
    setSaveSuccess(
      'Company settings saved. All quotation and repair invoice PDFs will now use these values.'
    )
  }

  if (loading) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
        <p className="text-sm text-slate-600">Loading company settings...</p>
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 flex items-center justify-between gap-4">
        <p className="text-sm text-red-700">Failed to load company settings: {loadError}</p>
        <button
          type="button"
          onClick={() => void fetchSettings()}
          className="rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 cursor-pointer"
        >
          Retry
        </button>
      </div>
    )
  }

  const previewTerms = form.default_terms.map((t) => t.trim()).filter((t) => t.length > 0)
  const hasPreviewBank = Boolean(
    form.bank_name.trim() ||
      form.bank_account_name.trim() ||
      form.bank_account_no.trim() ||
      form.bank_ifsc.trim() ||
      form.bank_branch.trim()
  )

  return (
    <div className="mx-auto space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Company Settings</h2>
          <p className="text-sm text-slate-600">
            Configure company profile, bank details, default terms, and PDF letterhead branding
          </p>
        </div>

        {isDirty && (
          <span className="inline-flex items-center rounded-md border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800 self-start sm:self-auto">
            Unsaved changes
          </span>
        )}
      </div>

      {!hasExistingRow && (
        <div className="rounded-md border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
          Company settings have not been saved yet. Fill in your company details below and click{' '}
          <strong>Save Settings</strong> to populate your Quotation and Repair Invoice PDFs.
        </div>
      )}

      {saveSuccess && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 flex items-center justify-between gap-3">
          <span>{saveSuccess}</span>
          <button
            type="button"
            onClick={() => setSaveSuccess(null)}
            className="text-xs font-medium text-emerald-700 hover:text-emerald-900 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {saveError && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {saveError}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* 1. Company Profile */}
        <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Company Profile</h3>
            <p className="text-xs text-slate-500">
              Printed in the header of every Quotation and Repair Invoice PDF
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="company_name" className="block text-sm font-medium text-slate-700 mb-1">
                Company Name <span className="text-red-600">*</span>
              </label>
              <input
                id="company_name"
                type="text"
                required
                value={form.company_name}
                onChange={(e) => updateField('company_name', e.target.value)}
                disabled={saving}
                placeholder="YK Infra Systems"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              />
            </div>

            <div>
              <label htmlFor="dealer_line" className="block text-sm font-medium text-slate-700 mb-1">
                Dealer / Business Line
              </label>
              <input
                id="dealer_line"
                type="text"
                value={form.dealer_line}
                onChange={(e) => updateField('dealer_line', e.target.value)}
                disabled={saving}
                placeholder="e.g. Authorized DG Set Sales, AMC & Service Provider"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              />
            </div>

            <div>
              <label htmlFor="phone" className="block text-sm font-medium text-slate-700 mb-1">
                Phone / Contact Details
              </label>
              <input
                id="phone"
                type="text"
                value={form.phone}
                onChange={(e) => updateField('phone', e.target.value)}
                disabled={saving}
                placeholder="+91 98765 43210"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              />
            </div>

            <div>
              <label htmlFor="gst_no" className="block text-sm font-medium text-slate-700 mb-1">
                GSTIN
              </label>
              <input
                id="gst_no"
                type="text"
                maxLength={15}
                value={form.gst_no}
                onChange={(e) => updateField('gst_no', e.target.value.toUpperCase())}
                disabled={saving}
                placeholder="36AABCU9603R1ZM"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 font-mono uppercase focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="address" className="block text-sm font-medium text-slate-700 mb-1">
                Office Address <span className="text-red-600">*</span>
              </label>
              <textarea
                id="address"
                rows={3}
                required
                value={form.address}
                onChange={(e) => updateField('address', e.target.value)}
                disabled={saving}
                placeholder="Full registered address, Hyderabad, Telangana"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              />
            </div>
          </div>
        </section>

        {/* 2. Bank Details */}
        <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Bank Details</h3>
            <p className="text-xs text-slate-500">
              Displayed in the payment section of Quotation and Repair Invoice PDFs (admin-only;
              never exposed to workers)
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="bank_name" className="block text-sm font-medium text-slate-700 mb-1">
                Bank Name
              </label>
              <input
                id="bank_name"
                type="text"
                value={form.bank_name}
                onChange={(e) => updateField('bank_name', e.target.value)}
                disabled={saving}
                placeholder="e.g. State Bank of India"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="bank_account_name"
                className="block text-sm font-medium text-slate-700 mb-1"
              >
                Account Holder Name
              </label>
              <input
                id="bank_account_name"
                type="text"
                value={form.bank_account_name}
                onChange={(e) => updateField('bank_account_name', e.target.value)}
                disabled={saving}
                placeholder="YK Infra Systems"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="bank_account_no"
                className="block text-sm font-medium text-slate-700 mb-1"
              >
                Account Number
              </label>
              <input
                id="bank_account_no"
                type="text"
                value={form.bank_account_no}
                onChange={(e) => updateField('bank_account_no', e.target.value)}
                disabled={saving}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 font-mono focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              />
            </div>

            <div>
              <label htmlFor="bank_ifsc" className="block text-sm font-medium text-slate-700 mb-1">
                IFSC Code
              </label>
              <input
                id="bank_ifsc"
                type="text"
                maxLength={11}
                value={form.bank_ifsc}
                onChange={(e) => updateField('bank_ifsc', e.target.value.toUpperCase())}
                disabled={saving}
                placeholder="SBIN0001234"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 font-mono uppercase focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="bank_branch" className="block text-sm font-medium text-slate-700 mb-1">
                Branch
              </label>
              <input
                id="bank_branch"
                type="text"
                value={form.bank_branch}
                onChange={(e) => updateField('bank_branch', e.target.value)}
                disabled={saving}
                placeholder="e.g. Banjara Hills Branch, Hyderabad"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              />
            </div>
          </div>
        </section>

        {/* 3. Quotation & Invoice Defaults */}
        <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Quotation & Invoice Defaults
              </h3>
              <p className="text-xs text-slate-500">
                Pre-populated into newly created quotations and printed as standard terms on repair
                invoice PDFs (stored in <code className="font-mono">company_settings.default_terms</code>)
              </p>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={handleAddTerm}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              + Add Term
            </button>
          </div>

          <div className="rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
            <strong>Tax Rate Default:</strong> Standard GST rate defaults to <strong>18%</strong>{' '}
            (9% CGST + 9% SGST for Telangana intra-state, 18% IGST for inter-state) as defined by
            database column defaults and triggers. Include validity periods and payment terms inside
            the numbered terms list below.
          </div>

          {form.default_terms.length === 0 ? (
            <p className="text-sm text-slate-500">
              No default terms configured. Click <strong>+ Add Term</strong> to add standard
              validity, payment, and service terms.
            </p>
          ) : (
            <div className="space-y-2.5">
              {form.default_terms.map((term, idx) => (
                <div key={idx} className="flex items-start gap-2">
                  <span className="text-xs font-semibold text-slate-500 w-6 pt-2.5 text-right shrink-0">
                    {idx + 1}.
                  </span>
                  <input
                    type="text"
                    value={term}
                    onChange={(e) => handleUpdateTerm(idx, e.target.value)}
                    disabled={saving}
                    placeholder="Enter term or condition..."
                    className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
                  />
                  <div className="flex items-center gap-1 pt-1 shrink-0">
                    <button
                      type="button"
                      disabled={saving || idx === 0}
                      onClick={() => handleMoveTerm(idx, -1)}
                      title="Move up"
                      className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      disabled={saving || idx === form.default_terms.length - 1}
                      onClick={() => handleMoveTerm(idx, 1)}
                      title="Move down"
                      className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleRemoveTerm(idx)}
                      className="rounded border border-red-200 bg-white px-2 py-1 text-xs text-red-700 hover:bg-red-50 cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 4. Logo & PDF Branding */}
        <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Logo & PDF Branding</h3>
            <p className="text-xs text-slate-500">
              Configure your company logo URL and preview how PDF letterheads will render
            </p>
          </div>

          <div className="rounded-md border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
            <strong>Storage Status:</strong> Direct image file uploads to Supabase Storage are
            currently unavailable because no Storage buckets or upload policies are configured in
            this Supabase project. You can configure a logo via a hosted image URL (
            <code className="font-mono">https://...</code>) or a static file placed in{' '}
            <code className="font-mono">public/</code> (e.g.{' '}
            <code className="font-mono">/logo.png</code>).
          </div>

          <div className="flex flex-col sm:flex-row gap-3 sm:items-end">
            <div className="flex-1">
              <label htmlFor="logo_url" className="block text-sm font-medium text-slate-700 mb-1">
                Company Logo URL
              </label>
              <input
                id="logo_url"
                type="text"
                value={form.logo_url}
                onChange={(e) => updateField('logo_url', e.target.value)}
                disabled={saving}
                placeholder="https://example.com/logo.png or /logo.png"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
              />
            </div>

            {form.logo_url.trim() && (
              <button
                type="button"
                disabled={saving}
                onClick={() => setConfirmRemoveLogoOpen(true)}
                className="rounded-md border border-red-300 bg-white px-3.5 py-2 text-sm font-medium text-red-700 hover:bg-red-50 cursor-pointer"
              >
                Remove Logo
              </button>
            )}
          </div>

          {form.logo_url.trim() && (
            <div className="rounded-md border border-slate-200 bg-slate-50 p-4 flex items-center gap-4">
              {!logoPreviewFailed ? (
                <img
                  src={form.logo_url.trim()}
                  alt="Company logo preview"
                  onError={() => setLogoPreviewFailed(true)}
                  className="h-14 w-auto object-contain bg-white border border-slate-200 rounded p-1"
                />
              ) : (
                <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  Unable to load image from this URL. Verify the link is publicly reachable.
                </div>
              )}
              <div className="text-xs text-slate-600">
                <p className="font-medium text-slate-800">Logo Preview</p>
                <p>Recommended: transparent PNG or SVG, horizontal aspect ratio.</p>
              </div>
            </div>
          )}

          {/* Live PDF Letterhead & Bank Preview */}
          <div className="pt-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">
              Live PDF Letterhead Preview
            </p>
            <div className="rounded-md border border-slate-300 bg-white p-5 space-y-4">
              <div className="border-b-2 border-slate-900 pb-3 flex items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  {form.logo_url.trim() && !logoPreviewFailed && (
                    <img
                      src={form.logo_url.trim()}
                      alt="Logo"
                      className="h-12 w-auto object-contain shrink-0"
                    />
                  )}
                  <div>
                    <p className="text-lg font-bold text-slate-900 uppercase">
                      {form.company_name.trim() || 'YK Infra Systems'}
                    </p>
                    {form.dealer_line.trim() && (
                      <p className="text-xs font-semibold text-slate-700">{form.dealer_line}</p>
                    )}
                    {form.address.trim() && (
                      <p className="text-xs text-slate-600 mt-0.5 whitespace-pre-line">
                        {form.address}
                      </p>
                    )}
                    <div className="mt-1 flex flex-wrap gap-x-4 text-xs text-slate-700">
                      {form.phone.trim() && <span>Phone: {form.phone}</span>}
                      {form.gst_no.trim() && (
                        <span>
                          GSTIN: <strong>{form.gst_no.toUpperCase()}</strong>
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="border-2 border-slate-900 px-2.5 py-0.5 text-xs font-bold uppercase shrink-0">
                  QUOTATION / TAX INVOICE
                </div>
              </div>

              {hasPreviewBank && (
                <div className="rounded border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                  <p className="font-bold uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                    Bank Details
                  </p>
                  <p>
                    {[
                      form.bank_account_name.trim() && `A/C Name: ${form.bank_account_name.trim()}`,
                      form.bank_name.trim() && `Bank: ${form.bank_name.trim()}`,
                      form.bank_account_no.trim() && `A/C No: ${form.bank_account_no.trim()}`,
                      form.bank_ifsc.trim() && `IFSC: ${form.bank_ifsc.trim().toUpperCase()}`,
                      form.bank_branch.trim() && `Branch: ${form.bank_branch.trim()}`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
              )}

              {previewTerms.length > 0 && (
                <div className="text-xs text-slate-700">
                  <p className="font-bold uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                    Default Terms ({previewTerms.length})
                  </p>
                  <ol className="list-decimal pl-4 space-y-0.5">
                    {previewTerms.slice(0, 3).map((t, i) => (
                      <li key={i}>{t}</li>
                    ))}
                    {previewTerms.length > 3 && (
                      <li className="list-none text-slate-400">
                        + {previewTerms.length - 3} more...
                      </li>
                    )}
                  </ol>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Save Actions */}
        <div className="flex items-center justify-end gap-3 pt-2">
          {isDirty && (
            <button
              type="button"
              disabled={saving}
              onClick={handleDiscard}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Discard Changes
            </button>
          )}
          <button
            type="submit"
            disabled={saving || (!isDirty && hasExistingRow)}
            className="rounded-md bg-slate-900 px-5 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>

      {/* Confirm Remove Logo Dialog */}
      {confirmRemoveLogoOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-lg bg-white border border-slate-200 shadow-lg p-6 space-y-4">
            <h3 className="text-lg font-semibold text-slate-900">Remove Company Logo</h3>
            <p className="text-sm text-slate-600">
              Remove the configured company logo URL? Click <strong>Save Settings</strong> afterward
              to apply the removal to PDFs.
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmRemoveLogoOpen(false)}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  updateField('logo_url', '')
                  setConfirmRemoveLogoOpen(false)
                }}
                className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 cursor-pointer"
              >
                Remove Logo
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
