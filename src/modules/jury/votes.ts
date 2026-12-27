import { createHmac } from 'node:crypto'
import type { z } from 'zod'
import { audit } from '@/server/audit'
import { db } from '@/server/db'
import { env } from '@/server/env'
import { AppError } from '@/server/errors'
import { can } from '@/server/permissions'
import { rateLimit } from '@/server/rate-limit'
import { lockEvent, type Actor } from '../event/admin'
import type { voidVotesSchema } from './schema'

type Window = { voteOpens: Date | null; voteCloses: Date | null; resultsFinalizedAt: Date | null; status: string }
export const isVoting = (e: Window, now = new Date()) => e.status === 'PUBLISHED' && !e.resultsFinalizedAt && !!e.voteOpens && e.voteOpens <= now && e.voteCloses! > now

/** Jüri ve organizatör halk oylamasına katılmaz. */
export const mayVote = (actor: Actor, eventId: string) => !can(actor.roles, 'event:edit', eventId) && !can(actor.roles, 'jury:score', eventId)

/** Etkinliğe göre değişen özet: adres saklanmaz, iki etkinliğin oyları birbirine bağlanamaz. */
const hashIp = (eventId: string, ip: string) => createHmac('sha256', `oy:${env().CRON_SECRET}`).update(`${eventId}:${ip}`).digest('hex').slice(0, 16)

/**
 * Bir hesap, bir etkinlikte bir oy. Aynı anda gelen istekler tek satırda birleşir (birincil anahtar + upsert);
 * oylama sürerken oy başka oyuna taşınabilir, sayısı artmaz.
 */
export async function castVote(actor: Actor, gameId: string, ip: string) {
  await rateLimit(`oy:${actor.id}`, 20, 600)
  // Kampüs ağında yüzlerce kişi aynı adresten çıkar; sınır bu yüzden yüksek, yığılma organizatöre ayrıca gösterilir.
  await rateLimit(`oy-ip:${ip}`, 400, 3600)
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM "Event" e JOIN "Game" g ON g."eventId" = e."id" WHERE g."id" = ${gameId}::uuid FOR SHARE`
    const game = await tx.game.findFirst({ where: { id: gameId, publishedAt: { not: null } }, include: { event: true, team: { select: { members: { select: { userId: true } } } } } })
    if (!game) throw new AppError('NOT_FOUND', 'Oyun bulunamadı.')
    if (!isVoting(game.event)) throw new AppError('CONFLICT', 'Oylama şu anda kapalı.')
    if (!mayVote(actor, game.eventId)) throw new AppError('FORBIDDEN', 'Jüri ve organizatörler halk oylamasına katılamaz.')
    if (game.team.members.some((m) => m.userId === actor.id)) throw new AppError('FORBIDDEN', 'Kendi takımının oyununa oy veremezsin.')
    const { eventId } = game
    const rows = await tx.$executeRaw`
      INSERT INTO "Vote" ("eventId", "voterId", "gameId", "ipHash") VALUES (${eventId}::uuid, ${actor.id}::uuid, ${gameId}::uuid, ${hashIp(eventId, ip)})
      ON CONFLICT ("eventId", "voterId") DO UPDATE SET "gameId" = excluded."gameId", "ipHash" = excluded."ipHash", "createdAt" = now() WHERE "Vote"."voidedAt" IS NULL`
    if (!rows) throw new AppError('CONFLICT', 'Oyun geçersiz sayıldı. Bir yanlışlık olduğunu düşünüyorsan organizatöre yaz.')
    return game.title
  })
}

export const myVote = async (userId: string, eventId: string) => (await db.vote.findUnique({ where: { eventId_voterId: { eventId, voterId: userId } }, select: { gameId: true, voidedAt: true } })) ?? null

export const countVotes = async (eventId: string, tx: Pick<typeof db, 'vote'> = db) =>
  new Map((await tx.vote.groupBy({ by: ['gameId'], where: { eventId, voidedAt: null }, _count: true })).map((r) => [r.gameId, r._count]))

/** Aynı ağdan aynı oyuna gelen yığılmalar. Kendi başına kanıt değildir; kararı organizatör verir. */
export async function getVoteReport(actor: Actor, eventId: string) {
  if (!can(actor.roles, 'event:edit', eventId)) return null
  const [votes, clusters, voided] = await Promise.all([
    countVotes(eventId),
    db.$queryRaw<{ gameId: string; title: string; ipHash: string; count: number; fresh: number }[]>`
      SELECT v."gameId", g."title", v."ipHash", count(*)::int AS "count", count(*) FILTER (WHERE u."createdAt" > e."voteOpens" - interval '1 day')::int AS "fresh"
      FROM "Vote" v JOIN "Game" g ON g."id" = v."gameId" JOIN "User" u ON u."id" = v."voterId" JOIN "Event" e ON e."id" = v."eventId"
      WHERE v."eventId" = ${eventId}::uuid AND v."voidedAt" IS NULL GROUP BY v."gameId", g."title", v."ipHash" HAVING count(*) >= 5 ORDER BY 4 DESC LIMIT 20`,
    db.vote.count({ where: { eventId, voidedAt: { not: null } } }),
  ])
  return { votes, clusters, voided }
}

/** Oylar silinmez, gerekçesiyle sayım dışı kalır. */
export async function voidVotes(actor: Actor, { gameId, ipHash, reason }: z.infer<typeof voidVotesSchema>) {
  const game = await db.game.findUnique({ where: { id: gameId }, select: { eventId: true } })
  if (!game) throw new AppError('NOT_FOUND', 'Oyun bulunamadı.')
  return db.$transaction(async (tx) => {
    const event = await lockEvent(tx, actor, game.eventId)
    if (event.resultsFinalizedAt) throw new AppError('CONFLICT', 'Sonuçlar kesinleşti, oylar değiştirilemez.')
    const { count } = await tx.vote.updateMany({ where: { gameId, ipHash, voidedAt: null }, data: { voidedAt: new Date(), voidReason: reason } })
    await audit({ actorId: actor.id, eventId: game.eventId, action: 'oylama.gecersiz', entity: 'Game', entityId: gameId, data: { sayi: count, gerekce: reason } }, tx)
    return count
  })
}
