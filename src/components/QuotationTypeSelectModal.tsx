interface QuotationTypeSelectModalProps {
  open: boolean
  onClose: () => void
  onSelectType: (type: 'amc' | 'normal') => void
}

export function QuotationTypeSelectModal({
  open,
  onClose,
  onSelectType,
}: QuotationTypeSelectModalProps) {
  if (!open) return null

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quotation-type-modal-title"
    >
      <div className="w-full max-w-xl rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h3 id="quotation-type-modal-title" className="text-lg font-semibold text-slate-900">
              Select Quotation Type
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Choose the type of quotation you want to create
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-sm font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
          >
            Close
          </button>
        </div>

        <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <button
            type="button"
            data-testid="select-amc-quotation-btn"
            onClick={() => onSelectType('amc')}
            className="group text-left rounded-lg border-2 border-slate-200 bg-white p-5 hover:border-slate-900 hover:bg-slate-50 transition-colors cursor-pointer flex flex-col justify-between gap-3"
          >
            <div>
              <span className="inline-block rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700 border border-indigo-200">
                AMC
              </span>
              <h4 className="mt-2.5 text-base font-semibold text-slate-900">AMC Quotation</h4>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Annual Maintenance Contract quotations with DG set details, AMC visit schedule,
                start/end dates, and contract renewal support.
              </p>
            </div>
            <span className="text-xs font-semibold text-slate-900 group-hover:underline">
              Continue to AMC Quotation →
            </span>
          </button>

          <button
            type="button"
            data-testid="select-normal-quotation-btn"
            onClick={() => onSelectType('normal')}
            className="group text-left rounded-lg border-2 border-slate-200 bg-white p-5 hover:border-[#2f6f5e] hover:bg-emerald-50/40 transition-colors cursor-pointer flex flex-col justify-between gap-3"
          >
            <div>
              <span className="inline-block rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-[#2f6f5e] border border-emerald-200">
                Normal
              </span>
              <h4 className="mt-2.5 text-base font-semibold text-slate-900">Normal Quotation</h4>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Spare parts, generator repairs, labour, materials, and general non-AMC service
                quotations with Part No., HSN, Qty, and GST breakdown.
              </p>
            </div>
            <span className="text-xs font-semibold text-[#2f6f5e] group-hover:underline">
              Continue to Normal Quotation →
            </span>
          </button>
        </div>

        <div className="flex justify-end border-t border-slate-200 px-6 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 bg-white px-4 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  )
}
