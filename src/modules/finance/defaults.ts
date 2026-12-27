import type { BudgetKind } from '@/generated/prisma/enums'

/** Yeni etkinliğin başlangıç listeleri; organizatör değiştirir. */
export const DEFAULT_TIERS = ['Ana sponsor', 'Altın sponsor', 'Destekçi']
export const DEFAULT_CATEGORIES: { kind: BudgetKind; name: string }[] = [
  { kind: 'INCOME', name: 'Üniversite desteği' }, { kind: 'INCOME', name: 'Diğer gelir' },
  { kind: 'EXPENSE', name: 'Ulaşım ve konaklama' }, { kind: 'EXPENSE', name: 'Ekipman ve kiralama' }, { kind: 'EXPENSE', name: 'Baskı ve tanıtım' }, { kind: 'EXPENSE', name: 'Ödüller' }, { kind: 'EXPENSE', name: 'Diğer gider' },
]
