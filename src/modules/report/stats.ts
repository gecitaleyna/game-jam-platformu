import { Prisma } from '@/generated/prisma/client'
import type { Category, Outcome } from '@/generated/prisma/enums'
import { db } from '@/server/db'
import { eventScope } from '@/server/permissions'
import { day } from '@/ui/format'
import { attendanceRate } from '../camp/rate'
import { getPayBoard } from '../camp/pay'
import type { Actor } from '../event/admin'
import { averageAttendance, isCompleted } from '../event/archive'
import { getBudget } from '../finance/budget'
import type { Cell, Column, Part, PartId, ReportFilter, Table } from './schema'

const DAY = 86_400_000
const col = (label: string, type: Column['type'] = 'int'): Column => ({ label, type })
const sum = <T>(list: T[], of: (x: T) => number | null) => list.reduce((n, x) => n + (of(x) ?? 0), 0)
/** Bölen sıfırsa oran yoktur; "%0" demek yanıltıcı olur. */
const ratio = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : null)
const average = (list: (number | null)[]) => { const v = list.filter((x) => x !== null); return v.length ? Math.round((sum(v, (x) => x) / v.length) * 10) / 10 : null }

/** Yetki sınırı: rapora yalnızca kişinin yönettiği etkinlikler girebilir. */
export async function reportScope(actor: Actor, f: ReportFilter) {
  const scope = eventScope(actor.roles, 'event:edit')
  if (scope !== 'all' && !scope.length) return null
  const all = await db.event.findMany({ where: { status: { not: 'DRAFT' }, ...(scope !== 'all' && { id: { in: scope } }) }, orderBy: [{ year: 'desc' }, { applicationOpens: 'desc' }] })
  const picked = f.bolum === 'yillar' ? all : all.filter((e) => (!f.etkinlik || e.id === f.etkinlik) && (!f.yil || e.year === f.yil))
  return { all, events: picked, years: [...new Set(all.map((e) => e.year))] }
}
type Event = NonNullable<Awaited<ReturnType<typeof reportScope>>>['events'][number]

// ── Başvurular ──

type Group = { faculty: string | null; department: string | null; classYear: number | null; category: Category | null; outcome: Outcome | null; joined: boolean; history: 'ilk' | 'red' | 'once'; n: number }

/** Tek sorgu, tek gruplama: bütün başvuru tabloları bu satırların toplamıdır. */
export const applicationGroups = (ids: string[], f: Pick<ReportFilter, 'alan' | 'fakulte'> = {}) =>
  db.$queryRaw<Group[]>`
    SELECT fa."name" AS faculty, d."name" AS department, a."classYear", a."category"::text AS category, s."outcome"::text AS outcome,
      COALESCE(i."status" = 'ACCEPTED', false) AS joined,
      CASE WHEN h.seen IS NULL THEN 'ilk' WHEN h.rejected THEN 'red' ELSE 'once' END AS history,
      count(*)::int AS n
    FROM "Application" a
    JOIN "Event" e ON e."id" = a."eventId"
    LEFT JOIN "Department" d ON d."id" = a."departmentId"
    LEFT JOIN "Faculty" fa ON fa."id" = d."facultyId"
    LEFT JOIN "Selection" s ON s."applicationId" = a."id"
    LEFT JOIN "Invitation" i ON i."applicationId" = a."id"
    LEFT JOIN LATERAL (
      SELECT true AS seen, bool_or(ps."outcome" = 'REJECTED' AND pe."selectionPublishedAt" IS NOT NULL) AS rejected
      FROM "Application" p JOIN "Event" pe ON pe."id" = p."eventId" LEFT JOIN "Selection" ps ON ps."applicationId" = p."id"
      WHERE p."userId" = a."userId" AND p."status" <> 'DRAFT' AND pe."applicationOpens" < e."applicationOpens"
      HAVING count(*) > 0
    ) h ON true
    WHERE a."eventId" = ANY(${ids}::uuid[]) AND a."status" <> 'DRAFT'
      ${f.alan ? Prisma.sql`AND a."category" = ${f.alan}::"Category"` : Prisma.empty}
      ${f.fakulte ? Prisma.sql`AND d."facultyId" = ${f.fakulte}::uuid` : Prisma.empty}
    GROUP BY 1, 2, 3, 4, 5, 6, 7`

