import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { formatTimestampIST } from '../../lib/date'
import type { AuditLogRecord, Profile } from '../../types/database'
import { PaginationBar } from '../../components/PaginationBar'

const PAGE_SIZE = 25

const AUDITED_TABLES = [
  { value: 'amc_contracts', label: 'AMC Contracts' },
  { value: 'visits', label: 'Visits' },
  { value: 'customers', label: 'Customers' },
  { value: 'generators', label: 'Generators' },
  { value: 'quotations', label: 'Quotations' },
  { value: 'repair_invoices', label: 'Repair Invoices' },
  { value: 'payments', label: 'Payments' },
  { value: 'profiles', label: 'Profiles / Workers' },
  { value: 'company_settings', label: 'Company Settings' },
] as const

const ACTIONS = ['INSERT', 'UPDATE', 'DELETE'] as const

const SENSITIVE_KEY_PATTERN = /(password|secret|token|api_key|service_role|auth_hash)/i

function formatTableLabel(tableName: string): string {
  const match = AUDITED_TABLES.find((t) => t.value === tableName)
  return match ? match.label : tableName
}

function getActionBadgeClass(action: string): string {
  const upper = action.toUpperCase()
  if (upper === 'INSERT') return 'border-emerald-200 bg-emerald-50 text-emerald-800'
  if (upper === 'UPDATE') return 'border-blue-200 bg-blue-50 text-blue-800'
  if (upper === 'DELETE') return 'border-red-200 bg-red-50 text-red-700'
  return 'border-slate-200 bg-slate-100 text-slate-700'
}

function getEntityLink(tableName: string, recordId: string | null): string | null {
  if (!recordId) return null
  switch (tableName) {
    case 'customers':
      return `/admin/customers/${recordId}`
    case 'amc_contracts':
      return `/admin/contracts/${recordId}`
    case 'visits':
      return `/admin/visits/${recordId}`
    case 'quotations':
      return `/admin/quotations/${recordId}`
    case 'repair_invoices':
      return `/admin/repair-invoices/${recordId}`
    case 'company_settings':
      return '/admin/settings'
    default:
      return null
  }
}

function summarizeRecord(row: AuditLogRecord): string {
  const src = row.new_data ?? row.old_data
  if (!src || typeof src !== 'object') return row.record_id ?? '—'

  const candidateKeys = [
    'contract_no',
    'quotation_no',
    'invoice_no',
    'name',
    'full_name',
    'company_name',
    'serial_number',
    'visit_no',
    'amount',
  ]
  for (const key of candidateKeys) {
    const val = src[key]
    if (val !== undefined && val !== null && String(val).trim().length > 0) {
      if (key === 'visit_no') return `Visit #${val}`
      if (key === 'amount') return `Amount: ₹ ${val}`
      return String(val)
    }
  }
  return row.record_id ? `${row.record_id.slice(0, 8)}…` : '—'
}

function formatCellValue(key: string, value: unknown): string {
  if (SENSITIVE_KEY_PATTERN.test(key)) return '[REDACTED]'
  if (value === null || value === undefined) return '—'
  if (key === 'snapshot' && typeof value === 'object') {
    return '[Quotation Snapshot JSON]'
  }
  if (typeof value === 'string') {
    return value.length > 220 ? `${value.slice(0, 220)}…` : value
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value)
  }
  try {
    const json = JSON.stringify(value)
    return json.length > 220 ? `${json.slice(0, 220)}…` : json
  } catch {
    return String(value)
  }
}

interface DiffRow {
  field: string
  oldVal: string
  newVal: string
  changed: boolean
}

function computeFieldDiffs(log: AuditLogRecord): DiffRow[] {
  const oldObj = log.old_data && typeof log.old_data === 'object' ? log.old_data : {}
  const newObj = log.new_data && typeof log.new_data === 'object' ? log.new_data : {}
  const keys = Array.from(new Set([...Object.keys(oldObj), ...Object.keys(newObj)])).sort()

  return keys.map((field) => {
    const rawOld = oldObj[field]
    const rawNew = newObj[field]
    const oldVal = formatCellValue(field, rawOld)
    const newVal = formatCellValue(field, rawNew)
    const changed = JSON.stringify(rawOld ?? null) !== JSON.stringify(rawNew ?? null)
    return { field, oldVal, newVal, changed }
  })
}

