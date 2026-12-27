import type { Cell, CellType } from '@/modules/report/schema'
import { lira, percent, points } from '../format'

/** Tablodaki yazılış. Olmayan değer sıfır gibi gösterilmez. */
export const cellText = (v: Cell, type: CellType) => {
  if (v === null) return '–'
  if (typeof v === 'string') return v
  return type === 'money' ? lira(v) : type === 'percent' ? percent(v) : type === 'hours' ? `${points(Math.round(v * 10) / 10)} sa` : points(v)
}
/** Grafikte ve kartlarda kuruş yazılmaz. */
export const shortText = (v: Cell, type: CellType) => (type === 'money' && typeof v === 'number' ? `${Math.round(v / 100).toLocaleString('tr-TR')} TL` : cellText(v, type))