/** Kabul oranı, kararı verilmiş başvurular içindeki asil aday oranıdır; bekleyenler oranı düşürmez. */
const tally = (list: Group[]) => {
  const of = (o: Outcome | null) => sum(list.filter((g) => g.outcome === o), (g) => g.n)
  const [total, main, reserve, rejected, waiting] = [sum(list, (g) => g.n), of('MAIN'), of('RESERVE'), of('REJECTED'), of(null)]
  return { total, main, reserve, rejected, waiting, rate: ratio(main, total - waiting) }
}
const breakdown = (rows: Group[], key: (g: Group) => string | null, sort: 'size' | 'name' = 'size') =>
  [...Map.groupBy(rows, (g) => key(g) ?? 'Belirtilmemiş')].map(([name, list]): Cell[] => { const t = tally(list); return [name, t.total, t.main, t.rate] })
    .sort((a, b) => (sort === 'size' ? Number(b[1]) - Number(a[1]) : 0) || String(a[0]).localeCompare(String(b[0]), 'tr'))

async function applicationsPart(events: Event[], f: ReportFilter): Promise<Omit<Part, 'id' | 'title'>> {
  const rows = await applicationGroups(events.map((e) => e.id), f)
  const t = tally(rows)
  const joined = sum(rows.filter((g) => g.joined), (g) => g.n)
  const again = sum(rows.filter((g) => g.history !== 'ilk'), (g) => g.n)
  const columns = (label: string) => [col(label, 'text'), col('Başvuru'), col('Asil'), col('Kabul oranı', 'percent')]
  const total: Cell[] = ['Toplam', t.total, t.main, t.rate]
  const outcome = (name: string, x: ReturnType<typeof tally>): Cell[] => [name, x.main, x.reserve, x.rejected, x.waiting, x.total, x.rate]
  const kinds = ([['Programcı', 'PROGRAMMER'], ['Tasarımcı', 'DESIGNER']] as const).filter(([, k]) => rows.some((g) => g.category === k))
  return {
    tiles: [
      { label: 'Başvuru', value: t.total, type: 'int' },
      { label: 'Asil aday', value: t.main, type: 'int', note: t.waiting ? `${t.waiting} başvuru karar bekliyor` : undefined },
      { label: 'Kabul oranı', value: t.rate, type: 'percent', note: 'Kararı verilen başvurular içinde' },
      { label: 'Katılımını onaylayan', value: joined, type: 'int' },
      { label: 'Yeniden başvuran', value: ratio(again, t.total), type: 'percent', note: `${again} kişi daha önce de başvurmuş` },
    ],
    tables: [
      { id: 'sonuc', title: 'Değerlendirme sonucu', columns: [col('Alan', 'text'), col('Asil'), col('Yedek'), col('Kabul edilmedi'), col('Karar bekliyor'), col('Başvuru'), col('Kabul oranı', 'percent')], rows: kinds.map(([name, k]) => outcome(name, tally(rows.filter((g) => g.category === k)))), total: outcome('Toplam', t), chart: { kind: 'stack', series: [1, 2, 3, 4] } },
      ...(events.length === 1 ? [await dailyTable(events[0]!, f)] : []),
      { id: 'fakulte', title: 'Fakülteler', columns: columns('Fakülte'), rows: breakdown(rows, (g) => g.faculty), total, chart: { kind: 'bars', series: [1, 2] } },
      { id: 'bolum', title: 'Bölümler', columns: columns('Bölüm'), rows: breakdown(rows, (g) => g.department), total, chart: { kind: 'bars', series: [1, 2] } },
      { id: 'sinif', title: 'Sınıflar', columns: columns('Sınıf'), rows: breakdown(rows, (g) => (g.classYear ? `${g.classYear}. sınıf` : null), 'name'), total, chart: { kind: 'columns', series: [1] } },
      { id: 'tekrar', title: 'Tekrar başvurular', note: 'Önceki etkinliklerdeki başvurulara bakılır.', columns: columns('Geçmiş'), rows: ([['ilk', 'İlk kez başvuran'], ['red', 'Daha önce kabul edilmemiş'], ['once', 'Daha önce başvurmuş, reddedilmemiş']] as const).map(([k, name]) => { const x = tally(rows.filter((g) => g.history === k)); return [name, x.total, x.main, x.rate] }), total, chart: { kind: 'bars', series: [1, 2] } },
    ],
  }
}

