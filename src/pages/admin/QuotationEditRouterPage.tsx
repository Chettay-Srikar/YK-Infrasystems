import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { getQuotationType } from '../../lib/normalQuotation'
import type { Quotation, QuotationType } from '../../types/database'
import { QuotationFormPage } from './QuotationFormPage'
import { NormalQuotationFormPage } from './NormalQuotationFormPage'

/**
 * Dispatches `/admin/quotations/:id/edit` to either NormalQuotationFormPage
 * or the existing AMC QuotationFormPage based on the stored quotation type.
 */
export function QuotationEditRouterPage() {
  const { id } = useParams<{ id: string }>()
  const [resolvedType, setResolvedType] = useState<QuotationType | null>(null)

  useEffect(() => {
    let cancelled = false
    async function detectType() {
      if (!id) {
        setResolvedType('amc')
        return
      }
      const { data } = await supabase
        .from('quotations')
        .select('id, quotation_no, quotation_type, snapshot')
        .eq('id', id)
        .maybeSingle()
      if (cancelled) return
      setResolvedType(getQuotationType((data as Quotation | null) ?? null))
    }
    void detectType()
    return () => {
      cancelled = true
    }
  }, [id])

  if (!resolvedType) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
        <p className="text-sm text-slate-600">Loading quotation editor...</p>
      </div>
    )
  }

  return resolvedType === 'normal' ? <NormalQuotationFormPage /> : <QuotationFormPage />
}
