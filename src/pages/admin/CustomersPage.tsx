import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import type { Customer } from '../../types/database'
import { CustomerFormModal } from '../../components/CustomerFormModal'
import { PaginationBar } from '../../components/PaginationBar'
import { ConfirmDeleteModal } from '../../components/ConfirmDeleteModal'
import { DeleteActionButton } from '../../components/DeleteActionButton'
import { deleteCustomerSafely } from '../../lib/safeDelete'
import { useToast } from '../../context/ToastContext'

const PAGE_SIZE = 25

function compareCustomersByCode(a: Customer, b: Customer): number {
  const rawA = a.customer_code == null ? '' : String(a.customer_code).trim()
  const rawB = b.customer_code == null ? '' : String(b.customer_code).trim()

  if (!rawA && !rawB) return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
  if (!rawA) return 1
  if (!rawB) return -1

  const isNumA = /^\d+(\.\d+)?$/.test(rawA)
  const isNumB = /^\d+(\.\d+)?$/.test(rawB)

  if (isNumA && isNumB) {
    const diff = Number(rawA) - Number(rawB)
    if (diff !== 0) return diff
  } else if (isNumA !== isNumB) {
    return isNumA ? -1 : 1
  } else {
    const cmp = rawA.localeCompare(rawB, undefined, { numeric: true, sensitivity: 'base' })
    if (cmp !== 0) return cmp
  }

  return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
}