/** Başvurusu olmayan günler de sıfır olarak çizilir; atlanırsa grafik yoğunluğu yanlış gösterir. */
async function dailyTable(e: Event, f: ReportFilter): Promise<Table> {
  const rows = await db.$queryRaw<{ gun: string; n: number }[]>`
    SELECT to_char(a."submittedAt" AT TIME ZONE 'Europe/Istanbul', 'YYYY-MM-DD') AS gun, count(*)::int AS n
    FROM "Application" a LEFT JOIN "Department" d ON d."id" = a."departmentId"
    WHERE a."eventId" = ${e.id}::uuid AND a."status" <> 'DRAFT' AND a."submittedAt" IS NOT NULL
      ${f.alan ? Prisma.sql`AND a."category" = ${f.alan}::"Category"` : Prisma.empty}
      ${f.fakulte ? Prisma.sql`AND d."facultyId" = ${f.fakulte}::uuid` : Prisma.empty}
    GROUP BY 1`
  const iso = (d: Date) => new Date(+d + 3 * 3_600_000).toISOString().slice(0, 10)
  const last = iso(new Date(Math.min(Date.now(), +e.applicationCloses)))
  const days: Cell[][] = []
  for (let d = Date.parse(`${iso(e.applicationOpens)}T12:00:00+03:00`); iso(new Date(d)) <= last && days.length < 120; d += DAY) days.push([day(new Date(d)), rows.find((r) => r.gun === iso(new Date(d)))?.n ?? 0])
  return { id: 'gunler', title: 'Günlere göre başvuru', columns: [col('Gün', 'text'), col('Başvuru')], rows: days, chart: { kind: 'columns', series: [1] } }
}

// ── Kamp ──

const trainingsOf = (ids: string[]) =>
  db.training.findMany({ where: { eventId: { in: ids }, status: 'PLANNED' }, orderBy: { startsAt: 'asc' }, select: { eventId: true, title: true, startsAt: true, endsAt: true, attendanceClosedAt: true, attendance: { select: { status: true } } } })
const hours = (list: { startsAt: Date; endsAt: Date }[]) => Math.round(sum(list, (t) => (+t.endsAt - +t.startsAt) / 3_600_000) * 10) / 10

