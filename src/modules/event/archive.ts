import type { Prisma } from '@/generated/prisma/client'
import { db } from '@/server/db'
import { attendanceRate } from '../camp/rate'
import { getRevealedTheme } from '../jam/jam'
import { getResults } from '../jury/results'
import { filterSchema } from '../social/schema'
import { countPublicPosts, listPublicPosts } from '../social/posts'
import type { ArchiveFilter } from './schema'
import { phaseOf, type EventView } from './service'

/** Sonuç tarihi geçen ya da arşivlenen etkinlik kalıcı sayfasını kazanır. */
export const isCompleted = (e: Parameters<typeof phaseOf>[0]) => e.status !== 'DRAFT' && phaseOf(e) === 'SONUC'

/** Kişilerin zorunlu eğitimlerdeki devam oranlarının ortalaması. */
export async function averageAttendance(event: { id: string; attendanceThreshold: number; lateCredit: number; excusedIgnored: boolean }) {
  const rows = await db.attendance.findMany({ where: { training: { eventId: event.id, status: 'PLANNED', mandatory: true, attendanceClosedAt: { not: null } } }, select: { userId: true, status: true } })
  const byUser = Map.groupBy(rows, (r) => r.userId)
  const rates = [...byUser.values()].flatMap((own) => attendanceRate(own.map((r) => r.status), event) ?? [])
  return { people: rates.length, passed: rates.filter((r) => r >= event.attendanceThreshold).length, rate: rates.length ? rates.reduce((a, b) => a + b, 0) / rates.length : null }
}

/**
 * Kalıcı etkinlik sayfasının verisi. Katılımcı adı, puan ayrıntısı ve tutar bu sorgulara hiç girmez:
 * öğrenciler yalnızca sayı ve takım adı olarak görünür.
 */
export async function getArchive(event: EventView) {
  if (!isCompleted(event)) return null
  const eventId = event.id
  const [theme, trainings, teams, judges, results, posts, photos, applications, participants, attendance, votes] = await Promise.all([
    getRevealedTheme(eventId),
    db.training.findMany({ where: { eventId, status: 'PLANNED' }, orderBy: { startsAt: 'asc' }, select: { id: true, title: true, startsAt: true, endsAt: true, staff: { select: { role: true, user: { select: { name: true } } }, orderBy: { role: 'asc' } } } }),
    event.teamsPublishedAt ? db.team.findMany({ where: { eventId }, orderBy: { number: 'asc' }, select: { id: true, name: true, number: true, logoId: true, _count: { select: { members: true } }, game: { select: { slug: true, title: true, publishedAt: true } } } }) : [],
    db.roleAssignment.findMany({ where: { eventId, role: 'JUDGE' }, orderBy: { user: { name: 'asc' } }, select: { user: { select: { name: true } } } }),
    getResults(eventId),
    listPublicPosts(eventId, filterSchema.parse({})),
    countPublicPosts(eventId),
    db.application.count({ where: { eventId, status: { not: 'DRAFT' } } }),
    db.roleAssignment.count({ where: { eventId, role: 'PARTICIPANT' } }),
    averageAttendance(event),
    db.gameResult.aggregate({ where: { eventId }, _sum: { votes: true } }),
  ])
  const minutes = trainings.reduce((n, t) => n + (+t.endsAt - +t.startsAt) / 60_000, 0)
  return {
    theme, trainings, results, photos,
    judges: judges.map((j) => j.user.name),
    posts: posts.rows.slice(0, 6),
    // Yayınlanmayan oyunun adı dışarı çıkmaz.
    teams: teams.map(({ game, _count, ...t }) => ({ ...t, members: _count.members, game: game?.publishedAt ? { slug: game.slug, title: game.title } : null })),
    numbers: { applications, participants, teams: teams.length, games: teams.filter((t) => t.game?.publishedAt).length, minutes, attendance: attendance.rate, votes: results ? (votes._sum.votes ?? 0) : 0, photos },
  }
}
export type Archive = NonNullable<Awaited<ReturnType<typeof getArchive>>>

const VISIBLE = { status: { in: ['PUBLISHED', 'ARCHIVED'] }, listed: true } satisfies Prisma.EventWhereInput

/** PostgreSQL "İnci" ile "inci"yi eşleştirmez; Türkçe büyük-küçük yazılışların hepsi aranır. */
const spellings = (q: string) => {
  const low = q.toLocaleLowerCase('tr')
  return [...new Set([q, low, q.toLocaleUpperCase('tr'), low.replace(/(^|\s)\S/gu, (c) => c.toLocaleUpperCase('tr'))])].map((contains) => ({ contains, mode: 'insensitive' as const }))
}

export async function searchArchive({ q, yil, durum }: ArchiveFilter, now = new Date()) {
  const words = q ? spellings(q) : []
  const games = (has: (typeof words)[number]) => ({ publishedAt: { not: null }, OR: [{ title: has }, { genre: has }, { engine: has }, { team: { name: has } }] }) satisfies Prisma.GameWhereInput
  const where: Prisma.EventWhereInput = {
    ...VISIBLE,
    ...(yil && { year: yil }),
    ...(durum === 'arsiv' && { AND: { OR: [{ status: 'ARCHIVED' }, { resultsAt: { lte: now } }] } }),
    ...(durum === 'suren' && { AND: { status: 'PUBLISHED', resultsAt: { gt: now } } }),
    // Açıklanmamış tema aramayla da bulunamaz.
    ...(words.length && { OR: words.flatMap((has) => [{ name: has }, { summary: has }, { description: has }, { jamTheme: { title: has, revealAt: { lte: now } } }, { games: { some: games(has) } }]) }),
  }
  const [events, years, found] = await Promise.all([
    db.event.findMany({ where, orderBy: [{ year: 'desc' }, { applicationOpens: 'desc' }], include: { jamTheme: { select: { title: true, revealAt: true } }, _count: { select: { games: { where: { publishedAt: { not: null } } } } }, results: { where: { rank: 1 }, select: { game: { select: { title: true, publishedAt: true } } } } } }),
    db.event.findMany({ where: VISIBLE, distinct: ['year'], orderBy: { year: 'desc' }, select: { year: true } }),
    words.length ? db.game.findMany({ where: { event: { ...VISIBLE, ...(yil && { year: yil }) }, OR: words.map(games) }, orderBy: { title: 'asc' }, take: 12, include: { team: { select: { name: true } }, event: { select: { name: true } }, finalVersion: { select: { playable: true } } } }) : [],
  ])
  return {
    years: years.map((y) => y.year),
    games: found,
    events: events.map(({ jamTheme, _count, results, ...e }) => ({
      ...e, games: _count.games,
      jamTheme: jamTheme && jamTheme.revealAt <= now ? jamTheme.title : null,
      winner: e.resultsFinalizedAt && e.resultsAt <= now ? results.filter((r) => r.game.publishedAt).map((r) => r.game.title).join(', ') : '',
    })),
  }
}
