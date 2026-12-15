import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { formatINR } from '../lib/currency'
import { deleteMaterialSafely } from '../lib/safeDelete'
import { useToast } from '../context/ToastContext'
import type { Material } from '../types/database'
import { ConfirmDeleteModal } from './ConfirmDeleteModal'
import { DeleteActionButton } from './DeleteActionButton'

interface MaterialFormState {
  name: string
  description: string
  unit: string
  default_price: string
  is_active: boolean
}

const EMPTY_MATERIAL_FORM: MaterialFormState = {
  name: '',
  description: '',
  unit: 'nos',
  default_price: '0',
  is_active: true,
}

interface MaterialsCatalogSectionProps {
  embedded?: boolean
}

export function MaterialsCatalogSection({ embedded = false }: MaterialsCatalogSectionProps) {
  const { showToast } = useToast()

  const [materials, setMaterials] = useState<Material[]>([])
  const [usedMaterialCounts, setUsedMaterialCounts] = useState<Map<string, number>>(new Map())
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
      supabase
        .from('materials')
        .select('id, name, description, unit, default_price, is_active')
        .order('name', { ascending: true }),
      supabase.from('invoice_items').select('material_id').not('material_id', 'is', null),
    ])

    if (matRes.error) {
      setLoadError(matRes.error.message)
      setMaterials([])
      setLoading(false)
      return
    }

    setMaterials((matRes.data ?? []) as Material[])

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

  const filteredMaterials = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return materials
    return materials.filter((m) =>
      [m.name, m.description, m.unit].some((f) => f && f.toLowerCase().includes(q))
    )
  }, [materials, search])

  function handleOpenAdd() {
    setEditingMaterial(null)
    setForm(EMPTY_MATERIAL_FORM)
    setFormError(null)
    setFormOpen(true)
  }

  function handleOpenEdit(material: Material) {
    setEditingMaterial(material)
    setForm({
      name: material.name,
      description: material.description ?? '',
      unit: material.unit || 'nos',
      default_price: String(material.default_price ?? 0),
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
    const unit = form.unit.trim() || 'nos'
    const price = Number(form.default_price)

    if (!name) {
      setFormError('Material name is required.')
      return
    }
    if (form.default_price.trim() === '' || Number.isNaN(price) || price < 0) {
      setFormError('Default unit price must be 0 or greater.')
      return
    }

    const payload = {
      name,
      description: form.description.trim() || null,
      unit,
      default_price: price,
      is_active: form.is_active,
    }

    setSaving(true)

    const { error } = editingMaterial
      ? await supabase.from('materials').update(payload).eq('id', editingMaterial.id)
      : await supabase.from('materials').insert(payload)

    setSaving(false)

    if (error) {
      setFormError(error.message || 'Failed to save material.')
      return
    }

    showToast(
      editingMaterial ? `Material "${name}" updated.` : `Material "${name}" added to catalog.`,
      'success'
    )
    setFormOpen(false)
    setEditingMaterial(null)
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
                Manage reusable spare parts and consumables available for quick selection on repair
                invoices
              </p>
            </>
          ) : (
            <>
              <h2 className="text-xl font-semibold text-slate-900">Materials &amp; Spare Parts</h2>
              <p className="text-sm text-slate-600">
                Manage reusable spare parts and consumables available for quick selection on repair
                invoices.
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
                Material Name <span className="text-red-600">*</span>
              </label>
              <input
                id="mat_name"
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                disabled={saving}
                placeholder="e.g. Fuel Filter Element"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="mat_unit" className="block text-xs font-medium text-slate-700 mb-1">
                Unit
              </label>
              <input
                id="mat_unit"
                type="text"
                value={form.unit}
                onChange={(e) => setForm((p) => ({ ...p, unit: e.target.value }))}
                disabled={saving}
                placeholder="nos"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-3">
              <label htmlFor="mat_price" className="block text-xs font-medium text-slate-700 mb-1">
                Default Price (INR)
              </label>
              <input
                id="mat_price"
                type="number"
                step="any"
                min="0"
                value={form.default_price}
                onChange={(e) => setForm((p) => ({ ...p, default_price: e.target.value }))}
                disabled={saving}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
              />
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
                Description / Part No (Optional)
              </label>
              <input
                id="mat_desc"
                type="text"
                value={form.description}
                onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                disabled={saving}
                placeholder="OEM part code or compatibility notes..."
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
            placeholder="Search by material name, description, or unit..."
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
                <th className="px-4 py-2.5">Material</th>
                <th className="px-4 py-2.5">Unit</th>
                <th className="px-4 py-2.5 text-right">Default Price</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredMaterials.map((mat) => {
                const usageCount = usedMaterialCounts.get(mat.id) ?? 0
                const restrictedReason =
                  usageCount > 0
                    ? `Cannot delete "${mat.name}" because it is referenced in ${usageCount} repair invoice ${usageCount === 1 ? 'item' : 'items'}. Deactivate it instead.`
                    : null

                return (
                  <tr key={mat.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-slate-900">{mat.name}</div>
                      {mat.description && (
                        <div className="text-xs text-slate-500">{mat.description}</div>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-slate-700 whitespace-nowrap">{mat.unit}</td>
                    <td className="px-4 py-2.5 text-right font-medium text-slate-900 whitespace-nowrap">
                      ₹ {formatINR(mat.default_price)}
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
            ? `${deleteTarget.name} (${deleteTarget.unit} · ₹ ${formatINR(deleteTarget.default_price)})`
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
