import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import type { Customer } from '../../types/database'
import { CustomerFormModal } from '../../components/CustomerFormModal'
import { PaginationBar } from '../../components/PaginationBar'

const PAGE_SIZE = 25

export function CustomersPage() {
  const [customers, setCustomers] = useState<Customer[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [currentPage, setCurrentPage] = useState(1)
  const [modalOpen, setModalOpen] = useState(false)
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null)

  const fetchCustomers = useCallback(async () => {
    setLoading(true)
    setError(null)

    const { data, error: fetchError } = await supabase
      .from('customers')
      .select(
        'id, customer_code, name, contact_person, phone, email, address, state, pincode, gst_no, site_location'
      )
      .order('name', { ascending: true })

    if (fetchError) {
      setError(fetchError.message)
      setCustomers([])
    } else {
      setCustomers((data ?? []) as Customer[])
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
    setModalOpen(false)
    setEditingCustomer(null)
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
    </div>
  )
}
