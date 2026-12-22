import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { formatINR } from '../lib/currency'
import {
  emitInventoryUpdated,
  getStockStatusInfo,
  subscribeInventoryUpdated,
} from '../lib/inventoryAlerts'
import { parseInvoiceItemMeta } from '../lib/invoiceItemMeta'
import { deleteMaterialSafely } from '../lib/safeDelete'
import { useToast } from '../context/ToastContext'
import type { Material } from '../types/database'
import { ConfirmDeleteModal } from './ConfirmDeleteModal'
import { DeleteActionButton } from './DeleteActionButton'

interface MaterialFormState {
  name: string
  part_no: string
  hsn: string
  stock_quantity: string
  default_price: string
  description: string
  is_active: boolean
}

const EMPTY_MATERIAL_FORM: MaterialFormState = {
  name: '',
  part_no: '',
  hsn: '',
  stock_quantity: '0',
  default_price: '0',
  description: '',
  is_active: true,
}

interface MaterialsCatalogSectionProps {
  embedded?: boolean
}

function resolveMaterialFields(mat: Material) {
  const meta = parseInvoiceItemMeta({
    part_no: mat.part_no,
    hsn: mat.hsn,
    description: mat.description,
  })
  const stockQty = Number(mat.stock_quantity ?? 0)
  const unitPrice = Number(mat.default_price ?? 0)
  const totalAmount = Math.round(stockQty * unitPrice * 100) / 100
  return {
    partNo: meta.partNo,
    hsn: meta.hsn,
    notes: meta.notes,
    stockQty: Number.isFinite(stockQty) ? stockQty : 0,
    unitPrice: Number.isFinite(unitPrice) ? unitPrice : 0,
    totalAmount: Number.isFinite(totalAmount) ? totalAmount : 0,
  }
}

