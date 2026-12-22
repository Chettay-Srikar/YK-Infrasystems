import type { Material } from '../types/database'

export const INVENTORY_UPDATED_EVENT = 'yk:inventory-updated'
const INVENTORY_UPDATED_STORAGE_KEY = 'yk:inventory-updated-ts'

export type StockAlertLevel = 'low' | 'replenish' | 'available'

export interface StockStatusInfo {
  level: StockAlertLevel
  colorLabel: 'Red' | 'Orange' | 'Green'
  statusLabel: string
  tooltip: string
  alertMessage: string
  dotClass: string
  textClass: string
  stockBadgeClass: string
}

/**
 * Classifies inventory stock quantity using exact YK Infra Systems thresholds:
 * - 0–10  -> Red (Low Stock — Attention Required)
 * - 11–19 -> Orange (Replenishment Recommended)
 * - 20+   -> Green (Stock Available)
 */
export function getStockStatusInfo(stockQuantity: number | null | undefined): StockStatusInfo {
  const qty = Number(stockQuantity ?? 0)
  const safeQty = Number.isFinite(qty) ? qty : 0

  if (safeQty <= 10) {
    return {
      level: 'low',
      colorLabel: 'Red',
      statusLabel: 'Low Stock',
      tooltip: 'Low Stock — Attention Required (Stock is 10 or below)',
      alertMessage: 'Low Stock — Replenishment Required',
      dotClass: 'bg-red-500 ring-2 ring-red-200',
      textClass: 'text-red-700',
      stockBadgeClass: 'bg-red-50 text-red-700 border border-red-200',
    }
  }

  if (safeQty <= 19) {
    return {
      level: 'replenish',
      colorLabel: 'Orange',
      statusLabel: 'Replenishment Recommended',
      tooltip: 'Replenishment Recommended (Stock is between 11 and 19)',
      alertMessage: 'Replenishment Recommended',
      dotClass: 'bg-orange-500 ring-2 ring-orange-200',
      textClass: 'text-orange-700',
      stockBadgeClass: 'bg-orange-50 text-orange-800 border border-orange-200',
    }
  }

  return {
    level: 'available',
    colorLabel: 'Green',
    statusLabel: 'Stock Available',
    tooltip: 'Stock Available (Stock is 20 or above)',
    alertMessage: 'Stock Available',
    dotClass: 'bg-emerald-500 ring-2 ring-emerald-200',
    textClass: 'text-emerald-700',
    stockBadgeClass: 'bg-emerald-50 text-emerald-800 border border-emerald-200',
  }
}

export function isLowStockMaterial(
  material: Pick<Material, 'stock_quantity' | 'is_active'>
): boolean {
  if (material.is_active === false) return false
  const qty = Number(material.stock_quantity ?? 0)
  return Number.isFinite(qty) && qty <= 10
}

export function emitInventoryUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(INVENTORY_UPDATED_EVENT))
    try {
      window.localStorage.setItem(INVENTORY_UPDATED_STORAGE_KEY, String(Date.now()))
    } catch {
      // Ignore storage errors
    }
  }
}

export function subscribeInventoryUpdated(onUpdate: () => void): () => void {
  if (typeof window === 'undefined') return () => {}

  const handleCustom = () => onUpdate()
  const handleStorage = (e: StorageEvent) => {
    if (e.key === INVENTORY_UPDATED_STORAGE_KEY) {
      onUpdate()
    }
  }
  const handleVisibility = () => {
    if (document.visibilityState === 'visible') {
      onUpdate()
    }
  }

  window.addEventListener(INVENTORY_UPDATED_EVENT, handleCustom)
  window.addEventListener('storage', handleStorage)
  document.addEventListener('visibilitychange', handleVisibility)

  return () => {
    window.removeEventListener(INVENTORY_UPDATED_EVENT, handleCustom)
    window.removeEventListener('storage', handleStorage)
    document.removeEventListener('visibilitychange', handleVisibility)
  }
}
