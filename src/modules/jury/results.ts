import type { z } from 'zod'
import { audit } from '@/server/audit'
import { db, type Tx } from '@/server/db'
import { AppError } from '@/server/errors'
import { can } from '@/server/permissions'
import { lockEvent, type Actor } from '../event/admin'
import { deadlineOf } from '../game/games'
import { missingPairs } from './reviews'
import type { awardsSchema, finalizeSchema, juryCriteriaSchema, votingSchema } from './schema'
import { rank, winnersOf } from './score'
import { countVotes } from './votes'
import { notify } from '../notify/notify'

const openSettings = async (tx: Tx, actor: Actor, eventId: string) => {
  const event = await lockEvent(tx, actor, eventId)
  if (event.resultsFinalizedAt) throw new AppError('CONFLICT', 'Sonuçlar kesinleşti. Değiştirmek için önce kesinleştirmeyi geri al.')
  return event
}

/** İlk değerlendirme başlayınca ölçütler donar; jüriler farklı ölçütlerle puanlamış olmaz. */
export const saveCriteria = (actor: Actor, { eventId, liste }: z.infer<typeof juryCriteriaSchema>) =>
  db.$transaction(async (tx) => {
    await openSettings(tx, actor, eventId)
    if (await tx.juryReview.count({ where: { game: { eventId } } })) throw new AppError('CONFLICT', 'Değerlendirme başladığı için ölçütler değiştirilemez.')
    const existing = await tx.juryCriterion.findMany({ where: { eventId }, include: { _count: { select: { awards: true } } } })
    for (const c of existing.filter((c) => !liste.some((l) => l.id === c.id))) {
      if (c._count.awards) throw new AppError('CONFLICT', `“${c.label}” ölçütüne bağlı bir ödül var. Önce ödülü değiştir.`)
      await tx.juryCriterion.delete({ where: { id: c.id } })
    }
    for (const [position, { id, help, ...row }] of liste.entries()) {
      const data = { ...row, help: help || null, position }
      if (id && !existing.some((c) => c.id === id)) throw new AppError('NOT_FOUND', 'Ölçüt bulunamadı.')
      if (id) await tx.juryCriterion.update({ where: { id }, data })
      else await tx.juryCriterion.create({ data: { ...data, eventId } })
    }
    await audit({ actorId: actor.id, eventId, action: 'juri.olcutler', entity: 'Event', entityId: eventId, data: { agirliklar: Object.fromEntries(liste.map((c) => [c.label, c.weight])) } }, tx)
  })

export const saveAwards = (actor: Actor, { eventId, liste }: z.infer<typeof awardsSchema>) =>
  db.$transaction(async (tx) => {
    await openSettings(tx, actor, eventId)
    const criteria = await tx.juryCriterion.findMany({ where: { eventId }, select: { id: true } })
    const games = await tx.game.findMany({ where: { eventId, finalVersionId: { not: null } }, select: { id: true } })
    const rows = liste.map((a, position) => {
      if (a.kind === 'CRITERION' && !criteria.some((c) => c.id === a.criterionId)) throw new AppError('NOT_FOUND', 'Ölçüt bulunamadı.')
      if (a.kind === 'MANUAL' && a.gameId && !games.some((g) => g.id === a.gameId)) throw new AppError('NOT_FOUND', 'Oyun bulunamadı.')
      return { eventId, name: a.name, kind: a.kind, position, place: a.kind === 'RANK' ? Number(a.place) : null, criterionId: a.kind === 'CRITERION' ? a.criterionId : null, gameId: a.kind === 'MANUAL' && a.gameId ? a.gameId : null }
    })
    await tx.award.deleteMany({ where: { eventId } })
    await tx.award.createMany({ data: rows })
    await audit({ actorId: actor.id, eventId, action: 'juri.oduller', entity: 'Event', entityId: eventId, data: { oduller: rows.map((r) => r.name) } }, tx)
  })

