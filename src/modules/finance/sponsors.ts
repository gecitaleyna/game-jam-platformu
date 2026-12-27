import { assertSpace } from '@/server/quota'
import type { z } from 'zod'
import { audit } from '@/server/audit'
import { db, isUniqueViolation, type Tx } from '@/server/db'
import { AppError } from '@/server/errors'
import { toWebp } from '@/server/image'
import { can } from '@/server/permissions'
import { newKey, storage } from '@/server/storage'
import { lockEvent, type Actor } from '../event/admin'
import type { receiveSchema, sponsorSchema, supportSchema, tiersSchema } from './schema'

export const saveTiers = (actor: Actor, { eventId, liste }: z.infer<typeof tiersSchema>) =>
  db.$transaction(async (tx) => {
    await lockEvent(tx, actor, eventId)
    const existing = await tx.sponsorTier.findMany({ where: { eventId }, include: { _count: { select: { sponsors: true } } } })
    for (const t of existing.filter((t) => !liste.some((l) => l.id === t.id))) {
      if (t._count.sponsors) throw new AppError('CONFLICT', `“${t.name}” kategorisinde sponsor var. Önce sponsoru taşı.`)
      await tx.sponsorTier.delete({ where: { id: t.id } })
    }
    // Ad değiş tokuşunda benzersiz indekse takılmamak için önce geçici ad verilir.
    for (const t of existing) await tx.sponsorTier.updateMany({ where: { id: t.id }, data: { name: `#${t.id}` } })
    for (const [position, { id, name }] of liste.entries()) {
      if (id && !existing.some((t) => t.id === id)) throw new AppError('NOT_FOUND', 'Kategori bulunamadı.')
      if (id) await tx.sponsorTier.update({ where: { id }, data: { name, position } })
      else await tx.sponsorTier.create({ data: { eventId, name, position } })
    }
    await audit({ actorId: actor.id, eventId, action: 'sponsor.kategoriler', entity: 'Event', entityId: eventId }, tx)
  })

async function lockSponsor(tx: Tx, actor: Actor, id: string) {
  const s = await tx.sponsor.findUnique({ where: { id }, select: { eventId: true } })
  if (!s) throw new AppError('NOT_FOUND', 'Sponsor bulunamadı.')
  await lockEvent(tx, actor, s.eventId)
  return tx.sponsor.findUniqueOrThrow({ where: { id }, include: { supports: true } })
}

export async function saveSponsor(actor: Actor, { eventId, sponsorId, url, ...input }: z.infer<typeof sponsorSchema>) {
  try {
    return await db.$transaction(async (tx) => {
      await lockEvent(tx, actor, eventId)
      if (!(await tx.sponsorTier.count({ where: { id: input.tierId, eventId } }))) throw new AppError('INVALID', 'İşaretli alanları düzelt.', { tierId: 'Bir kategori seç.' })
      const data = { ...input, url: url || null }
      if (sponsorId && !(await tx.sponsor.count({ where: { id: sponsorId, eventId } }))) throw new AppError('NOT_FOUND', 'Sponsor bulunamadı.')
      const { id } = sponsorId ? await tx.sponsor.update({ where: { id: sponsorId }, data }) : await tx.sponsor.create({ data: { ...data, eventId } })
      await audit({ actorId: actor.id, eventId, action: sponsorId ? 'sponsor.guncellendi' : 'sponsor.eklendi', entity: 'Sponsor', entityId: id, data: { ad: input.name } }, tx)
      return id
    })
  } catch (e) {
    if (isUniqueViolation(e)) throw new AppError('CONFLICT', 'İşaretli alanları düzelt.', { name: 'Bu sponsor zaten ekli.' })
    throw e
  }
}

export const deleteSponsor = (actor: Actor, sponsorId: string) =>
  db.$transaction(async (tx) => {
    const s = await lockSponsor(tx, actor, sponsorId)
    // Teslim alınan para rapordan sessizce kaybolmasın.
    if (s.supports.some((x) => x.receivedAt)) throw new AppError('CONFLICT', 'Teslim alınan desteği olan sponsor silinemez. Sayfadan gizleyebilirsin.')
    await tx.sponsor.delete({ where: { id: s.id } })
    await audit({ actorId: actor.id, eventId: s.eventId, action: 'sponsor.silindi', entity: 'Sponsor', entityId: s.id, data: { ad: s.name } }, tx)
  })

