import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { parseDgPmCheckSheet, type DgPmCheckSheetData } from '../../lib/dgPmCheckSheet'
import { parseAmcBreakdownFsr, type AmcBreakdownFsrData } from '../../lib/amcBreakdownFsr'
import { DgPmCheckSheetPrintableView } from '../../components/DgPmCheckSheetPrintableView'
import { AmcBreakdownFsrPrintableView } from '../../components/AmcBreakdownFsrPrintableView'
import type { CompanySettings, NonAmcVisitReport } from '../../types/database'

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
  const [breakdownFsr, setBreakdownFsr] = useState<AmcBreakdownFsrData | null>(null)
  const [company, setCompany] = useState<CompanySettings | null>(null)
  const [fsrNo, setFsrNo] = useState<string | null>(null)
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
    setCheckSheet(null)
    setBreakdownFsr(null)

    const [reportRes, companyRes] = await Promise.all([
      supabase
        .from('non_amc_visit_reports')
        .select('*')
        .eq('non_amc_visit_id', id)
        .maybeSingle(),
      supabase.from('company_settings').select('*').eq('id', 1).maybeSingle(),
    ])

    if (reportRes.error) {
      setError(reportRes.error.message || 'Failed to load FSR report.')
      setLoading(false)
      return
    }

    if (!reportRes.data) {
      setError('No FSR / Check Sheet found for this visit yet.')
      setLoading(false)
      return
    }

    const report = reportRes.data as NonAmcVisitReport
    setCompany((companyRes.data as CompanySettings | null) ?? null)
    setFsrNo(report.fsr_no)

    const parsedBreakdown = parseAmcBreakdownFsr(report.activities)
    if (parsedBreakdown) {
      setBreakdownFsr({
        ...parsedBreakdown,
        reportNumber: report.fsr_no || parsedBreakdown.reportNumber,
      })
      setLoading(false)
      return
    }

    const parsed = parseDgPmCheckSheet(report.activities)
    if (!parsed) {
      setError('This report does not contain a structured FSR Check Sheet.')
      setLoading(false)
      return
    }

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
        <p className="text-sm text-slate-600">Loading FSR / Check Sheet PDF...</p>
      </div>
    )
  }

  if (error || (!checkSheet && !breakdownFsr)) {
    return (
      <div className="space-y-4">
        <Link to={backTo} className="text-sm text-slate-600 hover:text-slate-900">
          ← Back to Visit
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
            ← Back to {breakdownFsr ? 'AMC Breakdown Visit' : 'Non-AMC Visit'}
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

      {breakdownFsr ? (
        <AmcBreakdownFsrPrintableView data={breakdownFsr} company={company} />
      ) : checkSheet ? (
        <DgPmCheckSheetPrintableView data={checkSheet} />
      ) : null}
    </div>
  )
}
