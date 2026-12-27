import { randomInt } from 'node:crypto'
import { AppError } from '@/server/errors'

export type Person = { userId: string; category: 'PROGRAMMER' | 'DESIGNER'; score: number | null; classYear: number | null; departmentId: string | null }
export type DrawSettings = { teamCount: number; teamProgrammers: number; teamDesigners: number }
type Pick = (max: number) => number

function shuffle<T>(items: readonly T[], pick: Pick) {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = pick(i + 1)
    ;[a[i], a[j]] = [a[j]!, a[i]!]
  }
  return a
}
const mean = (v: number[]) => v.reduce((n, x) => n + x, 0) / (v.length || 1)
const spreadOf = (v: number[]) => Math.sqrt(mean(v.map((x) => (x - mean(v)) ** 2))) || 1

/** Kişi yetmiyorsa eksik takım kurmak yerine hiç kurmaz ve neyin eksik olduğunu söyler. */
export function assertEnough(people: Person[], s: DrawSettings) {
  const lines = ([['PROGRAMMER', s.teamProgrammers, 'programcı'], ['DESIGNER', s.teamDesigners, 'tasarımcı']] as const).map(([key, per, label]) => {
    const have = people.filter((p) => p.category === key).length
    return { have, need: per * s.teamCount, max: per ? Math.floor(have / per) : Infinity, label }
  })
  const short = lines.filter((l) => l.have < l.need)
  if (!short.length) return
  const max = Math.min(...lines.map((l) => l.max))
  throw new AppError('CONFLICT', `${s.teamCount} takım için ${short.map((l) => `${l.need} ${l.label} gerekiyor, ${l.have} kişi var`).join('; ')}. ${max > 0 ? `Bu dağılımla en fazla ${max} takım kurulabilir.` : 'Bu dağılımla takım kurulamaz.'}`)
}

/**
 * Her takıma istenen sayıda programcı ve tasarımcı verir; artan kişiler `left` içinde döner.
 * Dengeli yöntem rastgele başlar, sonra aynı kategoriden kişileri takımlar arasında değiştirerek
 * ortalama puanı ve sınıfı eşitler, aynı bölümden kişileri ayırır. Yalnızca iyileştiren değişim kalır.
 */
export function drawTeams(people: Person[], s: DrawSettings, method: 'BALANCED' | 'RANDOM', pick: Pick = randomInt) {
  assertEnough(people, s)
  const pool = { PROGRAMMER: shuffle(people.filter((p) => p.category === 'PROGRAMMER'), pick), DESIGNER: shuffle(people.filter((p) => p.category === 'DESIGNER'), pick) }
  const teams = Array.from({ length: s.teamCount }, () => [...pool.PROGRAMMER.splice(0, s.teamProgrammers), ...pool.DESIGNER.splice(0, s.teamDesigners)])
  const left = [...pool.PROGRAMMER, ...pool.DESIGNER]

  const placed = teams.flat()
  const known = placed.flatMap((p) => (p.score === null ? [] : [p.score]))
  const score = (p: Person) => p.score ?? mean(known)
  const year = (p: Person) => p.classYear ?? 0
  const all = { score: mean(placed.map(score)), year: mean(placed.map(year)), ds: spreadOf(placed.map(score)), dy: spreadOf(placed.map(year)) }
  const cost = (t: Person[]) => {
    const departments = t.flatMap((p) => p.departmentId ?? [])
    return ((mean(t.map(score)) - all.score) / all.ds) ** 2 + ((mean(t.map(year)) - all.year) / all.dy) ** 2 + 0.3 * (departments.length - new Set(departments).size)
  }
  if (method === 'BALANCED' && teams.length > 1) {
    const size = s.teamProgrammers + s.teamDesigners
    for (let i = 0; i < 400 * teams.length; i++) {
      const a = teams[pick(teams.length)]!
      const b = teams[pick(teams.length)]!
      const x = pick(size)
      // Kategoriler takım içinde hep aynı sırada durur; aynı bölgeden seçmek dağılımı bozmaz.
      const y = x < s.teamProgrammers ? pick(s.teamProgrammers) : s.teamProgrammers + pick(s.teamDesigners)
      if (a === b) continue
      const before = cost(a) + cost(b)
      ;[a[x], b[y]] = [b[y]!, a[x]!]
      if (cost(a) + cost(b) >= before) [a[x], b[y]] = [b[y]!, a[x]!]
    }
  }
  const averages = teams.map((t) => mean(t.map(score)))
  return { teams, left, gap: known.length ? Math.round((Math.max(...averages) - Math.min(...averages)) * 10) / 10 : null }
}
