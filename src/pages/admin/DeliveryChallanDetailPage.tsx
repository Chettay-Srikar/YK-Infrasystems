import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import {
  computeDcLineTotal,
  DEFAULT_DC_NOTE,
  formatDcAmount,
  formatDcDate,
  formatDcQuantity,
  formatDcUnitPrice,
} from '../../lib/deliveryChallan'
import { deleteDeliveryChallanSafely } from '../../lib/safeDelete'
import type { DeliveryChallan, DeliveryChallanItem } from '../../types/database'
import { ConfirmDeleteModal } from '../../components/ConfirmDeleteModal'
import { DeleteActionButton } from '../../components/DeleteActionButton'
import { useToast } from '../../context/ToastContext'

export function DeliveryChallanDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { showToast } = useToast()

  const [challan, setChallan] = useState<DeliveryChallan | null>(null)
  const [items, setItems] = useState<DeliveryChallanItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)

  const fetchData = useCallback(async () => {
    if (!id) {
      setError('Invalid Delivery Challan ID.')
      setLoading(false)
      return
    }

    setLoading(true)
    setError(null)

    const [dcRes, itemsRes] = await Promise.all([
      supabase.from('delivery_challans').select('*').eq('id', id).maybeSingle(),
      supabase
        .from('delivery_challan_items')
        .select('*')
        .eq('delivery_challan_id', id)
        .order('sort_order', { ascending: true }),
    ])

    if (dcRes.error || itemsRes.error) {
      setError(dcRes.error?.message || itemsRes.error?.message || 'Failed to load Delivery Challan.')
      setChallan(null)
    } else if (!dcRes.data) {
      setError('Delivery Challan not found.')
      setChallan(null)
    } else {
      setChallan(dcRes.data as DeliveryChallan)
      setItems((itemsRes.data ?? []) as DeliveryChallanItem[])
    }

    setLoading(false)
  }, [id])

  useEffect(() => {
    void fetchData()
  }, [fetchData])

  async function handleConfirmDelete() {
    if (!challan || deleting) return
    setDeleting(true)
    setDeleteError(null)

    const result = await deleteDeliveryChallanSafely(challan.id, challan.challan_no)
    setDeleting(false)

    if (!result.ok) {
      setDeleteError(result.message)
      return
    }

    setDeleteOpen(false)
    showToast(result.message, 'success')
    navigate('/admin/delivery-challans')
  }

  if (loading) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
        <p className="text-sm text-slate-600">Loading Delivery Challan...</p>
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
    <div className="space-y-6">
      <div>
        <Link to="/admin/delivery-challans" className="text-sm text-slate-600 hover:text-slate-900">
          ← Back to Delivery Challans
        </Link>

        <div className="mt-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-xl font-semibold text-slate-900">
              Delivery Challan{' '}
              <span className="text-[#c11d1d] font-bold">#{challan.challan_no}</span>
            </h2>
            <span className="text-sm text-slate-500">{formatDcDate(challan.challan_date)}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={`/admin/delivery-challans/${challan.id}/pdf`}
              className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
            >
              Preview / Print PDF
            </Link>
            <Link
              to={`/admin/repair-invoices/new?fromDc=${challan.id}`}
              className="rounded-md bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800"
            >
              Create Repair Invoice
            </Link>
            <Link
              to={`/admin/delivery-challans/${challan.id}/edit`}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Edit
            </Link>
            <DeleteActionButton
              variant="button"
              label="Delete"
              recordLabel={`Delivery Challan #${challan.challan_no}`}
              onClick={() => {
                setDeleteError(null)
                setDeleteOpen(true)
              }}
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-2 text-sm">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-900">Recipient (To,)</h3>
            <Link
              to={`/admin/customers/${challan.customer_id}`}
              className="text-xs font-medium text-slate-700 hover:text-slate-900 underline"
            >
              View Customer
            </Link>
          </div>
          <p className="font-semibold text-slate-900">{challan.recipient_name}</p>
          <p className="whitespace-pre-line text-slate-700">{challan.recipient_address}</p>
          {challan.recipient_gstin && (
            <p className="text-xs font-semibold text-slate-800 pt-1">
              GSTIN : {challan.recipient_gstin}
            </p>
          )}
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-3 text-sm">
          <h3 className="text-base font-semibold text-slate-900">Reference & Notes</h3>
          <div>
            <p className="text-xs text-slate-500">YOUR REF</p>
            <p className="font-medium text-slate-900">{challan.your_ref || '—'}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Challan Note</p>
            <p className="text-slate-800">{challan.note || DEFAULT_DC_NOTE}</p>
          </div>
          {challan.signature_data_url && (
            <div className="pt-2 border-t border-slate-100">
              <p className="text-xs text-slate-500 mb-1.5">Digital Signature</p>
              <div className="inline-flex rounded border border-slate-200 bg-slate-50 px-3 py-2">
                <img
                  data-testid="dc-detail-signature"
                  src={challan.signature_data_url}
                  alt="Authorized Signature"
                  className="max-h-14 w-auto object-contain"
                />
              </div>
            </div>
          )}
        </section>
      </div>

      <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="border-b border-slate-200 px-6 py-4">
          <h3 className="text-base font-semibold text-slate-900">Items ({items.length})</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3 w-16 text-center">Sl. No.</th>
                <th className="px-4 py-3">Part No.</th>
                <th className="px-4 py-3">Description</th>
                <th className="px-4 py-3 text-right">Unit Price Rs.</th>
                <th className="px-4 py-3 text-center">Qty.</th>
                <th className="px-4 py-3 text-right">Total Price Rs.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                    No items listed on this Delivery Challan.
                  </td>
                </tr>
              ) : (
                items.map((item, idx) => (
                  <tr key={item.id}>
                    <td className="px-4 py-3 text-center text-slate-600">
                      {String(idx + 1).padStart(2, '0')}
                    </td>
                    <td className="px-4 py-3 text-slate-800">{item.part_no || '—'}</td>
                    <td className="px-4 py-3 font-medium text-slate-900">{item.description}</td>
                    <td className="px-4 py-3 text-right text-slate-800 whitespace-nowrap tabular-nums">
                      {formatDcUnitPrice(item.unit_price_mrp)}
                    </td>
                    <td className="px-4 py-3 text-center text-slate-800 whitespace-nowrap tabular-nums">
                      {formatDcQuantity(item.quantity)}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-900 whitespace-nowrap tabular-nums">
                      {formatDcAmount(computeDcLineTotal(item.unit_price_mrp, item.quantity))}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <ConfirmDeleteModal
        open={deleteOpen}
        recordName={`Delivery Challan #${challan.challan_no}`}
        recordDetails={`Recipient: ${challan.recipient_name} · Date: ${formatDcDate(challan.challan_date)}`}
        error={deleteError}
        deleting={deleting}
        onCancel={() => {
          setDeleteOpen(false)
          setDeleteError(null)
        }}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  )
}
