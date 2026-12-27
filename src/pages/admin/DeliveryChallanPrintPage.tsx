import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import type { CompanySettings, DeliveryChallan, DeliveryChallanItem } from '../../types/database'
import { DeliveryChallanPrintableView } from '../../components/DeliveryChallanPrintableView'

export function DeliveryChallanPrintPage() {
  const { id } = useParams<{ id: string }>()

  const [challan, setChallan] = useState<DeliveryChallan | null>(null)
  const [items, setItems] = useState<DeliveryChallanItem[]>([])
  const [company, setCompany] = useState<CompanySettings | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async () => {
    if (!id) {
      setError('Invalid Delivery Challan ID.')
      setLoading(false)
      return
    }

    setLoading(true)
    setError(null)

    const [dcRes, itemsRes, companyRes] = await Promise.all([
      supabase.from('delivery_challans').select('*').eq('id', id).maybeSingle(),
      supabase
        .from('delivery_challan_items')
        .select('*')
        .eq('delivery_challan_id', id)
        .order('sort_order', { ascending: true }),
      supabase.from('company_settings').select('*').eq('id', 1).maybeSingle(),
    ])

    if (dcRes.error || itemsRes.error) {
      setError(
        dcRes.error?.message || itemsRes.error?.message || 'Failed to load Delivery Challan PDF data.'
      )
      setChallan(null)
    } else if (!dcRes.data) {
      setError('Delivery Challan not found.')
      setChallan(null)
    } else {
      setChallan(dcRes.data as DeliveryChallan)
      setItems((itemsRes.data ?? []) as DeliveryChallanItem[])
      setCompany((companyRes.data as CompanySettings | null) ?? null)
    }

    setLoading(false)
  }, [id])

  useEffect(() => {
    void fetchData()
  }, [fetchData])

  useEffect(() => {
    if (!challan) return
    const previousTitle = document.title
    const safeNo = (challan.challan_no || challan.id).replace(/[/\\]/g, '-')
    document.title = `Delivery-Challan-${safeNo}`
    return () => {
      document.title = previousTitle
    }
  }, [challan])

  if (loading) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
        <p className="text-sm text-slate-600">Preparing Delivery Challan PDF preview...</p>
      </div>
    )
  }

  if (error || !challan) {
    return (
      <div className="space-y-4">
        <Link to="/admin/delivery-challans" className="text-sm text-slate-600 hover:text-slate-900">
          ← Back to Delivery Challans
        </Link>
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 flex items-center justify-between gap-4">
          <p className="text-sm text-red-700">{error || 'Delivery Challan not found.'}</p>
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
            to={`/admin/delivery-challans/${challan.id}`}
            className="text-sm font-medium text-slate-700 hover:text-slate-900"
          >
            ← Back to Delivery Challan
          </Link>
          <span className="text-xs text-slate-500">
            A4 Print Preview · DC #{challan.challan_no}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to={`/admin/repair-invoices/new?fromDc=${challan.id}`}
            className="rounded-md border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-sm font-medium text-emerald-800 hover:bg-emerald-100"
          >
            Create Repair Invoice
          </Link>
          <button
            type="button"
            onClick={() => window.print()}
            className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 cursor-pointer"
          >
            Print / Save as PDF
          </button>
        </div>
      </div>

      <DeliveryChallanPrintableView challan={challan} items={items} company={company} />
    </div>
  )
}