async function campPart(actor: Actor, events: Event[]): Promise<Omit<Part, 'id' | 'title'>> {
  const now = new Date()
  const [trainings, rates, boards] = await Promise.all([trainingsOf(events.map((e) => e.id)), Promise.all(events.map(averageAttendance)), Promise.all(events.map((e) => getPayBoard(actor, e.id)))])
  const one = events.length === 1
  const own = (e: Event) => trainings.filter((t) => t.eventId === e.id)
  const marks = (name: string, e: Event, list: typeof trainings): Cell[] => {
    const all = list.filter((t) => t.attendanceClosedAt).flatMap((t) => t.attendance.map((a) => a.status))
    const n = (s: string) => all.filter((x) => x === s).length
    return [name, n('PRESENT'), n('LATE'), n('EXCUSED'), n('ABSENT'), attendanceRate(all, e)]
  }
  const people = [...Map.groupBy(boards.flatMap((b) => b?.people ?? []), (p) => p.id).values()].map((l) => ({ name: l[0]!.name, minutes: sum(l, (p) => p.minutes), amount: sum(l, (p) => p.amount), paid: sum(l, (p) => p.paid) })).sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name, 'tr'))
  const pay = (name: string, l: typeof people): Cell[] => [name, sum(l, (p) => p.minutes) / 60, sum(l, (p) => p.amount), sum(l, (p) => p.paid), sum(l, (p) => p.amount - p.paid)]
  const done = trainings.filter((t) => t.endsAt <= now)
  const measured = rates.filter((r) => r.rate !== null)
  const counted = sum(measured, (r) => r.people)
  return {
    tiles: [
      { label: 'Devam ortalaması', value: counted ? Math.round((sum(measured, (r) => r.rate! * r.people) / counted) * 10) / 10 : null, type: 'percent', note: 'Zorunlu eğitimlerde kişi ortalaması' },
      { label: 'Devam koşulunu sağlayan', value: counted ? sum(measured, (r) => r.passed) : null, type: 'int', note: counted ? `${counted} katılımcı içinde` : undefined },
      { label: 'Verilen eğitim', value: hours(done), type: 'hours', note: `Planlanan ${hours(trainings).toLocaleString('tr-TR')} saat` },
      { label: 'Onaylanan hakediş', value: sum(people, (p) => p.amount), type: 'money' },
      { label: 'Ödenmeyen hakediş', value: sum(people, (p) => p.amount - p.paid), type: 'money' },
    ],
    tables: [
      { id: 'devam', title: one ? 'Eğitimlere devam' : 'Etkinliklere göre devam', note: 'Yalnızca yoklaması kapanan eğitimler sayılır.', columns: [col(one ? 'Eğitim' : 'Etkinlik', 'text'), col('Katıldı'), col('Geç geldi'), col('Mazeretli'), col('Gelmedi'), col('Devam oranı', 'percent')], rows: (one ? own(events[0]!).filter((t) => t.attendanceClosedAt).map((t) => marks(t.title, events[0]!, [t])) : events.map((e) => marks(e.name, e, own(e)))).filter((r) => sum(r.slice(1, 5), Number) > 0), chart: { kind: 'stack', series: [1, 2, 3, 4] } },
      { id: 'saat', title: 'Eğitim saatleri', columns: [col('Etkinlik', 'text'), col('Eğitim'), col('Planlanan', 'hours'), col('Verilen', 'hours')], rows: events.map((e): Cell[] => [e.name, own(e).length, hours(own(e)), hours(own(e).filter((t) => t.endsAt <= now))]).filter((r) => r[1]), chart: { kind: 'bars', series: [2, 3] } },
      { id: 'hakedis', title: 'Eğitmen hakedişleri', note: 'Onaylanan süre ve tutarlar.', columns: [col('Kişi', 'text'), col('Süre', 'hours'), col('Hakediş', 'money'), col('Ödenen', 'money'), col('Kalan', 'money')], rows: people.map((p) => pay(p.name, [p])), total: pay('Toplam', people), chart: { kind: 'bars', series: [2, 3] } },
    ],
  }
}

// ── Takımlar ve jüri ──