export async function setSponsorLogo(actor: Actor, sponsorId: string, name: string, data: Uint8Array) {
  const s = await db.sponsor.findUnique({ where: { id: sponsorId }, select: { eventId: true } })
  if (!s || !can(actor.roles, 'event:edit', s.eventId)) throw new AppError('NOT_FOUND', 'Sponsor bulunamadı.')
  const image = await toWebp(data, 640)
  await assertSpace(actor.id, s.eventId, image.data.byteLength)
  const storageKey = newKey('gorsel')
  await storage.put(storageKey, image.data)
  return db.$transaction(async (tx) => {
    const { eventId } = await lockSponsor(tx, actor, sponsorId)
    const file = await tx.storedFile.create({ data: { ownerId: actor.id, eventId, kind: 'SPONSOR_LOGO', storageKey, originalName: name.slice(-120) || 'logo', mime: 'image/webp', size: image.data.byteLength, sha256: image.sha256 } })
    await tx.sponsor.update({ where: { id: sponsorId }, data: { logoId: file.id } })
    await audit({ actorId: actor.id, eventId, action: 'sponsor.logo', entity: 'Sponsor', entityId: sponsorId }, tx)
    return file.id
  })
}

export const addSupport = (actor: Actor, { sponsorId, kind, description, amount, received }: z.infer<typeof supportSchema>) =>
  db.$transaction(async (tx) => {
    const s = await lockSponsor(tx, actor, sponsorId)
    const row = await tx.sponsorSupport.create({ data: { sponsorId, kind, description, amountKurus: amount, receivedAt: received ? new Date() : null } })
    await audit({ actorId: actor.id, eventId: s.eventId, action: 'sponsor.destek_eklendi', entity: 'SponsorSupport', entityId: row.id, data: { sponsor: s.name, tur: kind, tutarKurus: amount, teslim: received } }, tx)
  })

async function lockSupport(tx: Tx, actor: Actor, id: string) {
  const row = await tx.sponsorSupport.findUnique({ where: { id }, select: { sponsorId: true } })
  if (!row) throw new AppError('NOT_FOUND', 'Destek bulunamadı.')
  const s = await lockSponsor(tx, actor, row.sponsorId)
  const support = s.supports.find((x) => x.id === id)
  if (!support) throw new AppError('NOT_FOUND', 'Destek bulunamadı.')
  return { ...support, eventId: s.eventId, sponsor: s.name }
}
export const receiveSupport = (actor: Actor, { supportId, on }: z.infer<typeof receiveSchema>) =>
  db.$transaction(async (tx) => {
    const s = await lockSupport(tx, actor, supportId)
    if (!!s.receivedAt === on) return
    await tx.sponsorSupport.update({ where: { id: supportId }, data: { receivedAt: on ? new Date() : null } })
    await audit({ actorId: actor.id, eventId: s.eventId, action: on ? 'sponsor.destek_alindi' : 'sponsor.destek_geri_alindi', entity: 'SponsorSupport', entityId: supportId, data: { sponsor: s.sponsor, tutarKurus: s.amountKurus } }, tx)
  })
export const deleteSupport = (actor: Actor, supportId: string) =>
  db.$transaction(async (tx) => {
    const s = await lockSupport(tx, actor, supportId)
    if (s.receivedAt) throw new AppError('CONFLICT', 'Teslim alınan destek silinemez. Önce teslimi geri al.')
    await tx.sponsorSupport.delete({ where: { id: supportId } })
    await audit({ actorId: actor.id, eventId: s.eventId, action: 'sponsor.destek_silindi', entity: 'SponsorSupport', entityId: supportId, data: { sponsor: s.sponsor, tutarKurus: s.amountKurus } }, tx)
  })

export async function getSponsorBoard(actor: Actor, eventId: string) {
  if (!can(actor.roles, 'event:edit', eventId)) return null
  return db.sponsorTier.findMany({ where: { eventId }, orderBy: { position: 'asc' }, include: { sponsors: { orderBy: { createdAt: 'asc' }, include: { supports: { orderBy: { createdAt: 'asc' } } } } } })
}
