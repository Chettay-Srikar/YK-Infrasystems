import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { sortCustomersBySerial } from '../../lib/customerSort'
import { formatDcDate } from '../../lib/deliveryChallan'
import { deleteDeliveryChallanSafely } from '../../lib/safeDelete'
import type { Customer, DeliveryChallan } from '../../types/database'
import { PaginationBar } from '../../components/PaginationBar'
import { ConfirmDeleteModal } from '../../components/ConfirmDeleteModal'
import { DeleteActionButton } from '../../components/DeleteActionButton'
import { useToast } from '../../context/ToastContext'

const PAGE_SIZE = 25

type SortKey = 'date_desc' | 'date_asc' | 'no_asc' | 'no_desc'

export function DeliveryChallansPage() {
  const { showToast } = useToast()

  const [challans, setChallans] = useState<DeliveryChallan[]>([])
  const [customers, setCustomers] = useState<Pick<Customer, 'id' | 'name' | 'customer_code'>[]>([])
  const [itemCounts, setItemCounts] = useState<Map<string, number>>(new Map())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [search, setSearch] = useState('')
  const [customerFilter, setCustomerFilter] = useState('')
  const [sortBy, setSortBy] = useState<SortKey>('date_desc')
  const [currentPage, setCurrentPage] = useState(1)

  const [deleteTarget, setDeleteTarget] = useState<DeliveryChallan | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)

  const fetchData = useCallback(async () => {
    setLoading(true)
    setError(null)

    const [dcRes, custRes, itemsRes] = await Promise.all([
      supabase
        .from('delivery_challans')
        .select('*')
        .order('challan_date', { ascending: false })
        .order('created_at', { ascending: false }),
      supabase.from('customers').select('id, name, customer_code').order('name', { ascending: true }),
      supabase.from('delivery_challan_items').select('delivery_challan_id'),
    ])

    if (dcRes.error || custRes.error) {
      setError(dcRes.error?.message || custRes.error?.message || 'Failed to load delivery challans.')
      setChallans([])
    } else {
      setChallans((dcRes.data ?? []) as DeliveryChallan[])
      setCustomers(
        sortCustomersBySerial((custRes.data ?? []) as Pick<Customer, 'id' | 'name' | 'customer_code'>[])
      )
      const counts = new Map<string, number>()
      for (const row of (itemsRes.data ?? []) as Array<{ delivery_challan_id: string }>) {
        counts.set(row.delivery_challan_id, (counts.get(row.delivery_challan_id) ?? 0) + 1)
      }
      setItemCounts(counts)
    }

    setLoading(false)
  }, [])

  useEffect(() => {
    void fetchData()
  }, [fetchData])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = challans.filter((dc) => {
      if (customerFilter && dc.customer_id !== customerFilter) return false
      if (!q) return true
      return [dc.challan_no, dc.recipient_name, dc.recipient_gstin, dc.your_ref, dc.recipient_address]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    })

    const sorted = [...list]
    sorted.sort((a, b) => {
      if (sortBy === 'date_asc') {
        return a.challan_date.localeCompare(b.challan_date) || a.created_at.localeCompare(b.created_at)
      }
      if (sortBy === 'no_asc') {
        return a.challan_no.localeCompare(b.challan_no, undefined, { numeric: true })
      }
      if (sortBy === 'no_desc') {
        return b.challan_no.localeCompare(a.challan_no, undefined, { numeric: true })
      }
      return b.challan_date.localeCompare(a.challan_date) || b.created_at.localeCompare(a.created_at)
    })

    return sorted
  }, [challans, search, customerFilter, sortBy])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(currentPage, totalPages)
  const paginated = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

  async function handleConfirmDelete() {
    if (!deleteTarget || deleting) return
    setDeleting(true)
    setDeleteError(null)

    const result = await deleteDeliveryChallanSafely(deleteTarget.id, deleteTarget.challan_no)
    setDeleting(false)

    if (!result.ok) {
      setDeleteError(result.message)
      return
    }

    setDeleteTarget(null)
    showToast(result.message, 'success')
    void fetchData()
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Delivery Challans</h2>
          <p className="text-sm text-slate-600">
            Create, print, and track material delivery challans between quotations and repair invoices.
          </p>
        </div>

        <Link
          to="/admin/delivery-challans/new"
          className="inline-flex items-center justify-center rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 whitespace-nowrap"
        >
          + Create Delivery Challan
        </Link>
      </div>

      {/* Filters */}
      <div className="rounded-lg border border-slate-200 bg-white p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <input
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value)
            setCurrentPage(1)
          }}
          placeholder="Search DC no, recipient, GSTIN, ref..."
          className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none lg:col-span-2"
        />

        <select
          value={customerFilter}
          onChange={(e) => {
            setCustomerFilter(e.target.value)
            setCurrentPage(1)
          }}
          aria-label="Filter by customer"
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
        >
          <option value="">All Customers</option>
          {customers.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <select
          value={sortBy}
          onChange={(e) => {
            setSortBy(e.target.value as SortKey)
            setCurrentPage(1)
          }}
          aria-label="Sort delivery challans"
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
        >
          <option value="date_desc">Date (Newest First)</option>
          <option value="date_asc">Date (Oldest First)</option>
          <option value="no_desc">DC No. (High to Low)</option>
          <option value="no_asc">DC No. (Low to High)</option>
        </select>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-4 flex items-center justify-between gap-4"
        >
          <p className="text-sm text-red-700">{error}</p>
          <button
            type="button"
            onClick={() => void fetchData()}
            className="rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-600">Loading delivery challans...</div>
        ) : paginated.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <p className="text-sm text-slate-600">
              {challans.length === 0
                ? 'No delivery challans created yet.'
                : 'No delivery challans match your search filters.'}
            </p>
            {challans.length === 0 && (
              <Link
                to="/admin/delivery-challans/new"
                className="inline-flex items-center text-sm font-medium text-[#1f348d] hover:underline"
              >
                Create your first Delivery Challan →
              </Link>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">DC No.</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Recipient</th>
                  <th className="px-4 py-3">Your Ref</th>
                  <th className="px-4 py-3 text-center">Items</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {paginated.map((dc) => (
                  <tr key={dc.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Link
                        to={`/admin/delivery-challans/${dc.id}`}
                        className="font-semibold text-[#c11d1d] hover:underline"
                      >
                        {dc.challan_no}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      {formatDcDate(dc.challan_date)}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{dc.recipient_name}</p>
                      {dc.recipient_gstin && (
                        <p className="text-xs text-slate-500">GSTIN: {dc.recipient_gstin}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{dc.your_ref || '—'}</td>
                    <td className="px-4 py-3 text-center text-slate-700">
                      {itemCounts.get(dc.id) ?? 0}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <Link
                          to={`/admin/delivery-challans/${dc.id}`}
                          className="text-xs font-medium text-slate-700 hover:text-slate-900 underline"
                        >
                          View
                        </Link>
                        <Link
                          to={`/admin/delivery-challans/${dc.id}/edit`}
                          className="text-xs font-medium text-slate-700 hover:text-slate-900 underline"
                        >
                          Edit
                        </Link>
                        <Link
                          to={`/admin/delivery-challans/${dc.id}/pdf`}
                          className="text-xs font-medium text-[#1f348d] hover:underline"
                        >
                          PDF
                        </Link>
                        <Link
                          to={`/admin/repair-invoices/new?fromDc=${dc.id}`}
                          className="text-xs font-medium text-emerald-700 hover:underline"
                        >
                          Invoice
                        </Link>
                        <DeleteActionButton
                          recordLabel={`Delivery Challan #${dc.challan_no}`}
                          onClick={() => {
                            setDeleteError(null)
                            setDeleteTarget(dc)
                          }}
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {!loading && filtered.length > PAGE_SIZE && (
        <PaginationBar
          currentPage={safePage}
          totalItems={filtered.length}
          pageSize={PAGE_SIZE}
          onPageChange={setCurrentPage}
        />
      )}

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        recordName={deleteTarget ? `Delivery Challan #${deleteTarget.challan_no}` : ''}
        recordDetails={
          deleteTarget
            ? `Recipient: ${deleteTarget.recipient_name} · Date: ${formatDcDate(deleteTarget.challan_date)}`
            : null
        }
        error={deleteError}
        deleting={deleting}
        onCancel={() => {
          setDeleteTarget(null)
          setDeleteError(null)
        }}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  )
}