async function jamStats(ids: string[]) {
  const [teams, judges] = await Promise.all([
    db.team.findMany({ where: { eventId: { in: ids } }, orderBy: { number: 'asc' }, select: { eventId: true, name: true, lateUntil: true, members: { select: { userId: true } }, game: { select: { title: true, finalVersionId: true, finalVersion: { select: { playable: true } }, result: { select: { rank: true, score: true, votes: true } }, reviews: { select: { judgeId: true, status: true } } } } } }),
    db.roleAssignment.findMany({ where: { eventId: { in: ids }, role: 'JUDGE' }, orderBy: { user: { name: 'asc' } }, select: { eventId: true, userId: true, user: { select: { name: true } } } }),
  ])
  // Jüri üyesi kendi takımının oyununu değerlendirmez; beklenen sayıya da girmez.
  const pairs = judges.map((j) => {
    const own = teams.filter((t) => t.eventId === j.eventId && t.game?.finalVersionId && !t.members.some((m) => m.userId === j.userId))
    return { eventId: j.eventId!, name: j.user.name, expected: own.length, sent: own.filter((t) => t.game!.reviews.some((r) => r.judgeId === j.userId && r.status === 'SUBMITTED')).length }
  })
  return { teams, pairs }
}

async function jamPart(events: Event[]): Promise<Omit<Part, 'id' | 'title'>> {
  const { teams, pairs } = await jamStats(events.map((e) => e.id))
  const one = events.length === 1
  const sent = teams.filter((t) => t.game?.finalVersionId)
  const delivery = (name: string, l: typeof teams): Cell[] => { const s = l.filter((t) => t.game?.finalVersionId); return [name, s.length, l.length - s.length, s.filter((t) => t.game!.finalVersion?.playable).length, l.filter((t) => t.lateUntil).length, ratio(s.length, l.length)] }
  const review = (name: string, l: typeof pairs): Cell[] => { const [s, x] = [sum(l, (p) => p.sent), sum(l, (p) => p.expected)]; return [name, s, x - s, ratio(s, x)] }
  const byName = new Map(events.map((e) => [e.id, e.name]))
  const ranked = teams.flatMap((t) => (t.game?.result ? [{ ...t, title: t.game.title, ...t.game.result, score: Number(t.game.result.score) }] : [])).sort((a, b) => a.rank - b.rank || a.title.localeCompare(b.title, 'tr'))
  const winners = events.flatMap((e) => ranked.filter((r) => r.eventId === e.id && r.rank === 1))
  return {
    tiles: [
      { label: 'Takım', value: teams.length, type: 'int' },
      { label: 'Teslim edilen oyun', value: sent.length, type: 'int', note: teams.length ? `${teams.length} takım içinde` : undefined },
      { label: 'Tarayıcıda oynanan', value: sent.filter((t) => t.game!.finalVersion?.playable).length, type: 'int' },
      { label: 'Jüri ilerlemesi', value: ratio(sum(pairs, (p) => p.sent), sum(pairs, (p) => p.expected)), type: 'percent', note: `${sum(pairs, (p) => p.sent)} / ${sum(pairs, (p) => p.expected)} değerlendirme` },
      { label: 'Ortalama puan', value: average(ranked.map((r) => r.score)), type: 'points', note: 'Kesinleşen sonuçlarda, 100 üzerinden' },
    ],
    tables: [
      { id: 'teslim', title: 'Takım teslimleri', columns: [col('Etkinlik', 'text'), col('Teslim etti'), col('Teslim etmedi'), col('Tarayıcıda oynanır'), col('Ek süre alan'), col('Teslim oranı', 'percent')], rows: events.map((e) => delivery(e.name, teams.filter((t) => t.eventId === e.id))).filter((r) => Number(r[1]) + Number(r[2]) > 0), chart: { kind: 'stack', series: [1, 2] } },
      { id: 'juri', title: 'Jüri ilerlemesi', columns: [col(one ? 'Jüri üyesi' : 'Etkinlik', 'text'), col('Gönderildi'), col('Bekliyor'), col('Tamamlanan', 'percent')], rows: (one ? pairs.map((p) => review(p.name, [p])) : events.map((e) => review(e.name, pairs.filter((p) => p.eventId === e.id)))).filter((r) => r[3] !== null), total: review('Toplam', pairs), chart: { kind: 'stack', series: [1, 2] } },
      one
        ? { id: 'sonuclar', title: 'Sonuçlar', columns: [col('Oyun', 'text'), col('Puan', 'points'), col('Sıra'), col('Takım', 'text'), col('Halk oyu')], rows: ranked.map((r): Cell[] => [r.title, r.score, r.rank, r.name, r.votes]), chart: { kind: 'bars', series: [1], max: 100 } }
        : { id: 'birinciler', title: 'Birinciler', columns: [col('Oyun', 'text'), col('Puan', 'points'), col('Takım', 'text'), col('Etkinlik', 'text')], rows: winners.map((r): Cell[] => [r.title, r.score, r.name, byName.get(r.eventId)!]), chart: { kind: 'bars', series: [1], max: 100 } },
    ],
  }
}

