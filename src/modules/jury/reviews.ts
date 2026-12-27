import type { z } from 'zod'
import { audit } from '@/server/audit'
import { db, isUniqueViolation, type Tx } from '@/server/db'
import { AppError } from '@/server/errors'
import { can, eventScope } from '@/server/permissions'
import { lockEvent, type Actor } from '../event/admin'
import { deadlineOf } from '../game/games'
import type { reviewSchema } from './schema'
import { notify } from '../notify/notify'

const NO_GAME = () => new AppError('NOT_FOUND', 'Oyun bulunamadı.')

/** Jüri yalnızca atandığı etkinlikteki, teslim süresi dolmuş ve sürümü olan oyunları görür; kendi takımınınkini göremez. */
async function judgeable(tx: Tx, actor: Actor, gameId: string) {
  const game = await tx.game.findUnique({ where: { id: gameId }, include: { event: true, team: { include: { members: { select: { userId: true } } } } } })
  if (!game || !can(actor.roles, 'jury:score', game.eventId) || !game.finalVersionId || deadlineOf(game.team, game.event) >= new Date()) throw NO_GAME()
  if (game.team.members.some((m) => m.userId === actor.id)) throw new AppError('FORBIDDEN', 'Kendi takımının oyununu değerlendiremezsin.')
  return game
}

/** Taslak eksik olabilir. Onay bütün puanları ve geri bildirimi ister, sonra değerlendirme veritabanında kilitlenir. */
export async function saveReview(actor: Actor, { gameId, submit, feedback, scores }: z.infer<typeof reviewSchema>) {
  try {
    await db.$transaction(async (tx) => {
      // Ölçüt değişikliği ve sonuçların kesinleşmesi aynı anda araya girmesin.
      await tx.$queryRaw`SELECT 1 FROM "Event" e JOIN "Game" g ON g."eventId" = e."id" WHERE g."id" = ${gameId}::uuid FOR SHARE`
      const game = await judgeable(tx, actor, gameId)
      if (game.event.status !== 'PUBLISHED' || game.event.resultsFinalizedAt) throw new AppError('CONFLICT', 'Sonuçlar kesinleşti, değerlendirme kapandı.')
      await tx.$queryRaw`SELECT 1 FROM "JuryReview" WHERE "gameId" = ${gameId}::uuid AND "judgeId" = ${actor.id}::uuid FOR UPDATE`
      const old = await tx.juryReview.findUnique({ where: { gameId_judgeId: { gameId, judgeId: actor.id } } })
      if (old?.status === 'SUBMITTED') throw new AppError('CONFLICT', 'Bu değerlendirmeyi onayladın, artık değiştirilemez.')

      const criteria = await tx.juryCriterion.findMany({ where: { eventId: game.eventId } })
      const fields: Record<string, string> = {}
      for (const s of scores) {
        const c = criteria.find((x) => x.id === s.criterionId)
        if (!c) throw new AppError('CONFLICT', 'Ölçütler değişmiş. Sayfayı yenile.')
        if (s.value < c.min || s.value > c.max) fields[`puan_${c.id}`] = `${c.min} ile ${c.max} arasında olmalı.`
      }
      if (submit) {
        for (const c of criteria) if (!scores.some((s) => s.criterionId === c.id)) fields[`puan_${c.id}`] = 'Puan ver.'
        if (feedback.length < 20) fields.feedback = 'Takıma en az bir iki cümle geri bildirim yaz.'
      }
      if (Object.keys(fields).length) throw new AppError('INVALID', 'İşaretli alanları düzelt.', fields)

      const review = old ?? (await tx.juryReview.create({ data: { gameId, judgeId: actor.id } }))
      await tx.juryScore.deleteMany({ where: { reviewId: review.id } })
      await tx.juryScore.createMany({ data: scores.map((s) => ({ ...s, reviewId: review.id })) })
      await tx.juryReview.update({ where: { id: review.id }, data: { feedback, ...(submit && { status: 'SUBMITTED', submittedAt: new Date() }) } })
      if (submit) await audit({ actorId: actor.id, eventId: game.eventId, action: 'juri.onaylandi', entity: 'JuryReview', entityId: review.id }, tx)
    })
  } catch (e) {
    if (isUniqueViolation(e)) throw new AppError('CONFLICT', 'Aynı anda iki kayıt geldi. Yeniden dene.')
    throw e
  }
}

export const listJuryEvents = (actor: Actor) =>
  db.event.findMany({ where: { id: { in: eventScope(actor.roles, 'jury:score') as string[] }, status: { not: 'DRAFT' } }, orderBy: { jamEnds: 'desc' } })

const MINE = (judgeId: string) => ({ where: { judgeId }, include: { scores: true } })

