import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import type {
  CompanySettings,
  Customer,
  Generator,
  Quotation,
  QuotationItem,
} from '../../types/database'
import { QuotationPrintableView } from '../../components/QuotationPrintableView'
import { NormalQuotationPrintableView } from '../../components/NormalQuotationPrintableView'
import { getQuotationType } from '../../lib/normalQuotation'

export function QuotationPrintPage() {
  const { id } = useParams<{ id: string }>()

  const [quotation, setQuotation] = useState<Quotation | null>(null)
  const [items, setItems] = useState<QuotationItem[]>([])
  const [customer, setCustomer] = useState<Customer | null>(null)
  const [generator, setGenerator] = useState<Generator | null>(null)
  const [company, setCompany] = useState<CompanySettings | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async () => {
    if (!id) {
      setError('Invalid quotation ID.')
      setLoading(false)
      return
    }

    setLoading(true)
    setError(null)

    const { data: qData, error: qError } = await supabase
      .from('quotations')
      .select('*')
      .eq('id', id)
      .maybeSingle()

    if (qError) {
      setError(qError.message)
      setLoading(false)
      return
    }

    if (!qData) {
      setError('Quotation not found.')
      setLoading(false)
      return
    }

    const q = qData as Quotation
    setQuotation(q)

    const [itemsRes, custRes, genRes, companyRes] = await Promise.all([
      supabase
        .from('quotation_items')
        .select('*')
        .eq('quotation_id', q.id)
        .order('sort_order', { ascending: true }),
      supabase
        .from('customers')
        .select(
          'id, customer_code, name, contact_person, phone, email, address, state, pincode, gst_no, site_location'
        )
        .eq('id', q.customer_id)
        .maybeSingle(),
      q.generator_id
        ? supabase
            .from('generators')
            .select('id, customer_id, manufacturer, model, kva, serial_number, installation_date')
            .eq('id', q.generator_id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      supabase.from('company_settings').select('*').eq('id', 1).maybeSingle(),
    ])

    if (itemsRes.error || custRes.error || genRes.error) {
      setError(
        itemsRes.error?.message ||
          custRes.error?.message ||
          genRes.error?.message ||
          'Failed to load quotation PDF data.'
      )
    } else {
      setItems((itemsRes.data ?? []) as QuotationItem[])
      setCustomer((custRes.data as Customer | null) ?? null)
      setGenerator((genRes.data as Generator | null) ?? null)
      setCompany((companyRes.data as CompanySettings | null) ?? null)
    }

    setLoading(false)
  }, [id])

  useEffect(() => {
    void fetchData()
  }, [fetchData])

  useEffect(() => {
    if (!quotation) return
    const previousTitle = document.title
    const safeNo = (quotation.quotation_no || quotation.id).replace(/[/\\]/g, '-')
    document.title = `Quotation-${safeNo}-v${quotation.version ?? 1}`
    return () => {
      document.title = previousTitle
    }
  }, [quotation])

  if (loading) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
        <p className="text-sm text-slate-600">Preparing quotation PDF preview...</p>
      </div>
    )
  }

  if (error || !quotation) {
    return (
      <div className="space-y-4">
        <Link to="/admin/quotations" className="text-sm text-slate-600 hover:text-slate-900">
          ← Back to Quotations
        </Link>
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 flex items-center justify-between gap-4">
          <p className="text-sm text-red-700">{error || 'Quotation not found.'}</p>
          <button
            type="button"
            onClick={() => void fetchData()}
            className="rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="no-print mx-auto max-w-[210mm] flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3">
        <div className="flex items-center gap-4">
          <Link
            to={`/admin/quotations/${quotation.id}`}
            className="text-sm font-medium text-slate-700 hover:text-slate-900"
          >
            ← Back to Quotation
          </Link>
          <span className="text-xs text-slate-500">
            A4 Print Preview · {quotation.quotation_no} (v{quotation.version})
          </span>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 cursor-pointer"
        >
          Print / Save as PDF
        </button>
      </div>

      {getQuotationType(quotation) === 'normal' ? (
        <NormalQuotationPrintableView
          quotation={quotation}
          items={items}
          customer={customer}
          generator={generator}
          company={company}
        />
      ) : (
        <QuotationPrintableView
          quotation={quotation}
          items={items}
          customer={customer}
          generator={generator}
          company={company}
        />
      )}
    </div>
  )
}