// ── Bütçe ──

async function budgetPart(actor: Actor, events: Event[]): Promise<Omit<Part, 'id' | 'title'>> {
  const list = (await Promise.all(events.map((e) => getBudget(actor, e.id)))).filter((b) => b !== null)
  const [income, expense, planned] = [sum(list, (b) => b.income.actual), sum(list, (b) => b.expense.actual), sum(list, (b) => b.expense.planned)]
  const people = sum(list.filter((b) => b.expense.actual), (b) => b.participants)
  const money = (name: string) => [col(name, 'text'), col('Planlanan', 'money'), col('Gerçekleşen', 'money'), col('Fark', 'money')]
  const lines = (kind: 'INCOME' | 'EXPENSE'): Pick<Table, 'rows' | 'total'> => {
    const own = [...Map.groupBy(list.flatMap((b) => b.lines.filter((l) => l.kind === kind)), (l) => l.name)].map(([name, l]): Cell[] => { const [p, a] = [sum(l, (x) => x.planned), sum(l, (x) => x.actual)]; return [name, p, a, a - p] }).filter((r) => r[1] || r[2]).sort((a, b) => Math.max(Number(b[1]), Number(b[2])) - Math.max(Number(a[1]), Number(a[2])))
    return { rows: own, total: ['Toplam', ...[1, 2, 3].map((i) => sum(own, (r) => Number(r[i])))] }
  }
  return {
    tiles: [
      { label: 'Gerçekleşen gelir', value: income, type: 'money' },
      { label: 'Gerçekleşen gider', value: expense, type: 'money', note: planned ? `Plan ${(planned / 100).toLocaleString('tr-TR')} TL` : undefined },
      { label: 'Fark', value: income - expense, type: 'money' },
      { label: 'Katılımcı başına gider', value: people ? Math.round(expense / people) : null, type: 'money' },
    ],
    tables: [
      ...(events.length > 1 ? [{ id: 'etkinlik', title: 'Etkinliklere göre', columns: [col('Etkinlik', 'text'), col('Gelir', 'money'), col('Gider', 'money'), col('Fark', 'money'), col('Kişi başı gider', 'money')], rows: list.map((b): Cell[] => [b.event.name, b.income.actual, b.expense.actual, b.net.actual, b.perPerson]).filter((r) => r[1] || r[2]), chart: { kind: 'bars' as const, series: [1, 2] } }] : []),
      { id: 'gider', title: 'Giderler', columns: money('Kategori'), ...lines('EXPENSE'), chart: { kind: 'bars', series: [1, 2] } },
      { id: 'gelir', title: 'Gelirler', columns: money('Kategori'), ...lines('INCOME'), chart: { kind: 'bars', series: [1, 2] } },
    ],
  }
}

// ── Yıllar arası ──

