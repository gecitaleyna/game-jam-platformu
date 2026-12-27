import type { z } from 'zod'
import { audit } from '@/server/audit'
import { db, type Tx } from '@/server/db'
import { AppError } from '@/server/errors'
import { can } from '@/server/permissions'
import { dayTime, duration } from '@/ui/format'
import { campRole } from '../camp/access'
import { lockEvent, type Actor } from '../event/admin'
import type { extendSchema, jamRulesSchema, themeSchema } from './schema'
import { notify } from '../notify/notify'

const people = (tx: Tx, eventId: string) =>
  tx.user.findMany({ where: { status: 'ACTIVE', roles: { some: { eventId, role: { in: ['PARTICIPANT', 'INSTRUCTOR', 'ASSISTANT'] } } } }, select: { id: true, name: true, email: true } })

// ── Tema ──

/** Açıklanan tema değiştirilemez; takımlar ona göre çalışmaya başlamıştır. */
export const saveTheme = (actor: Actor, { eventId, ...data }: z.infer<typeof themeSchema>) =>
  db.$transaction(async (tx) => {
    const event = await lockEvent(tx, actor, eventId)
    const old = await tx.jamTheme.findUnique({ where: { eventId } })
    const now = new Date()
    if (old && old.revealAt <= now) throw new AppError('CONFLICT', 'Tema açıklandı, artık değiştirilemez.')
    if (data.revealAt <= now) throw new AppError('INVALID', 'İşaretli alanları düzelt.', { revealAt: 'Geçmiş bir zaman seçilemez.' })
    if (data.revealAt >= event.jamEnds) throw new AppError('INVALID', 'İşaretli alanları düzelt.', { revealAt: 'Jam bitmeden önce olmalı.' })
    await tx.jamTheme.upsert({ where: { eventId }, create: { ...data, eventId }, update: data })
    // Temanın kendisi denetim kaydına yazılmaz; kaydı görebilen başka biri erken öğrenmesin.
    await audit({ actorId: actor.id, eventId, action: 'tema.kaydedildi', entity: 'Event', entityId: eventId, data: { aciklanma: data.revealAt.toISOString() } }, tx)
  })

/** Saat koşulu sorgunun içindedir: zamanı gelmeden tema sunucunun belleğine bile gelmez. */
export const getRevealedTheme = (eventId: string, now = new Date()) =>
  db.jamTheme.findFirst({ where: { eventId, revealAt: { lte: now } }, select: { title: true, description: true, revealAt: true } })
export const getThemeTime = async (eventId: string) => (await db.jamTheme.findUnique({ where: { eventId }, select: { revealAt: true } }))?.revealAt ?? null
export const getThemeForEdit = async (actor: Actor, eventId: string) => (can(actor.roles, 'event:edit', eventId) ? db.jamTheme.findUnique({ where: { eventId } }) : null)

// ── Kurallar ve süre ──

export const saveJamRules = (actor: Actor, { eventId, jamRules }: z.infer<typeof jamRulesSchema>) =>
  db.$transaction(async (tx) => {
    await lockEvent(tx, actor, eventId)
    await tx.event.update({ where: { id: eventId }, data: { jamRules } })
    await audit({ actorId: actor.id, eventId, action: 'jam.kurallar', entity: 'Event', entityId: eventId }, tx)
  })

