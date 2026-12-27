import type { Category, Outcome } from '@/generated/prisma/enums'

export type Candidate = {
  id: string
  category: Category
  classYear: number
  gpa: number
  submittedAt: Date
  previouslyRejected: boolean
  /** Her organizatörün ölçüt puanları (0-10) */
  reviews: { criterionId: string; value: number }[][]
}
export type Settings = { criteria: { id: string; weight: number }[]; priorityClasses: number[]; classBonus: number; rejectedBonus: number }
export type Scored = { id: string; category: Category; base: number; classBonus: number; rejectedBonus: number; total: number; reviewCount: number; rank: number }

const round = (n: number) => Math.round(n * 100) / 100

/** Bir organizatörün 0-100 arası ağırlıklı puanı. Ağırlıklar toplamı 100, ölçüt puanı en çok 10'dur. */
export const weighted = (scores: { criterionId: string; value: number }[], criteria: Settings['criteria']) =>
  criteria.reduce((sum, c) => sum + ((scores.find((s) => s.criterionId === c.id)?.value ?? 0) * c.weight) / 10, 0)

/**
 * Sıralama yalnızca girdilere bağlıdır: toplam puan, sonra ortalama, sonra erken başvuru, en son kimlik.
 * Bu yüzden aynı veriyle her zaman aynı liste çıkar. Sıra her kategoride 1'den başlar.
 */
export function rankCandidates(candidates: Candidate[], s: Settings): Scored[] {
  const rows = candidates.map((c) => {
    const base = c.reviews.length ? round(c.reviews.reduce((sum, r) => sum + weighted(r, s.criteria), 0) / c.reviews.length) : 0
    const classBonus = s.priorityClasses.includes(c.classYear) ? s.classBonus : 0
    const rejectedBonus = c.previouslyRejected ? s.rejectedBonus : 0
    return { c, row: { id: c.id, category: c.category, base, classBonus, rejectedBonus, total: round(base + classBonus + rejectedBonus), reviewCount: c.reviews.length, rank: 0 } }
  })
  rows.sort((a, b) => b.row.total - a.row.total || b.c.gpa - a.c.gpa || a.c.submittedAt.getTime() - b.c.submittedAt.getTime() || (a.c.id < b.c.id ? -1 : 1))
  const next: Record<Category, number> = { PROGRAMMER: 1, DESIGNER: 1 }
  return rows.map(({ row }) => ({ ...row, rank: next[row.category]++ }))
}

/** Elle yerleştirilenler yerinde kalır, kalan yerler puan sırasıyla dolar. */
export function allocate(ranked: Scored[], manual: Map<string, Outcome>, quota: Record<Category, number>, reserveQuota: number) {
  const left = {
    PROGRAMMER: { MAIN: quota.PROGRAMMER, RESERVE: reserveQuota },
    DESIGNER: { MAIN: quota.DESIGNER, RESERVE: reserveQuota },
  }
  for (const r of ranked) {
    const fixed = manual.get(r.id)
    if (fixed && fixed !== 'REJECTED') left[r.category][fixed]--
  }
  return ranked.flatMap((r): { row: Scored; outcome: Outcome }[] => {
    if (manual.has(r.id)) return []
    const free = left[r.category]
    const outcome = free.MAIN > 0 ? 'MAIN' : free.RESERVE > 0 ? 'RESERVE' : 'REJECTED'
    if (outcome !== 'REJECTED') free[outcome]--
    return [{ row: r, outcome }]
  })
}
