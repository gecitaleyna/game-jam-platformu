import type { TieRule } from '@/generated/prisma/enums'

export type Criterion = { id: string; label: string; min: number; max: number; weight: number; position: number }
export type Entry = { gameId: string; votes: number; reviews: { criterionId: string; value: number }[][] }
export type Ranked = { gameId: string; score: number; rank: number; votes: number; judges: number; byCriterion: Record<string, number> }

const round = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100
const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0)

/** Farklı aralıklar karşılaştırılabilsin diye her puan önce 0-100'e çevrilir: 1-10 aralığında 1 → 0, 10 → 100. */
export const normalize = (value: number, c: { min: number; max: number }) => ((value - c.min) / (c.max - c.min)) * 100

/** Bir değerlendirmenin ağırlıklı puanı. */
export const reviewScore = (scores: { criterionId: string; value: number }[], criteria: Criterion[]) => {
  const total = criteria.reduce((n, c) => n + c.weight, 0)
  return round(criteria.reduce((sum, c) => sum + normalize(scores.find((s) => s.criterionId === c.id)?.value ?? c.min, c) * c.weight, 0) / total)
}

/**
 * Nihai puan, jürilerin ağırlıklı puanlarının ortalamasıdır. Eşitlikte seçilen kural uygulanır;
 * kural da ayıramazsa derece paylaşılır ve sıradaki derece atlanır (1, 1, 3).
 */
export function rank(entries: Entry[], criteria: Criterion[], rule: TieRule): Ranked[] {
  const order = [...criteria].sort((a, b) => b.weight - a.weight || a.position - b.position)
  const rows = entries.map((e) => ({
    gameId: e.gameId, votes: e.votes, judges: e.reviews.length, rank: 0,
    score: round(mean(e.reviews.map((r) => reviewScore(r, criteria)))),
    byCriterion: Object.fromEntries(criteria.map((c) => [c.id, round(mean(e.reviews.map((r) => normalize(r.find((s) => s.criterionId === c.id)?.value ?? c.min, c))))])),
  }))
  const compare = (a: Ranked, b: Ranked) => {
    if (a.score !== b.score) return b.score - a.score
    if (rule === 'VOTES') return b.votes - a.votes
    if (rule === 'CRITERIA') for (const c of order) if (a.byCriterion[c.id] !== b.byCriterion[c.id]) return b.byCriterion[c.id]! - a.byCriterion[c.id]!
    return 0
  }
  rows.sort((a, b) => compare(a, b) || a.gameId.localeCompare(b.gameId))
  rows.forEach((r, i) => (r.rank = i && compare(rows[i - 1]!, r) === 0 ? rows[i - 1]!.rank : i + 1))
  return rows
}

export type AwardRule = { id: string; kind: 'RANK' | 'CRITERION' | 'PUBLIC' | 'MANUAL'; place: number | null; criterionId: string | null; gameId: string | null }
const best = (rows: Ranked[], value: (r: Ranked) => number) => {
  const top = Math.max(0, ...rows.map(value))
  return top > 0 ? rows.filter((r) => value(r) === top).map((r) => r.gameId) : []
}
export function winnersOf(a: AwardRule, rows: Ranked[]): string[] {
  if (a.kind === 'RANK') return rows.filter((r) => r.rank === a.place).map((r) => r.gameId)
  if (a.kind === 'PUBLIC') return best(rows, (r) => r.votes)
  if (a.kind === 'CRITERION') return best(rows, (r) => r.byCriterion[a.criterionId!] ?? 0)
  return rows.some((r) => r.gameId === a.gameId) ? [a.gameId!] : []
}