export function AuditLogsPage() {
  const [logs, setLogs] = useState<AuditLogRecord[]>([])
  const [totalCount, setTotalCount] = useState(0)
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Filters
  const [searchInput, setSearchInput] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [actorFilter, setActorFilter] = useState('')
  const [actionFilter, setActionFilter] = useState('')
  const [tableFilter, setTableFilter] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [currentPage, setCurrentPage] = useState(1)

  // Details modal
  const [selectedLog, setSelectedLog] = useState<AuditLogRecord | null>(null)
  const [onlyChangedFields, setOnlyChangedFields] = useState(true)

  // Debounce search input slightly to avoid firing on every keystroke
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim())
      setCurrentPage(1)
    }, 250)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  // Load profiles once for actor dropdown and actor name lookup
  useEffect(() => {
    let active = true
    supabase
      .from('profiles')
      .select('id, full_name, phone, role, is_active')
      .order('full_name', { ascending: true })
      .then(({ data }) => {
        if (active && data) {
          setProfiles(data as Profile[])
        }
      })
    return () => {
      active = false
    }
  }, [])

  const fetchLogs = useCallback(async () => {
    setLoading(true)
    setError(null)

    const from = (currentPage - 1) * PAGE_SIZE
    const to = from + PAGE_SIZE - 1

    let query = supabase
      .from('audit_logs')
      .select('id, table_name, record_id, action, old_data, new_data, changed_by, changed_at', {
        count: 'exact',
      })
      .order('changed_at', { ascending: false })
      .order('id', { ascending: false })

    if (tableFilter) {
      query = query.eq('table_name', tableFilter)
    }
    if (actionFilter) {
      query = query.eq('action', actionFilter)
    }
    if (actorFilter) {
      query = query.eq('changed_by', actorFilter)
    }
    if (dateFrom) {
      query = query.gte('changed_at', `${dateFrom}T00:00:00+05:30`)
    }
    if (dateTo) {
      query = query.lte('changed_at', `${dateTo}T23:59:59.999+05:30`)
    }
    if (debouncedSearch) {
      const sanitized = debouncedSearch.replace(/[,()]/g, '')
      if (sanitized.length > 0) {
        query = query.or(
          `record_id.ilike.%${sanitized}%,table_name.ilike.%${sanitized}%,action.ilike.%${sanitized}%`
        )
      }
    }

    const { data, count, error: fetchError } = await query.range(from, to)

    if (fetchError) {
      setError(
        fetchError.code === '42501'
          ? 'You do not have permission to read audit logs.'
          : fetchError.message || 'Failed to load audit logs.'
      )
      setLogs([])
      setTotalCount(0)
    } else {
      setLogs((data ?? []) as AuditLogRecord[])
      setTotalCount(count ?? 0)
    }

    setLoading(false)
  }, [currentPage, tableFilter, actionFilter, actorFilter, dateFrom, dateTo, debouncedSearch])

  useEffect(() => {
    void fetchLogs()
  }, [fetchLogs])

  const profileMap = useMemo(() => {
    const map = new Map<string, Profile>()
    for (const p of profiles) map.set(p.id, p)
    return map
  }, [profiles])

  const hasActiveFilters = Boolean(
    searchInput.trim() || actorFilter || actionFilter || tableFilter || dateFrom || dateTo
  )

  function resetFilters() {
    setSearchInput('')
    setDebouncedSearch('')
    setActorFilter('')
    setActionFilter('')
    setTableFilter('')
    setDateFrom('')
    setDateTo('')
    setCurrentPage(1)
  }

  const modalDiffs = useMemo(() => {
    if (!selectedLog) return []
    const all = computeFieldDiffs(selectedLog)
    if (onlyChangedFields && selectedLog.action.toUpperCase() === 'UPDATE') {
      return all.filter((d) => d.changed)
    }
    return all
  }, [selectedLog, onlyChangedFields])

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold text-slate-900">Audit Logs</h2>
        <p className="text-sm text-slate-600">
          Read-only trail of database-recorded changes across contracts, visits, billing, and
          settings
        </p>
      </div>

      {/* Filters */}
      <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <input
            type="search"
            aria-label="Search audit logs"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search record ID, table, or action..."
            className="lg:col-span-2 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
          />

          <select
            aria-label="Filter by entity"
            value={tableFilter}
            onChange={(e) => {
              setTableFilter(e.target.value)
              setCurrentPage(1)
            }}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
          >
            <option value="">All Entities</option>
            {AUDITED_TABLES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by action"
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value)
              setCurrentPage(1)
            }}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
          >
            <option value="">All Actions</option>
            {ACTIONS.map((act) => (
              <option key={act} value={act}>
                {act}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by actor"
            value={actorFilter}
            onChange={(e) => {
              setActorFilter(e.target.value)
              setCurrentPage(1)
            }}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
          >
            <option value="">All Actors</option>
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.full_name || p.phone || p.id.slice(0, 8)} ({p.role})
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <label htmlFor="audit_from">Date from (IST):</label>
            <input
              id="audit_from"
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value)
                setCurrentPage(1)
              }}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <label htmlFor="audit_to">to:</label>
            <input
              id="audit_to"
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value)
                setCurrentPage(1)
              }}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
            />
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="ml-auto text-xs font-medium text-slate-700 hover:text-slate-900 underline cursor-pointer"
            >
              Reset Filters
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">Loading audit logs...</p>
        </div>
      ) : error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 flex items-center justify-between gap-4">
          <p className="text-sm text-red-700">{error}</p>
          <button
            type="button"
            onClick={() => void fetchLogs()}
            className="rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : logs.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">
            {hasActiveFilters
              ? 'No audit log entries match the selected filters.'
              : 'No audit log entries recorded yet.'}
          </p>
        </div>
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Timestamp (IST)</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Entity</th>
                  <th className="px-4 py-3">Record</th>
                  <th className="px-4 py-3 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {logs.map((row) => {
                  const actor = row.changed_by ? profileMap.get(row.changed_by) : null
                  const entityLink = getEntityLink(row.table_name, row.record_id)
                  return (
                    <tr key={row.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-700">
                        {formatTimestampIST(row.changed_at)}
                      </td>
                      <td className="px-4 py-3 text-slate-800 whitespace-nowrap">
                        {actor ? (
                          <div>
                            <span className="font-medium">
                              {actor.full_name || actor.phone || 'User'}
                            </span>{' '}
                            <span className="text-xs text-slate-500 capitalize">({actor.role})</span>
                          </div>
                        ) : row.changed_by ? (
                          <span className="text-xs font-mono text-slate-500">
                            {row.changed_by.slice(0, 8)}…
                          </span>
                        ) : (
                          <span className="text-xs text-slate-500">System / Trigger</span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${getActionBadgeClass(row.action)}`}
                        >
                          {row.action}
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-slate-800 font-medium">
                        {formatTableLabel(row.table_name)}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {entityLink ? (
                          <Link
                            to={entityLink}
                            className="underline decoration-slate-300 hover:decoration-slate-900"
                          >
                            {summarizeRecord(row)}
                          </Link>
                        ) : (
                          <span>{summarizeRecord(row)}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedLog(row)
                            setOnlyChangedFields(row.action.toUpperCase() === 'UPDATE')
                          }}
                          className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <PaginationBar
            currentPage={currentPage}
            totalItems={totalCount}
            pageSize={PAGE_SIZE}
            onPageChange={setCurrentPage}
            itemLabel="audit entries"
          />
        </>
      )}

      {/* Read-Only Audit Entry Details Modal */}
      {selectedLog && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Audit log entry details"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-lg border border-slate-200 bg-white shadow-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-semibold text-slate-900">
                    Audit Entry #{selectedLog.id}
                  </h3>
                  <span
                    className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${getActionBadgeClass(selectedLog.action)}`}
                  >
                    {selectedLog.action}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  {formatTableLabel(selectedLog.table_name)} ·{' '}
                  {formatTimestampIST(selectedLog.changed_at)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="rounded-md border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 text-sm">
              <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 rounded-md border border-slate-200 bg-slate-50 p-3.5 text-xs">
                <div>
                  <dt className="uppercase tracking-wide text-slate-500 font-medium">Actor</dt>
                  <dd className="mt-1 text-slate-900 font-medium">
                    {selectedLog.changed_by
                      ? profileMap.get(selectedLog.changed_by)?.full_name ||
                        profileMap.get(selectedLog.changed_by)?.phone ||
                        selectedLog.changed_by
                      : 'System / Trigger'}
                  </dd>
                </div>
                <div>
                  <dt className="uppercase tracking-wide text-slate-500 font-medium">Table</dt>
                  <dd className="mt-1 font-mono text-slate-900">{selectedLog.table_name}</dd>
                </div>
                <div>
                  <dt className="uppercase tracking-wide text-slate-500 font-medium">Record ID</dt>
                  <dd className="mt-1 font-mono text-slate-900 break-all">
                    {selectedLog.record_id || '—'}
                  </dd>
                </div>
              </dl>

              {selectedLog.action.toUpperCase() === 'UPDATE' && (
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlyChangedFields}
                    onChange={(e) => setOnlyChangedFields(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  Show changed fields only
                </label>
              )}

              {modalDiffs.length === 0 ? (
                <p className="text-xs text-slate-500">No field differences recorded.</p>
              ) : (
                <div className="overflow-x-auto rounded-md border border-slate-200">
                  <table className="min-w-full divide-y divide-slate-200 text-xs">
                    <thead className="bg-slate-50 text-left uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-3 py-2">Field</th>
                        <th className="px-3 py-2">Previous Value</th>
                        <th className="px-3 py-2">New Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {modalDiffs.map((row) => (
                        <tr key={row.field} className={row.changed ? 'bg-amber-50/40' : ''}>
                          <td className="px-3 py-2 font-mono font-medium text-slate-800 whitespace-nowrap">
                            {row.field}
                          </td>
                          <td className="px-3 py-2 text-slate-600 break-words max-w-xs">
                            {row.oldVal}
                          </td>
                          <td className="px-3 py-2 text-slate-900 break-words max-w-xs">
                            {row.newVal}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="px-6 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
              {getEntityLink(selectedLog.table_name, selectedLog.record_id) ? (
                <Link
                  to={getEntityLink(selectedLog.table_name, selectedLog.record_id) as string}
                  className="text-xs font-medium text-slate-800 hover:text-slate-900 underline"
                >
                  Open Referenced Record →
                </Link>
              ) : (
                <span className="text-xs text-slate-400">Read-only audit record</span>
              )}
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="rounded-md bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