export function MaterialsCatalogSection({ embedded = false }: MaterialsCatalogSectionProps) {
  const { showToast } = useToast()

  const [materials, setMaterials] = useState<Material[]>([])
  const [usedMaterialCounts, setUsedMaterialCounts] = useState<Map<string, number>>(new Map())
  const [schemaMissingStockColumn, setSchemaMissingStockColumn] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [search, setSearch] = useState('')

  const [formOpen, setFormOpen] = useState(false)
  const [editingMaterial, setEditingMaterial] = useState<Material | null>(null)
  const [form, setForm] = useState<MaterialFormState>(EMPTY_MATERIAL_FORM)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const [deleteTarget, setDeleteTarget] = useState<Material | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)

  const fetchMaterials = useCallback(async () => {
    setLoading(true)
    setLoadError(null)

    const [matRes, itemsRes] = await Promise.all([
      supabase.from('materials').select('*').order('name', { ascending: true }),
      supabase.from('invoice_items').select('material_id').not('material_id', 'is', null),
    ])

    if (matRes.error) {
      setLoadError(matRes.error.message)
      setMaterials([])
      setLoading(false)
      return
    }

    const loadedMaterials = (matRes.data ?? []) as Material[]
    setMaterials(loadedMaterials)

    // Detect if the `stock_quantity` migration has not yet been applied in Supabase
    const missingStockCol =
      loadedMaterials.length > 0 &&
      loadedMaterials.every((m) => !Object.prototype.hasOwnProperty.call(m, 'stock_quantity'))
    setSchemaMissingStockColumn(missingStockCol)

    const counts = new Map<string, number>()
    if (!itemsRes.error && itemsRes.data) {
      for (const row of itemsRes.data as { material_id: string | null }[]) {
        if (!row.material_id) continue
        counts.set(row.material_id, (counts.get(row.material_id) ?? 0) + 1)
      }
    }
    setUsedMaterialCounts(counts)
    setLoading(false)
  }, [])

  useEffect(() => {
    void fetchMaterials()
  }, [fetchMaterials])

  useEffect(() => {
    return subscribeInventoryUpdated(() => {
      void fetchMaterials()
    })
  }, [fetchMaterials])

  const filteredMaterials = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return materials
    return materials.filter((m) => {
      const f = resolveMaterialFields(m)
      return [m.name, f.partNo, f.hsn, f.notes, m.description, m.unit].some(
        (val) => val && val.toLowerCase().includes(q)
      )
    })
  }, [materials, search])

  const liveFormTotalAmount = useMemo(() => {
    const qty = Number(form.stock_quantity)
    const price = Number(form.default_price)
    if (Number.isNaN(qty) || qty < 0 || Number.isNaN(price) || price < 0) return 0
    return Math.round(qty * price * 100) / 100
  }, [form.stock_quantity, form.default_price])

  function handleOpenAdd() {
    setEditingMaterial(null)
    setForm(EMPTY_MATERIAL_FORM)
    setFormError(null)
    setFormOpen(true)
  }

  function handleOpenEdit(material: Material) {
    const resolved = resolveMaterialFields(material)
    setEditingMaterial(material)
    setForm({
      name: material.name,
      part_no: resolved.partNo,
      hsn: resolved.hsn,
      stock_quantity: String(resolved.stockQty),
      default_price: String(resolved.unitPrice),
      description: resolved.notes,
      is_active: material.is_active,
    })
    setFormError(null)
    setFormOpen(true)
  }

  async function handleSaveMaterial(e: FormEvent) {
    e.preventDefault()
    if (saving) return
    setFormError(null)

    const name = form.name.trim()
    const stockQty = Number(form.stock_quantity)
    const price = Number(form.default_price)

    if (!name) {
      setFormError('Item Name is required.')
      return
    }
    if (form.stock_quantity.trim() === '' || Number.isNaN(stockQty) || stockQty < 0) {
      setFormError('Available Quantity (Inventory Stock) must be 0 or greater.')
      return
    }
    if (form.default_price.trim() === '' || Number.isNaN(price) || price < 0) {
      setFormError('Unit Price (INR) must be 0 or greater.')
      return
    }

    const cleanPartNo = form.part_no.trim() || null
    const cleanHsn = form.hsn.trim() || null
    const cleanNotes = form.description.trim() || null

    const fullPayload = {
      name,
      part_no: cleanPartNo,
      hsn: cleanHsn,
      stock_quantity: stockQty,
      default_price: price,
      description: cleanNotes,
      unit: editingMaterial?.unit || 'nos',
      is_active: form.is_active,
    }

    setSaving(true)

    const res = editingMaterial
      ? await supabase.from('materials').update(fullPayload).eq('id', editingMaterial.id)
      : await supabase.from('materials').insert(fullPayload)

    setSaving(false)

    if (res.error) {
      if (
        res.error.code === 'PGRST204' ||
        /part_no|hsn|stock_quantity/i.test(res.error.message ?? '')
      ) {
        setSchemaMissingStockColumn(true)
        setFormError(
          'Database migration required: the `stock_quantity`, `part_no`, and `hsn` columns do not exist on `public.materials` yet. Please run `supabase/migrations/20261220_inventory_stock_and_approval_deduction.sql` in your Supabase SQL Editor, then retry.'
        )
        return
      }
      setFormError(res.error.message || 'Failed to save material.')
      return
    }

    showToast(
      editingMaterial ? `Material "${name}" updated.` : `Material "${name}" added to catalog.`,
      'success'
    )
    setFormOpen(false)
    setEditingMaterial(null)
    emitInventoryUpdated()
    void fetchMaterials()
  }

  async function handleToggleActive(material: Material) {
    const nextActive = !material.is_active
    const { error } = await supabase
      .from('materials')
      .update({ is_active: nextActive })
      .eq('id', material.id)

    if (error) {
      showToast(error.message || 'Failed to update material status.', 'error')
      return
    }

    showToast(
      `Material "${material.name}" ${nextActive ? 'activated' : 'deactivated'}.`,
      'success'
    )
    emitInventoryUpdated()
    void fetchMaterials()
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || deleting) return
    setDeleting(true)
    setDeleteError(null)

    const result = await deleteMaterialSafely(deleteTarget.id, deleteTarget.name)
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
    emitInventoryUpdated()
    void fetchMaterials()
  }

  const deleteTargetUsage = deleteTarget ? usedMaterialCounts.get(deleteTarget.id) ?? 0 : 0
  const deleteTargetRestriction =
    deleteTarget && deleteTargetUsage > 0
      ? `Cannot delete material "${deleteTarget.name}" because it is referenced in ${deleteTargetUsage} repair invoice line ${deleteTargetUsage === 1 ? 'item' : 'items'}. Deactivate it instead to preserve invoice history.`
      : null

  return (
    <section
      id="materials"
      className={
        embedded
          ? 'rounded-lg border border-slate-200 bg-white p-6 space-y-4'
          : 'space-y-4'
      }
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          {embedded ? (
            <>
              <h3 className="text-base font-semibold text-slate-900">
                Materials &amp; Spare Parts Catalog
              </h3>
              <p className="text-xs text-slate-500">
                Manage reusable spare parts, inventory stock quantities, and unit prices for repair
                invoices and quotations.
              </p>
            </>
          ) : (
            <>
              <h2 className="text-xl font-semibold text-slate-900">Materials &amp; Spare Parts</h2>
              <p className="text-sm text-slate-600">
                Manage spare parts inventory stock, Part No., HSN, and unit prices. Stock is
                deducted automatically upon final invoice or quotation approval.
              </p>
            </>
          )}
        </div>
        <button
          type="button"
          onClick={() => {
            if (formOpen && !editingMaterial) {
              setFormOpen(false)
            } else {
              handleOpenAdd()
            }
          }}
          className={
            embedded
              ? 'rounded-md bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer self-start sm:self-auto'
              : 'rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 cursor-pointer self-start sm:self-auto'
          }
        >
          {formOpen && !editingMaterial ? 'Cancel' : '+ Add Material'}
        </button>
      </div>

      {schemaMissingStockColumn && (
        <div
          role="alert"
          className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950"
        >
          <strong>Database Migration Required:</strong> The{' '}
          <code className="font-mono">stock_quantity</code>,{' '}
          <code className="font-mono">part_no</code>, and <code className="font-mono">hsn</code>{' '}
          columns are not yet present on <code className="font-mono">public.materials</code> in
          Supabase. Run{' '}
          <code className="font-mono">
            supabase/migrations/20261220_inventory_stock_and_approval_deduction.sql
          </code>{' '}
          in your Supabase SQL Editor so Available Stock, Total Amount, and approval-time stock
          deduction persist properly.
        </div>
      )}

      {formOpen && (
        <form
          onSubmit={handleSaveMaterial}
          className="rounded-md border border-slate-200 bg-slate-50 p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-slate-900">
              {editingMaterial ? `Edit Material: ${editingMaterial.name}` : 'New Material Item'}
            </h4>
            <button
              type="button"
              onClick={() => {
                setFormOpen(false)
                setEditingMaterial(null)
              }}
              className="text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              Close
            </button>
          </div>

          {formError && (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
            >
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-5">
              <label htmlFor="mat_name" className="block text-xs font-medium text-slate-700 mb-1">
                Item Name <span className="text-red-600">*</span>
              </label>
              <input
                id="mat_name"
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                disabled={saving}
                placeholder="e.g. Air Filter"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-4">
              <label htmlFor="mat_part_no" className="block text-xs font-medium text-slate-700 mb-1">
                Part No.
              </label>
              <input
                id="mat_part_no"
                type="text"
                value={form.part_no}
                onChange={(e) => setForm((p) => ({ ...p, part_no: e.target.value }))}
                disabled={saving}
                placeholder="e.g. 00611571H1"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-3">
              <label htmlFor="mat_hsn" className="block text-xs font-medium text-slate-700 mb-1">
                HSN
              </label>
              <input
                id="mat_hsn"
                type="text"
                value={form.hsn}
                onChange={(e) => setForm((p) => ({ ...p, hsn: e.target.value }))}
                disabled={saving}
                placeholder="e.g. 84219900"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-3">
              <label htmlFor="mat_stock_qty" className="block text-xs font-medium text-slate-700 mb-1">
                Available Quantity <span className="text-red-600">*</span>
              </label>
              <input
                id="mat_stock_qty"
                type="number"
                step="any"
                min="0"
                required
                value={form.stock_quantity}
                onChange={(e) => setForm((p) => ({ ...p, stock_quantity: e.target.value }))}
                disabled={saving}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-3">
              <label htmlFor="mat_price" className="block text-xs font-medium text-slate-700 mb-1">
                Unit Price (INR) <span className="text-red-600">*</span>
              </label>
              <input
                id="mat_price"
                type="number"
                step="any"
                min="0"
                required
                value={form.default_price}
                onChange={(e) => setForm((p) => ({ ...p, default_price: e.target.value }))}
                disabled={saving}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-4">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Total Amount (Stock × Unit Price)
              </label>
              <div
                data-testid="mat-form-total-amount"
                className="w-full rounded-md border border-slate-200 bg-slate-100 px-3 py-1.5 text-sm font-semibold text-slate-900"
              >
                ₹ {formatINR(liveFormTotalAmount)}
              </div>
            </div>

            <div className="sm:col-span-2 flex items-end pb-1.5">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={(e) => setForm((p) => ({ ...p, is_active: e.target.checked }))}
                  disabled={saving}
                  className="h-4 w-4 rounded border-slate-300"
                />
                Active
              </label>
            </div>

            <div className="sm:col-span-12">
              <label htmlFor="mat_desc" className="block text-xs font-medium text-slate-700 mb-1">
                Item Description (Optional)
              </label>
              <input
                id="mat_desc"
                type="text"
                value={form.description}
                onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                disabled={saving}
                placeholder="Additional specifications or generator compatibility notes..."
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setFormOpen(false)
                setEditingMaterial(null)
              }}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-md bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving...' : editingMaterial ? 'Update Material' : 'Save Material'}
            </button>
          </div>
        </form>
      )}

      {materials.length > 0 && (
        <div>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by item name, Part No., HSN, or description..."
            className="w-full max-w-md rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
          />
        </div>
      )}

      {loading ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">Loading materials catalog...</p>
        </div>
      ) : loadError ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 flex items-center justify-between gap-4">
          <p className="text-sm text-red-700">Failed to load materials: {loadError}</p>
          <button
            type="button"
            onClick={() => void fetchMaterials()}
            className="rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : materials.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">
            No materials in catalog yet. Click <strong>+ Add Material</strong> to add spare parts or
            consumables.
          </p>
        </div>
      ) : filteredMaterials.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">No materials match &ldquo;{search}&rdquo;.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Item Name</th>
                <th className="px-4 py-2.5">Part No.</th>
                <th className="px-4 py-2.5">HSN</th>
                <th className="px-4 py-2.5 text-right">Available Stock</th>
                <th className="px-4 py-2.5 text-right">Unit Price</th>
                <th className="px-4 py-2.5 text-right">Total Amount</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Indicator</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredMaterials.map((mat) => {
                const f = resolveMaterialFields(mat)
                const stockStatus = getStockStatusInfo(f.stockQty)
                const usageCount = usedMaterialCounts.get(mat.id) ?? 0
                const restrictedReason =
                  usageCount > 0
                    ? `Cannot delete "${mat.name}" because it is referenced in ${usageCount} repair invoice ${usageCount === 1 ? 'item' : 'items'}. Deactivate it instead.`
                    : null

                return (
                  <tr key={mat.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-slate-900">{mat.name}</div>
                      {f.notes && <div className="text-xs text-slate-500">{f.notes}</div>}
                    </td>
                    <td className="px-4 py-2.5 text-slate-700 whitespace-nowrap">
                      {f.partNo || '—'}
                    </td>
                    <td className="px-4 py-2.5 text-slate-700 whitespace-nowrap">
                      {f.hsn || '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      <span
                        data-testid={`material-stock-${mat.id}`}
                        title={stockStatus.tooltip}
                        className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-semibold ${stockStatus.stockBadgeClass}`}
                      >
                        {f.stockQty}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right font-medium text-slate-900 whitespace-nowrap">
                      ₹ {formatINR(f.unitPrice)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold text-slate-900 whitespace-nowrap">
                      ₹ {formatINR(f.totalAmount)}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium ${
                          mat.is_active
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            : 'border-slate-200 bg-slate-100 text-slate-600'
                        }`}
                      >
                        {mat.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <span
                        data-testid={`material-indicator-${mat.id}`}
                        data-stock-level={stockStatus.level}
                        title={stockStatus.tooltip}
                        className={`inline-flex items-center gap-2 text-xs font-semibold ${stockStatus.textClass}`}
                      >
                        <span
                          aria-hidden="true"
                          className={`inline-block h-2.5 w-2.5 rounded-full shrink-0 ${stockStatus.dotClass}`}
                        />
                        <span>{stockStatus.colorLabel}</span>
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap space-x-3">
                      <button
                        type="button"
                        onClick={() => handleOpenEdit(mat)}
                        className="text-slate-700 hover:text-slate-900 font-medium cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleActive(mat)}
                        className="text-slate-600 hover:text-slate-900 font-medium cursor-pointer"
                      >
                        {mat.is_active ? 'Deactivate' : 'Activate'}
                      </button>
                      <DeleteActionButton
                        recordLabel={mat.name}
                        restrictedReason={restrictedReason}
                        onClick={() => {
                          setDeleteError(null)
                          setDeleteTarget(mat)
                        }}
                      />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        recordName={deleteTarget ? deleteTarget.name : 'Material'}
        recordDetails={
          deleteTarget
            ? `${deleteTarget.name} (Stock: ${deleteTarget.stock_quantity ?? 0} · ₹ ${formatINR(deleteTarget.default_price)})`
            : null
        }
        restrictedReason={deleteTargetRestriction}
        error={deleteError}
        deleting={deleting}
        onCancel={() => {
          setDeleteTarget(null)
          setDeleteError(null)
        }}
        onConfirm={() => void handleConfirmDelete()}
      />
    </section>
  )
}
