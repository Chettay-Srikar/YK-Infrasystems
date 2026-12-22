import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { parseDgPmCheckSheet, type DgPmCheckSheetData } from '../../lib/dgPmCheckSheet'
import { DgPmCheckSheetPrintableView } from '../../components/DgPmCheckSheetPrintableView'
import type { NonAmcVisitReport } from '../../types/database'

export function NonAmcVisitReportPrintPage() {
  const { id } = useParams<{ id: string }>()
  const location = useLocation()
  const isWorkerRoute = location.pathname.startsWith('/worker/')
  const backTo = id
    ? isWorkerRoute
      ? `/worker/non-amc-visits/${id}`
      : `/admin/non-amc-visits/${id}`
    : isWorkerRoute
      ? '/worker'
      : '/admin/non-amc-visits'

  const [checkSheet, setCheckSheet] = useState<DgPmCheckSheetData | null>(null)
  const [fsrNo, setFsrNo] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadReport = useCallback(async () => {
    if (!id) {
      setError('Invalid Non-AMC visit ID.')
      setLoading(false)
      return
    }

    setLoading(true)
    setError(null)

    const { data, error: fetchErr } = await supabase
      .from('non_amc_visit_reports')
      .select('*')
      .eq('non_amc_visit_id', id)
      .maybeSingle()

    if (fetchErr) {
      setError(fetchErr.message || 'Failed to load Non-AMC FSR report.')
      setLoading(false)
      return
    }

    if (!data) {
      setError('No FSR / Check Sheet found for this Non-AMC visit yet.')
      setLoading(false)
      return
    }

    const report = data as NonAmcVisitReport
    const parsed = parseDgPmCheckSheet(report.activities)
    if (!parsed) {
      setError('This report does not contain a structured DG PM Check Sheet.')
      setLoading(false)
      return
    }

    setFsrNo(report.fsr_no)
    setCheckSheet({
      ...parsed,
      header: {
        ...parsed.header,
        reportNumber: report.fsr_no || parsed.header.reportNumber,
      },
    })
    setLoading(false)
  }, [id])

  useEffect(() => {
    void loadReport()
  }, [loadReport])

  if (loading) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
        <p className="text-sm text-slate-600">Loading Non-AMC FSR / Check Sheet PDF...</p>
      </div>
    )
  }

  if (error || !checkSheet) {
    return (
      <div className="space-y-4">
        <Link to={backTo} className="text-sm text-slate-600 hover:text-slate-900">
          ← Back to Non-AMC Visit
        </Link>
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error || 'FSR not available.'}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="no-print mx-auto max-w-[210mm] flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3">
        <div className="flex items-center gap-3">
          <Link to={backTo} className="text-sm font-medium text-slate-700 hover:text-slate-900">
            ← Back to Non-AMC Visit
          </Link>
          {fsrNo && (
            <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
              FSR: {fsrNo}
            </span>
          )}
        </div>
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
