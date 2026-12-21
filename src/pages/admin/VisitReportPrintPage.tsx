import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { parseDgPmCheckSheet, type DgPmCheckSheetData } from '../../lib/dgPmCheckSheet'
import { DgPmCheckSheetPrintableView } from '../../components/DgPmCheckSheetPrintableView'
import type { VisitReport } from '../../types/database'

export function VisitReportPrintPage() {
  const { id } = useParams<{ id: string }>()
  const location = useLocation()
  const isWorkerRoute = location.pathname.startsWith('/worker/')
  const backTo = id
    ? isWorkerRoute
      ? `/worker/visits/${id}`
      : `/admin/visits/${id}`
    : isWorkerRoute
      ? '/worker/visits'
      : '/admin/visits'

  const [checkSheet, setCheckSheet] = useState<DgPmCheckSheetData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadReport = useCallback(async () => {
    if (!id) {
      setError('Invalid visit ID.')
      setLoading(false)
      return
    }

    setLoading(true)
    setError(null)

    const { data, error: fetchError } = await supabase
      .from('visit_reports')
      .select('*')
      .eq('visit_id', id)
      .maybeSingle()

    if (fetchError) {
      setError(fetchError.message || 'Failed to load visit report.')
      setLoading(false)
      return
    }

    if (!data) {
      setError('No visit report found for this visit.')
      setLoading(false)
      return
    }

    const report = data as VisitReport
    const parsed = parseDgPmCheckSheet(report.activities)
    if (!parsed) {
      setError('This visit report uses a legacy text format without a DG PM Check Sheet.')
      setLoading(false)
      return
    }

    setCheckSheet(parsed)
    setLoading(false)
  }, [id])

  useEffect(() => {
    void loadReport()
  }, [loadReport])

  if (loading) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
        <p className="text-sm text-slate-600">Loading DG Preventive Maintenance Check Sheet...</p>
      </div>
    )
  }

  if (error || !checkSheet) {
    return (
      <div className="space-y-4">
        <Link to={backTo} className="text-sm text-slate-600 hover:text-slate-900">
          ← Back to Visit Details
        </Link>
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error || 'Check sheet not available.'}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="no-print mx-auto max-w-[210mm] flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3">
        <Link to={backTo} className="text-sm font-medium text-slate-700 hover:text-slate-900">
          ← Back to Visit Details
        </Link>
        <button
          type="button"
          onClick={() => window.print()}
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 cursor-pointer"
        >
          Print / Save as PDF
        </button>
      </div>

      <DgPmCheckSheetPrintableView data={checkSheet} />
    </div>
  )
}