export const saveVoting = (actor: Actor, { eventId, ...data }: z.infer<typeof votingSchema>) =>
  db.$transaction(async (tx) => {
    const event = await openSettings(tx, actor, eventId)
    const fail = (field: string, message: string) => new AppError('INVALID', 'İşaretli alanları düzelt.', { [field]: message })
    if (data.voteOpens && data.voteOpens < event.jamEnds) throw fail('voteOpens', 'Jam bitişinden sonra olmalı.')
    if (data.voteCloses && data.voteCloses > event.resultsAt) throw fail('voteCloses', 'Sonuç tarihini geçemez.')
    if (!data.voteOpens && (await tx.vote.count({ where: { eventId } }))) throw fail('voteOpens', 'Oy verildiği için oylama kaldırılamaz.')
    await tx.event.update({ where: { id: eventId }, data })
    await audit({ actorId: actor.id, eventId, action: 'oylama.ayarlandi', entity: 'Event', entityId: eventId, data: { kural: data.tieRule, baslangic: data.voteOpens?.toISOString(), bitis: data.voteCloses?.toISOString() } }, tx)
  })

/** Yalnızca onaylanan değerlendirmeler sayılır; taslak hiçbir yerde puana girmez. */
async function standings(tx: Tx, eventId: string, rule: 'CRITERIA' | 'VOTES' | 'SHARED') {
  // Bir transaction tek bağlantı kullanır; sorgular sırayla gider.
  const criteria = await tx.juryCriterion.findMany({ where: { eventId }, orderBy: { position: 'asc' } })
  const games = await tx.game.findMany({ where: { eventId, finalVersionId: { not: null } }, select: { id: true, title: true, team: { select: { name: true, lateUntil: true, members: { select: { userId: true } } } }, reviews: { select: { judgeId: true, status: true, scores: { select: { criterionId: true, value: true } } } } } })
  const votes = await countVotes(eventId, tx)
  const rows = rank(games.map((g) => ({ gameId: g.id, votes: votes.get(g.id) ?? 0, reviews: g.reviews.filter((r) => r.status === 'SUBMITTED').map((r) => r.scores) })), criteria, rule)
  return { criteria, games, rows }
}

/** Organizatörün gördüğü geçici sıralama. Kesinleşene kadar kimseye açılmaz. */
export async function previewResults(actor: Actor, eventId: string) {
  if (!can(actor.roles, 'event:edit', eventId)) return null
  const event = await db.event.findUniqueOrThrow({ where: { id: eventId } })
  const { games, rows, criteria } = await standings(db, eventId, event.tieRule)
  return { criteria, rows: rows.map((r) => ({ ...r, game: games.find((g) => g.id === r.gameId)! })) }
}

export const finalizeResults = (actor: Actor, { eventId, note }: z.infer<typeof finalizeSchema>) =>
  db.$transaction(async (tx) => {
    const event = await openSettings(tx, actor, eventId)
    const now = new Date()
    if (event.status !== 'PUBLISHED' || event.jamEnds > now) throw new AppError('CONFLICT', 'Jam bitmeden sonuçlar kesinleştirilemez.')
    if (event.voteCloses && event.voteCloses > now) throw new AppError('CONFLICT', 'Halk oylaması bitmeden sonuçlar kesinleştirilemez.')
    const { games, rows } = await standings(tx, eventId, event.tieRule)
    if (!games.length) throw new AppError('CONFLICT', 'Teslim edilmiş oyun yok.')
    if (games.some((g) => deadlineOf(g.team, event) > now)) throw new AppError('CONFLICT', 'Ek süresi dolmamış bir takım var.')
    const empty = rows.filter((r) => !r.judges).map((r) => games.find((g) => g.id === r.gameId)!.title)
    if (empty.length) throw new AppError('CONFLICT', `Hiç değerlendirilmemiş oyun var: ${empty.join(', ')}.`)
    const judges = await tx.user.findMany({ where: { roles: { some: { eventId, role: 'JUDGE' } } }, select: { id: true } })
    const missing = missingPairs(judges, games).length
    if (missing && note.length < 5) throw new AppError('INVALID', `${missing} değerlendirme eksik.`, { note: 'Eksiklerle kesinleştirmek için gerekçe yaz.' })

    await tx.gameResult.createMany({ data: rows.map(({ gameId, score, rank, votes, judges }) => ({ gameId, eventId, score, rank, votes, judges })) })
    const awards = await tx.award.findMany({ where: { eventId } })
    await tx.awardWinner.createMany({ data: awards.flatMap((a) => winnersOf(a, rows).map((gameId) => ({ awardId: a.id, gameId }))) })
    await tx.event.update({ where: { id: eventId }, data: { resultsFinalizedAt: now, resultsNote: missing ? note : null } })
    await audit({ actorId: actor.id, eventId, action: 'sonuc.kesinlesti', entity: 'Event', entityId: eventId, data: { oyun: rows.length, eksik: missing, ...(missing && { gerekce: note }) } }, tx)
    return event.resultsAt
  })

