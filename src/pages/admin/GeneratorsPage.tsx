import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import type { GeneratorWithCustomer } from '../../types/database'
import { PaginationBar } from '../../components/PaginationBar'

const PAGE_SIZE = 25

export function GeneratorsPage() {
  const [generators, setGenerators] = useState<GeneratorWithCustomer[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [currentPage, setCurrentPage] = useState(1)

  const fetchGenerators = useCallback(async () => {
    setLoading(true)
    setError(null)

    const { data, error: fetchError } = await supabase
      .from('generators')
      .select(
        'id, customer_id, manufacturer, model, kva, serial_number, installation_date, customers(id, name, customer_code)'
      )
      .order('installation_date', { ascending: false })

    if (fetchError) {
      setError(fetchError.message)
      setGenerators([])
    } else {
      const normalized = (data ?? []).map((row) => {
        const rawCustomer = (row as Record<string, unknown>).customers
        const customerObj = Array.isArray(rawCustomer) ? rawCustomer[0] ?? null : rawCustomer ?? null
        return {
          ...(row as Omit<GeneratorWithCustomer, 'customers'>),
          customers: customerObj as GeneratorWithCustomer['customers'],
        }
      })
      setGenerators(normalized)
    }

    setLoading(false)
  }, [])

  useEffect(() => {
    void fetchGenerators()
  }, [fetchGenerators])

  const filteredGenerators = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return generators
    return generators.filter((g) => {
      const fields = [
        g.customers?.name,
        g.customers?.customer_code,
        g.manufacturer,
        g.model,
        g.kva !== null && g.kva !== undefined ? String(g.kva) : null,
        g.serial_number,
        g.installation_date,
      ]
      return fields.some((f) => f && f.toLowerCase().includes(q))
    })
  }, [generators, search])

  const totalPages = Math.max(1, Math.ceil(filteredGenerators.length / PAGE_SIZE))
  const safePage = Math.min(currentPage, totalPages)
  const pagedGenerators = useMemo(
    () => filteredGenerators.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredGenerators, safePage]
  )

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold text-slate-900">Generators</h2>
        <p className="text-sm text-slate-600">All registered generators across customers</p>
      </div>

      <div>
        <input
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value)
            setCurrentPage(1)
          }}
          placeholder="Search by customer, manufacturer, model, kVA, or serial number..."
          className="w-full max-w-md rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
        />
      </div>

      {loading ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">Loading generators...</p>
        </div>
      ) : error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 flex items-center justify-between gap-4">
          <p className="text-sm text-red-700">Failed to load generators: {error}</p>
          <button
            type="button"
            onClick={() => void fetchGenerators()}
            className="rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : generators.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">
            No generators found. Add generators from a customer profile page.
          </p>
        </div>
      ) : filteredGenerators.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">No generators match "{search}".</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Manufacturer</th>
                <th className="px-4 py-3">Model</th>
                <th className="px-4 py-3">kVA</th>
                <th className="px-4 py-3">Serial Number</th>
                <th className="px-4 py-3">Installation Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {pagedGenerators.map((gen) => (
                <tr key={gen.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-medium text-slate-900">
                    {gen.customers ? (
                      <Link
                        to={`/admin/customers/${gen.customers.id}`}
                        className="text-slate-900 underline decoration-slate-300 hover:decoration-slate-900"
                      >
                        {gen.customers.name}
                      </Link>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-700">{gen.manufacturer || '—'}</td>
                  <td className="px-4 py-3 text-slate-700">{gen.model || '—'}</td>
                  <td className="px-4 py-3 text-slate-700">
                    {gen.kva !== null && gen.kva !== undefined ? gen.kva : '—'}
                  </td>
                  <td className="px-4 py-3 text-slate-700">{gen.serial_number || '—'}</td>
                  <td className="px-4 py-3 text-slate-700">{gen.installation_date || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!loading && !error && filteredGenerators.length > 0 && (
        <PaginationBar
          currentPage={safePage}
          totalItems={filteredGenerators.length}
          pageSize={PAGE_SIZE}
          onPageChange={setCurrentPage}
          itemLabel="generators"
        />
      )}
    </div>
  )
}