/** Yalnızca kendi değerlendirmesi gelir; başka jürinin puanı sorguya hiç girmez. */
export async function listForJudge(actor: Actor, eventId: string) {
  if (!can(actor.roles, 'jury:score', eventId)) return null
  const event = await db.event.findFirst({ where: { id: eventId, status: { not: 'DRAFT' } } })
  if (!event) return null
  const rows = await db.game.findMany({ where: { eventId, finalVersionId: { not: null } }, orderBy: { title: 'asc' }, include: { team: { select: { name: true, lateUntil: true, members: { select: { userId: true } } } }, reviews: MINE(actor.id) } })
  const visible = rows.filter((g) => deadlineOf(g.team, event) < new Date())
  return { event, waiting: rows.length - visible.length, games: visible.map((g) => ({ ...g, own: g.team.members.some((m) => m.userId === actor.id), review: g.reviews[0] ?? null })) }
}

export async function getForJudge(actor: Actor, gameId: string) {
  try {
    await judgeable(db, actor, gameId)
  } catch (e) {
    if (e instanceof AppError) return null
    throw e
  }
  return db.game.findUniqueOrThrow({
    where: { id: gameId },
    include: { event: { include: { juryCriteria: { orderBy: { position: 'asc' } } } }, team: { select: { name: true } }, shots: { orderBy: { id: 'asc' } }, credits: { orderBy: { name: 'asc' } }, finalVersion: { include: { file: { select: { size: true } } } }, reviews: MINE(actor.id) },
  })
}

/** Organizatörün eksik takibi: hangi jüri hangi oyunu bitirdi. */
export async function getJuryBoard(actor: Actor, eventId: string) {
  if (!can(actor.roles, 'event:edit', eventId)) return null
  const [event, criteria, awards, judges, games, started] = await Promise.all([
    db.event.findUnique({ where: { id: eventId } }),
    db.juryCriterion.findMany({ where: { eventId }, orderBy: { position: 'asc' } }),
    db.award.findMany({ where: { eventId }, orderBy: { position: 'asc' } }),
    db.user.findMany({ where: { roles: { some: { eventId, role: 'JUDGE' } } }, orderBy: { name: 'asc' }, select: { id: true, name: true } }),
    db.game.findMany({ where: { eventId, finalVersionId: { not: null } }, orderBy: { title: 'asc' }, select: { id: true, title: true, team: { select: { members: { select: { userId: true } } } }, reviews: { select: { judgeId: true, status: true } } } }),
    db.juryReview.count({ where: { game: { eventId } } }),
  ])
  if (!event) return null
  return { event, criteria, awards, judges, games, started: started > 0, missing: missingPairs(judges, games) }
}

type Pair = { id: string; title: string; team: { members: { userId: string }[] }; reviews: { judgeId: string; status: string }[] }
export const missingPairs = <J extends { id: string }>(judges: J[], games: Pair[]) =>
  judges.flatMap((judge) => games.filter((g) => !g.team.members.some((m) => m.userId === judge.id) && !g.reviews.some((r) => r.judgeId === judge.id && r.status === 'SUBMITTED')).map((game) => ({ judge, game })))

/** Aynı gün ikinci kez gönderilmez. */
export async function remindJudges(actor: Actor, eventId: string) {
  return db.$transaction(async (tx) => {
    const event = await lockEvent(tx, actor, eventId)
    if (event.jamEnds > new Date()) throw new AppError('CONFLICT', 'Teslim süresi dolmadan hatırlatma gönderilemez.')
    if (event.resultsFinalizedAt) throw new AppError('CONFLICT', 'Sonuçlar kesinleşti.')
    return remindLate(tx, event)
  })
}

/** Bekleyen değerlendirmesi olan jürilere günde en fazla bir hatırlatma. Zamanlayıcı da bunu kullanır. */
export async function remindLate(tx: Tx, event: { id: string; name: string }) {
  const eventId = event.id
  const judges = await tx.user.findMany({ where: { status: 'ACTIVE', roles: { some: { eventId, role: 'JUDGE' } } }, select: { id: true, name: true, email: true } })
  const games = await tx.game.findMany({ where: { eventId, finalVersionId: { not: null } }, select: { id: true, title: true, team: { select: { members: { select: { userId: true } } } }, reviews: { select: { judgeId: true, status: true } } } })
  const missing = missingPairs(judges, games)
  const late = judges.filter((j) => missing.some((m) => m.judge.id === j.id))
  return notify(tx, {
    event, template: 'juri', people: late, key: `juri:${eventId}:${new Date().toISOString().slice(0, 10)}`, path: `/panel/juri/${eventId}`,
    vars: (p) => ({ oyunlar: missing.filter((m) => m.judge.id === p.id).map((m) => `- ${m.game.title}`).join('\n') }),
  })
}