/** Açıklanan sonuç geri alınamaz. */
export const reopenResults = (actor: Actor, eventId: string) =>
  db.$transaction(async (tx) => {
    const event = await lockEvent(tx, actor, eventId)
    if (!event.resultsFinalizedAt) throw new AppError('CONFLICT', 'Sonuçlar kesinleşmemiş.')
    if (event.resultsAt <= new Date()) throw new AppError('CONFLICT', 'Sonuçlar açıklandı, geri alınamaz.')
    await tx.awardWinner.deleteMany({ where: { award: { eventId } } })
    await tx.gameResult.deleteMany({ where: { eventId } })
    await tx.event.update({ where: { id: eventId }, data: { resultsFinalizedAt: null, resultsNote: null } })
    await audit({ actorId: actor.id, eventId, action: 'sonuc.geri_alindi', entity: 'Event', entityId: eventId }, tx)
  })

const announced = (now = new Date()) => ({ resultsFinalizedAt: { not: null }, resultsAt: { lte: now }, status: { in: ['PUBLISHED' as const, 'ARCHIVED' as const] } })

/** Tema gibi: saat koşulu sorgunun içinde, zamanı gelmeyen sonuç sunucudan çıkmaz. */
export async function getResults(eventId: string) {
  const event = await db.event.findFirst({ where: { id: eventId, ...announced() }, select: { id: true } })
  if (!event) return null
  const game = { select: { id: true, slug: true, title: true, coverId: true, publishedAt: true, team: { select: { name: true } } } } as const
  const [rows, awards] = await Promise.all([
    db.gameResult.findMany({ where: { eventId }, orderBy: [{ rank: 'asc' }, { game: { title: 'asc' } }], include: { game } }),
    db.award.findMany({ where: { eventId }, orderBy: { position: 'asc' }, include: { winners: { include: { game } } } }),
  ])
  return { rows, awards: awards.filter((a) => a.winners.length) }
}

/** Takım kendi sonucunu ve yazılı geri bildirimleri açıklamadan sonra görür; jürilerin adı verilmez. */
export async function getTeamResult(gameId: string) {
  const game = await db.game.findFirst({
    where: { id: gameId, event: announced() },
    include: { result: true, awards: { include: { award: { select: { name: true } } } }, event: { include: { juryCriteria: { orderBy: { position: 'asc' } } } }, reviews: { where: { status: 'SUBMITTED' }, orderBy: { id: 'asc' }, select: { feedback: true, scores: true } } },
  })
  return game?.result ? { result: game.result, awards: game.awards.map((a) => a.award.name), criteria: game.event.juryCriteria, reviews: game.reviews } : null
}

/** Zamanlayıcı: açıklanan sonuçları bir kez duyurur. Sonuçların görünmesi buna bağlı değildir. */
export async function runResultAnnouncements() {
  const due = await db.event.findMany({ where: { ...announced(), resultsAnnouncedAt: null }, select: { id: true, name: true, slug: true } })
  for (const e of due) {
    await db.$transaction(async (tx) => {
      const { count } = await tx.event.updateMany({ where: { id: e.id, resultsAnnouncedAt: null }, data: { resultsAnnouncedAt: new Date() } })
      if (!count) return
      const people = await tx.user.findMany({ where: { status: 'ACTIVE', roles: { some: { eventId: e.id } } }, select: { id: true, name: true, email: true } })
      await notify(tx, { event: e, template: 'sonuc', people, key: `sonuc:${e.id}`, path: `/etkinlik/${e.slug}/oyunlar` })
    })
  }
  return due.length
}