export function CustomersPage() {
  const { showToast } = useToast()
  const [customers, setCustomers] = useState<Customer[]>([])
  const [linkedCountsByCustomer, setLinkedCountsByCustomer] = useState<Map<string, string[]>>(
    new Map()
  )
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [currentPage, setCurrentPage] = useState(1)
  const [modalOpen, setModalOpen] = useState(false)
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null)

  const [deleteTarget, setDeleteTarget] = useState<Customer | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)

  const fetchCustomers = useCallback(async () => {
    setLoading(true)
    setError(null)

    const [custRes, genRes, contractRes, quoteRes, invRes, payRes] = await Promise.all([
      supabase
        .from('customers')
        .select(
          'id, customer_code, name, contact_person, phone, email, address, state, pincode, gst_no, site_location'
        )
        .order('name', { ascending: true }),
      supabase.from('generators').select('customer_id'),
      supabase.from('v_contracts').select('customer_id'),
      supabase.from('quotations').select('customer_id'),
      supabase.from('repair_invoices').select('customer_id'),
      supabase.from('payments').select('customer_id'),
    ])

    if (custRes.error) {
      setError(custRes.error.message)
      setCustomers([])
    } else {
      const sortedCustomers = ([...(custRes.data ?? [])] as Customer[]).sort(compareCustomersByCode)
      setCustomers(sortedCustomers)

      const countBy = (rows: unknown[] | null | undefined) => {
        const m = new Map<string, number>()
        for (const r of (rows ?? []) as { customer_id?: string | null }[]) {
          if (r.customer_id) m.set(r.customer_id, (m.get(r.customer_id) ?? 0) + 1)
        }
        return m
      }

      const gens = countBy(genRes.data)
      const contracts = countBy(contractRes.data)
      const quotes = countBy(quoteRes.data)
      const invs = countBy(invRes.data)
      const pays = countBy(payRes.data)

      const summaryMap = new Map<string, string[]>()
      for (const c of (custRes.data ?? []) as Customer[]) {
        const parts: string[] = []
        const g = gens.get(c.id) ?? 0
        const ct = contracts.get(c.id) ?? 0
        const qt = quotes.get(c.id) ?? 0
        const iv = invs.get(c.id) ?? 0
        const py = pays.get(c.id) ?? 0
        if (g > 0) parts.push(`${g} ${g === 1 ? 'generator' : 'generators'}`)
        if (ct > 0) parts.push(`${ct} AMC ${ct === 1 ? 'contract' : 'contracts'}`)
        if (qt > 0) parts.push(`${qt} ${qt === 1 ? 'quotation' : 'quotations'}`)
        if (iv > 0) parts.push(`${iv} repair ${iv === 1 ? 'invoice' : 'invoices'}`)
        if (py > 0) parts.push(`${py} ${py === 1 ? 'payment' : 'payments'}`)
        if (parts.length > 0) summaryMap.set(c.id, parts)
      }
      setLinkedCountsByCustomer(summaryMap)
    }

    setLoading(false)
  }, [])

  useEffect(() => {
    void fetchCustomers()
  }, [fetchCustomers])

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return customers
    return customers.filter((c) => {
      const fields = [
        c.customer_code,
        c.name,
        c.contact_person,
        c.phone,
        c.email,
        c.site_location,
        c.gst_no,
      ]
      return fields.some((f) => f && f.toLowerCase().includes(q))
    })
  }, [customers, search])

  const totalPages = Math.max(1, Math.ceil(filteredCustomers.length / PAGE_SIZE))
  const safePage = Math.min(currentPage, totalPages)
  const pagedCustomers = useMemo(
    () => filteredCustomers.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredCustomers, safePage]
  )

  function handleOpenAdd() {
    setEditingCustomer(null)
    setModalOpen(true)
  }

  function handleOpenEdit(customer: Customer) {
    setEditingCustomer(customer)
    setModalOpen(true)
  }

  function handleSaved() {
    const wasEdit = Boolean(editingCustomer)
    setModalOpen(false)
    setEditingCustomer(null)
    showToast(wasEdit ? 'Customer updated successfully.' : 'Customer created successfully.', 'success')
    void fetchCustomers()
  }

  function getCustomerRestriction(customer: Customer): string | null {
    const parts = linkedCountsByCustomer.get(customer.id)
    if (!parts || parts.length === 0) return null
    return `Cannot delete customer "${customer.name}" because dependent records exist (${parts.join(', ')}). Remove dependent records first to preserve historical and financial data.`
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || deleting) return
    setDeleting(true)
    setDeleteError(null)

    const result = await deleteCustomerSafely(deleteTarget.id, deleteTarget.name)
    setDeleting(false)

    if (!result.ok) {
      setDeleteError(result.message)
      if (!result.restricted) {
        showToast(result.message, 'error')
      }
      return
    }

    setDeleteTarget(null)
    showToast(result.message, 'success')
    void fetchCustomers()
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Customers</h2>
          <p className="text-sm text-slate-600">Manage customer accounts and site details</p>
        </div>
        <button
          type="button"
          onClick={handleOpenAdd}
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 cursor-pointer self-start sm:self-auto"
        >
          Add Customer
        </button>
      </div>

      <div>
        <input
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value)
            setCurrentPage(1)
          }}
          placeholder="Search by code, name, contact person, phone, email, GST, or site..."
          className="w-full max-w-md rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
        />
      </div>

      {loading ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">Loading customers...</p>
        </div>
      ) : error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 flex items-center justify-between gap-4">
          <p className="text-sm text-red-700">Failed to load customers: {error}</p>
          <button
            type="button"
            onClick={() => void fetchCustomers()}
            className="rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : customers.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">No customers found.</p>
          <button
            type="button"
            onClick={handleOpenAdd}
            className="mt-3 rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 cursor-pointer"
          >
            Add your first customer
          </button>
        </div>
      ) : filteredCustomers.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">No customers match "{search}".</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Contact Person</th>
                <th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3">Site Location</th>
                <th className="px-4 py-3">GST No</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {pagedCustomers.map((customer) => (
                <tr key={customer.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                    {customer.customer_code || '—'}
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-900">
                    <Link
                      to={`/admin/customers/${customer.id}`}
                      className="text-slate-900 underline decoration-slate-300 hover:decoration-slate-900"
                    >
                      {customer.name}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-slate-700">{customer.contact_person || '—'}</td>
                  <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                    {customer.phone || '—'}
                  </td>
                  <td className="px-4 py-3 text-slate-700">{customer.site_location || '—'}</td>
                  <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                    {customer.gst_no || '—'}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap space-x-3">
                    <Link
                      to={`/admin/customers/${customer.id}`}
                      className="text-slate-700 hover:text-slate-900 font-medium"
                    >
                      View
                    </Link>
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(customer)}
                      className="text-slate-700 hover:text-slate-900 font-medium cursor-pointer"
                    >
                      Edit
                    </button>
                    <DeleteActionButton
                      recordLabel={customer.name}
                      restrictedReason={getCustomerRestriction(customer)}
                      onClick={() => {
                        setDeleteError(null)
                        setDeleteTarget(customer)
                      }}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!loading && !error && filteredCustomers.length > 0 && (
        <PaginationBar
          currentPage={safePage}
          totalItems={filteredCustomers.length}
          pageSize={PAGE_SIZE}
          onPageChange={setCurrentPage}
          itemLabel="customers"
        />
      )}

      {modalOpen && (
        <CustomerFormModal
          customer={editingCustomer}
          onClose={() => {
            setModalOpen(false)
            setEditingCustomer(null)
          }}
          onSaved={handleSaved}
        />
      )}

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        recordName={deleteTarget ? deleteTarget.name : 'Customer'}
        recordDetails={
          deleteTarget
            ? [
                deleteTarget.customer_code ? `Code: ${deleteTarget.customer_code}` : null,
                deleteTarget.site_location ? `Site: ${deleteTarget.site_location}` : null,
              ]
                .filter(Boolean)
                .join(' · ') || null
            : null
        }
        restrictedReason={deleteTarget ? getCustomerRestriction(deleteTarget) : null}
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