/** Süre yalnızca uzatılır ve sonuç tarihini geçemez. Eski ve yeni bitiş kayıtta kalır. */
export const extendJam = (actor: Actor, { eventId, minutes, reason }: z.infer<typeof extendSchema>) =>
  db.$transaction(async (tx) => {
    const event = await lockEvent(tx, actor, eventId)
    const now = new Date()
    if (event.status !== 'PUBLISHED' || event.jamStarts > now) throw new AppError('CONFLICT', 'Jam başlamadan süre uzatılmaz. Bitiş tarihini etkinlik ayarlarından değiştir.')
    // Jam bittikten sonra uzatılırsa ek süre şu andan başlar.
    const afterEnds = new Date(Math.ceil((Math.max(+event.jamEnds, +now) + minutes * 60_000) / 60_000) * 60_000)
    if (afterEnds > event.resultsAt) throw new AppError('INVALID', 'İşaretli alanları düzelt.', { minutes: `Yeni bitiş, sonuç tarihini (${dayTime(event.resultsAt)}) geçiyor.` })
    if (event.voteOpens && afterEnds > event.voteOpens) throw new AppError('INVALID', 'İşaretli alanları düzelt.', { minutes: 'Halk oylaması bundan önce başlıyor. Önce oylama tarihini değiştir.' })
    // Biten jam yeniden açılırsa değerlendirilen veya yayındaki oyunlar değişebilirdi.
    if (await tx.game.count({ where: { eventId, OR: [{ publishedAt: { not: null } }, { reviews: { some: {} } }] } })) throw new AppError('CONFLICT', 'Oyunlar yayınlandığı veya değerlendirildiği için süre uzatılamaz. Gerekirse tek bir takıma ek süre ver.')
    const row = await tx.jamExtension.create({ data: { eventId, beforeEnds: event.jamEnds, afterEnds, reason, actorId: actor.id } })
    await tx.event.update({ where: { id: eventId }, data: { jamEnds: afterEnds } })
    await notify(tx, { event, template: 'uzatma', people: await people(tx, eventId), key: `uzatma:${row.id}`, path: `/panel/jam/${eventId}`, vars: { tarih: dayTime(afterEnds), ek: duration(minutes), gerekce: reason } })
    await audit({ actorId: actor.id, eventId, action: 'jam.uzatildi', entity: 'Event', entityId: eventId, data: { eski: event.jamEnds.toISOString(), yeni: afterEnds.toISOString() } }, tx)
    return afterEnds
  })
export const listExtensions = (eventId: string) => db.jamExtension.findMany({ where: { eventId }, orderBy: { createdAt: 'desc' }, include: { actor: { select: { name: true } } } })

/** Zamanlayıcı: açıklanan temayı bir kez duyurur. Temanın görünmesi buna bağlı değildir. */
export async function runThemeAnnouncements() {
  const due = await db.jamTheme.findMany({ where: { revealAt: { lte: new Date() }, announcedAt: null, event: { status: 'PUBLISHED' } }, include: { event: { select: { id: true, name: true } } } })
  for (const t of due) {
    await db.$transaction(async (tx) => {
      const { count } = await tx.jamTheme.updateMany({ where: { eventId: t.eventId, announcedAt: null }, data: { announcedAt: new Date() } })
      if (!count) return
      await notify(tx, { event: t.event, template: 'tema', people: await people(tx, t.eventId), key: `tema:${t.eventId}`, path: `/panel/jam/${t.eventId}`, vars: { tema: t.title, aciklama: t.description } })
    })
  }
  return due.length
}

// ── İzleme ──

/** Organizatör ve eğitmenler takımların nerede olduğunu tek tabloda görür. */
export async function getProgress(actor: Actor, eventId: string) {
  const role = campRole(actor.roles, eventId)
  if (role !== 'manage' && role !== 'teach') return []
  const teams = await db.team.findMany({
    where: { eventId, event: { teamsPublishedAt: { not: null } } }, orderBy: { number: 'asc' },
    include: { game: { select: { title: true, finalVersion: { select: { number: true, submittedAt: true } } } }, tasks: { select: { status: true, updatedAt: true } }, devlogs: { orderBy: { createdAt: 'desc' }, take: 1, select: { title: true, createdAt: true } }, _count: { select: { members: true, devlogs: true, supports: { where: { status: { not: 'RESOLVED' } } } } } },
  })
  return teams.map((t) => ({
    id: t.id, name: t.name, members: t._count.members, repo: !!t.repoUrl, devlogs: t._count.devlogs, last: t.devlogs[0] ?? null, support: t._count.supports,
    game: t.game, tasks: t.tasks.length, done: t.tasks.filter((x) => x.status === 'DONE').length,
    activeAt: new Date(Math.max(+t.createdAt, ...t.tasks.map((x) => +x.updatedAt), +(t.devlogs[0]?.createdAt ?? 0))),
  }))
}
