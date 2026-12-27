import type { z } from 'zod'
import type { Prisma } from '@/generated/prisma/client'
import type { Audience, Role } from '@/generated/prisma/enums'
import { audit } from '@/server/audit'
import { db, type Tx } from '@/server/db'
import { env } from '@/server/env'
import { AppError } from '@/server/errors'
import { can, eventScope } from '@/server/permissions'
import { lockEvent, type Actor } from '../event/admin'
import type { announcementSchema, reminderSchema } from './schema'

const NOT_FOUND = () => new AppError('NOT_FOUND', 'Duyuru bulunamadı.')

/** Etkinliğin seçilen gruplarındaki etkin hesaplar. İki gruba birden giren kişi bir kez gelir. */
const audienceWhere = (eventId: string, audience: Audience[]): Prisma.UserWhereInput => ({
  status: 'ACTIVE',
  OR: [
    { roles: { some: { eventId, role: { in: audience.filter((a): a is Exclude<Audience, 'APPLICANT'> => a !== 'APPLICANT') } } } },
    ...(audience.includes('APPLICANT') ? [{ applications: { some: { eventId, status: { not: 'DRAFT' as const } } } }] : []),
  ],
})

/**
 * Duyuruyu bir kez dağıtır. Koşullu güncelleme satırı sahiplenir: zamanlayıcı ile organizatör aynı
 * anda çalışsa da yalnızca biri dağıtır. Taslak veya arşivdeki etkinliğin duyurusu dağıtılmaz.
 */
async function deliver(tx: Tx, id: string) {
  const { count } = await tx.announcement.updateMany({ where: { id, sentAt: null, withdrawnAt: null, publishAt: { lte: new Date() }, event: { status: 'PUBLISHED' } }, data: { sentAt: new Date() } })
  if (!count) return null
  const a = await tx.announcement.findUniqueOrThrow({ where: { id }, include: { event: { select: { name: true } } } })
  const people = await tx.user.findMany({ where: audienceWhere(a.eventId, a.audience), select: { id: true, name: true, email: true } })
  await tx.notification.createMany({ data: people.map((p) => ({ userId: p.id, eventId: a.eventId, announcementId: id, key: `duyuru:${id}`, title: a.title, body: a.body, path: `/panel/duyurular#d-${id}` })), skipDuplicates: true })
  if (a.byMail) {
    await tx.emailOutbox.createMany({
      data: people.map((p) => ({ eventId: a.eventId, dedupeKey: `duyuru:${id}:${p.id}`, recipient: p.email, subject: `${a.title.replace(/\s+/g, ' ')} (${a.event.name})`, body: `Merhaba ${p.name},\n\n${a.body}\n\nPanelde aç: ${env().APP_URL}/panel/duyurular` })),
      skipDuplicates: true,
    })
  }
  return people.length
}

/** Dağıtılmamış duyuru düzenlenebilir; tarih boşsa hemen dağıtılır. */
export const saveAnnouncement = (actor: Actor, { eventId, announcementId, data, publishAt }: z.infer<typeof announcementSchema>) =>
  db.$transaction(async (tx) => {
    const event = await lockEvent(tx, actor, eventId)
    if (event.status !== 'PUBLISHED') throw new AppError('CONFLICT', 'Duyuru göndermek için önce etkinliği yayınla.')
    if (publishAt && publishAt <= new Date()) throw new AppError('INVALID', 'İşaretli alanları düzelt.', { publishAt: 'Gelecekte bir zaman seç ya da hemen göndermek için boş bırak.' })
    const row = { ...data, publishAt: publishAt ?? new Date() }
    let id = announcementId
    if (id) {
      const { count } = await tx.announcement.updateMany({ where: { id, eventId, sentAt: null, withdrawnAt: null }, data: row })
      if (!count) throw new AppError('CONFLICT', 'Bu duyuru dağıtıldı, artık değiştirilemez. Gerekirse geri çekip yenisini yaz.')
    } else id = (await tx.announcement.create({ data: { ...row, eventId, authorId: actor.id } })).id
    await audit({ actorId: actor.id, eventId, action: announcementId ? 'duyuru.duzenlendi' : 'duyuru.yazildi', entity: 'Announcement', entityId: id, data: { baslik: data.title, kime: data.audience } }, tx)
    return publishAt ? null : await deliver(tx, id)
  })