async function yearsPart(actor: Actor, events: Event[]): Promise<Omit<Part, 'id' | 'title'>> {
  const ids = events.map((e) => e.id)
  const now = new Date()
  const [groups, trainings, jam, attendance, budgets, participants] = await Promise.all([
    Promise.all(ids.map((id) => applicationGroups([id]))), trainingsOf(ids), jamStats(ids), Promise.all(events.map(averageAttendance)), Promise.all(ids.map((id) => getBudget(actor, id))),
    db.roleAssignment.groupBy({ by: ['eventId'], where: { eventId: { in: ids }, role: 'PARTICIPANT' }, _count: true }),
  ])
  const facts = events.map((e, i) => ({
    e, groups: groups[i]!, joined: participants.find((p) => p.eventId === e.id)?._count ?? 0, attendance: attendance[i]!, spent: budgets[i]?.expense.actual ?? 0,
    hours: hours(trainings.filter((t) => t.eventId === e.id && t.endsAt <= now)),
    games: jam.teams.filter((t) => t.eventId === e.id && t.game?.finalVersionId).length,
    scores: jam.teams.flatMap((t) => (t.eventId === e.id && t.game?.result ? [Number(t.game.result.score)] : [])),
  }))
  const metrics = (list: typeof facts): Cell[] => {
    const t = tally(list.flatMap((x) => x.groups))
    const seen = list.filter((x) => x.attendance.rate !== null)
    const people = sum(seen, (x) => x.attendance.people)
    return [t.total, t.rate, sum(list, (x) => x.joined), people ? Math.round((sum(seen, (x) => x.attendance.rate! * x.attendance.people) / people) * 10) / 10 : null, Math.round(sum(list, (x) => x.hours) * 10) / 10, sum(list, (x) => x.games), average(list.flatMap((x) => x.scores)), sum(list, (x) => x.spent)]
  }
  const columns = [col('Başvuru'), col('Kabul oranı', 'percent'), col('Katılımcı'), col('Devam oranı', 'percent'), col('Verilen eğitim', 'hours'), col('Teslim edilen oyun'), col('Ortalama puan', 'points'), col('Gider', 'money')]
  const years = [...Map.groupBy(facts, (x) => x.e.year)].sort((a, b) => a[0] - b[0])
  const going = [...new Set(events.filter((e) => !isCompleted(e)).map((e) => e.year))].sort()
  return {
    tiles: [],
    tables: [
      { id: 'yillar', title: 'Yıllara göre karşılaştırma', note: going.length ? `${going.join(', ')} etkinliklerinin bir bölümü sürüyor; bu ${going.length > 1 ? 'yılların' : 'yılın'} sayıları artacak.` : undefined, columns: [col('Yıl', 'text'), ...columns], rows: years.map(([y, list]) => [String(y), ...metrics(list)]), chart: { kind: 'multiples', series: columns.map((_, i) => i + 1) } },
      { id: 'etkinlikler', title: 'Etkinliklere göre karşılaştırma', columns: [col('Etkinlik', 'text'), ...columns], rows: facts.map((x) => [x.e.name, ...metrics([x])]) },
    ],
  }
}

export async function getPart(actor: Actor, events: Event[], id: PartId, f: ReportFilter): Promise<Omit<Part, 'id' | 'title'>> {
  if (id === 'basvuru') return applicationsPart(events, f)
  if (id === 'egitim') return campPart(actor, events)
  if (id === 'jam') return jamPart(events)
  return id === 'butce' ? budgetPart(actor, events) : yearsPart(actor, events)
}

/** Dışa aktarılan dosyanın hangi süzgeçle alındığı dosyanın içinde yazar. */
export async function describeFilter(scope: NonNullable<Awaited<ReturnType<typeof reportScope>>>, f: ReportFilter) {
  const faculty = f.fakulte && f.bolum === 'basvuru' ? await db.faculty.findUnique({ where: { id: f.fakulte } }) : null
  return [
    f.bolum === 'yillar' ? 'Bütün yıllar' : f.etkinlik ? (scope.events[0]?.name ?? 'Etkinlik bulunamadı') : f.yil ? `${f.yil} etkinlikleri` : 'Bütün etkinlikler',
    f.bolum === 'basvuru' && f.alan && { PROGRAMMER: 'programcı başvuruları', DESIGNER: 'tasarımcı başvuruları' }[f.alan], faculty?.name,
  ].filter(Boolean).join(', ')
}
