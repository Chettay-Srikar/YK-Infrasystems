import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import type {
  CompanySettings,
  Customer,
  Generator,
  InvoiceItem,
  Payment,
  RepairInvoice,
  VisitReport,
  VisitView,
} from '../../types/database'
import { RepairInvoicePrintableView } from '../../components/RepairInvoicePrintableView'

export function RepairInvoicePrintPage() {
  const { id } = useParams<{ id: string }>()

  const [invoice, setInvoice] = useState<RepairInvoice | null>(null)
  const [items, setItems] = useState<InvoiceItem[]>([])
  const [customer, setCustomer] = useState<Customer | null>(null)
  const [generator, setGenerator] = useState<Generator | null>(null)
  const [visit, setVisit] = useState<VisitView | null>(null)
  const [visitReport, setVisitReport] = useState<VisitReport | null>(null)
  const [payments, setPayments] = useState<Payment[]>([])
  const [company, setCompany] = useState<CompanySettings | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async () => {
    if (!id) {
      setError('Invalid repair invoice ID.')
      setLoading(false)
      return
    }

    setLoading(true)
    setError(null)

    const { data: invData, error: invError } = await supabase
      .from('repair_invoices')
      .select('*')
      .eq('id', id)
      .maybeSingle()

    if (invError) {
      setError(invError.message)
      setLoading(false)
      return
    }

    if (!invData) {
      setError('Repair invoice not found.')
      setLoading(false)
      return
    }

    const inv = invData as RepairInvoice
    setInvoice(inv)

    const [itemsRes, custRes, genRes, visitRes, reportRes, payRes, companyRes] = await Promise.all([
      supabase.from('invoice_items').select('*').eq('invoice_id', inv.id),
      supabase
        .from('customers')
        .select(
          'id, customer_code, name, contact_person, phone, email, address, state, pincode, gst_no, site_location'
        )
        .eq('id', inv.customer_id)
        .maybeSingle(),
      inv.generator_id
        ? supabase
            .from('generators')
            .select('id, customer_id, manufacturer, model, kva, serial_number, installation_date')
            .eq('id', inv.generator_id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      inv.visit_id
        ? supabase.from('v_visits').select('*').eq('id', inv.visit_id).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      inv.visit_id
        ? supabase.from('visit_reports').select('*').eq('visit_id', inv.visit_id).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      supabase
        .from('payments')
        .select('*')
        .eq('invoice_id', inv.id)
        .order('paid_on', { ascending: true }),
      supabase.from('company_settings').select('*').eq('id', 1).maybeSingle(),
    ])

    if (itemsRes.error || custRes.error || payRes.error) {
      setError(
        itemsRes.error?.message ||
          custRes.error?.message ||
          payRes.error?.message ||
          'Failed to load invoice PDF data.'
      )
    } else {
      setItems((itemsRes.data ?? []) as InvoiceItem[])
      setCustomer((custRes.data as Customer | null) ?? null)
      setGenerator((genRes.data as Generator | null) ?? null)
      setVisit((visitRes.data as VisitView | null) ?? null)
      setVisitReport((reportRes.data as VisitReport | null) ?? null)
      setPayments((payRes.data ?? []) as Payment[])
      setCompany((companyRes.data as CompanySettings | null) ?? null)
    }

    setLoading(false)
  }, [id])

  useEffect(() => {
    void fetchData()
  }, [fetchData])

  useEffect(() => {
    if (!invoice) return
    const previousTitle = document.title
    const safeNo = (invoice.invoice_no || `Draft-${invoice.id.slice(0, 8)}`).replace(/[/\\]/g, '-')
    document.title = `Repair-Invoice-${safeNo}`
    return () => {
      document.title = previousTitle
    }
  }, [invoice])

  if (loading) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
        <p className="text-sm text-slate-600">Preparing repair invoice PDF preview...</p>
      </div>
    )
  }

  if (error || !invoice) {
    return (
      <div className="space-y-4">
        <Link to="/admin/repair-invoices" className="text-sm text-slate-600 hover:text-slate-900">
          ← Back to Repair Invoices
        </Link>
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 flex items-center justify-between gap-4">
          <p className="text-sm text-red-700">{error || 'Repair invoice not found.'}</p>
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
            to={`/admin/repair-invoices/${invoice.id}`}
            className="text-sm font-medium text-slate-700 hover:text-slate-900"
          >
            ← Back to Invoice
          </Link>
          <span className="text-xs text-slate-500">
            A4 Print Preview · {invoice.invoice_no || 'Draft'}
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

      <RepairInvoicePrintableView
        invoice={invoice}
        items={items}
        customer={customer}
        generator={generator}
        visit={visit}
        visitReport={visitReport}
        payments={payments}
        company={company}
      />
    </div>
  )
}