/** Dağıtılmamışsa silinir. Dağıtılmışsa panelden ve henüz gitmemiş e-postalardan kaldırılır, kaydı kalır. */
export async function withdrawAnnouncement(actor: Actor, id: string) {
  const found = await db.announcement.findUnique({ where: { id }, select: { eventId: true } })
  if (!found) throw NOT_FOUND()
  return db.$transaction(async (tx) => {
    await lockEvent(tx, actor, found.eventId)
    const a = await tx.announcement.findUnique({ where: { id } })
    if (!a || a.withdrawnAt) throw NOT_FOUND()
    if (a.sentAt) {
      await tx.announcement.update({ where: { id }, data: { withdrawnAt: new Date() } })
      await tx.notification.deleteMany({ where: { announcementId: id } })
      await tx.emailOutbox.deleteMany({ where: { eventId: a.eventId, dedupeKey: { startsWith: `duyuru:${id}:` }, status: 'PENDING' } })
    } else await tx.announcement.delete({ where: { id } })
    await audit({ actorId: actor.id, eventId: a.eventId, action: 'duyuru.geri_cekildi', entity: 'Announcement', entityId: id, data: { baslik: a.title } }, tx)
    return !!a.sentAt
  })
}

/** Zamanlayıcı: vakti gelen duyuruları dağıtır. */
export async function runAnnouncements() {
  const due = await db.announcement.findMany({ where: { sentAt: null, withdrawnAt: null, publishAt: { lte: new Date() }, event: { status: 'PUBLISHED' } }, select: { id: true } })
  let sent = 0
  for (const { id } of due) if ((await db.$transaction((tx) => deliver(tx, id), { timeout: 20_000 })) !== null) sent++
  return sent
}

/** Organizatör listesi: kaç kişiye gitti, kaçı okudu. */
export async function listAnnouncements(actor: Actor, eventId: string) {
  if (!can(actor.roles, 'event:edit', eventId)) return []
  const rows = await db.announcement.findMany({ where: { eventId }, orderBy: { publishAt: 'desc' }, take: 50, include: { author: { select: { name: true } }, _count: { select: { notifications: true } } } })
  const read = new Map((await db.notification.groupBy({ by: ['announcementId'], where: { announcementId: { in: rows.map((r) => r.id) }, readAt: { not: null } }, _count: true })).map((r) => [r.announcementId, r._count]))
  return rows.map(({ _count, ...r }) => ({ ...r, total: _count.notifications, read: read.get(r.id) ?? 0 }))
}

/** Açılmış mı kararı tarihe bakar; zamanlayıcı gecikse de duyuru vaktinde görünür. */
const live = () => ({ withdrawnAt: null, publishAt: { lte: new Date() }, event: { status: { in: ['PUBLISHED' as const, 'ARCHIVED' as const] } } })

/** Kişinin rolüne ve başvurusuna göre görebildiği duyurular. Sonradan katılan kişi eskileri de okur. */
export async function myAnnouncements(actor: Actor, take = 50) {
  const byEvent = new Map<string, Audience[]>()
  const add = (eventId: string, a: Audience) => byEvent.set(eventId, [...(byEvent.get(eventId) ?? []), a])
  for (const r of actor.roles) if (r.eventId) add(r.eventId, r.role as Exclude<Role, 'SYSTEM_ADMIN'>)
  for (const a of await db.application.findMany({ where: { userId: actor.id, status: { not: 'DRAFT' } }, select: { eventId: true } })) add(a.eventId, 'APPLICANT')
  const all = eventScope(actor.roles, 'event:edit') === 'all'
  if (!all && !byEvent.size) return []
  return db.announcement.findMany({
    where: { ...live(), ...(!all && { OR: [...byEvent].map(([eventId, audience]) => ({ eventId, audience: { hasSome: audience } })) }) },
    orderBy: { publishAt: 'desc' }, take, include: { event: { select: { name: true } }, author: { select: { name: true } }, notifications: { where: { userId: actor.id }, select: { readAt: true } } },
  })
}

/** Etkinliğin herkese açık sayfasında gösterilenler. */
export const publicAnnouncements = (eventId: string) => db.announcement.findMany({ where: { ...live(), eventId, onEventPage: true }, orderBy: { publishAt: 'desc' }, take: 5, select: { id: true, title: true, body: true, publishAt: true } })

export const saveReminder = (actor: Actor, { eventId, reminderHours }: z.infer<typeof reminderSchema>) =>
  db.$transaction(async (tx) => {
    await lockEvent(tx, actor, eventId)
    await tx.event.update({ where: { id: eventId }, data: { reminderHours } })
    await audit({ actorId: actor.id, eventId, action: 'hatirlatma.ayar', entity: 'Event', entityId: eventId, data: { saat: reminderHours } }, tx)
  })
