import type { InputKind } from '@/generated/prisma/enums'
import type { z } from 'zod'
import { audit } from '@/server/audit'
import { db, type Tx } from '@/server/db'
import { AppError } from '@/server/errors'
import { can } from '@/server/permissions'
import { dayTime } from '@/ui/format'
import { lockEvent, type Actor } from '../event/admin'
import { INPUT_LIMIT, type inputTypesSchema, type myInputsSchema } from './schema'
import { notify } from '../notify/notify'

type Dates = { status: string; inputsDue: Date | null; campEnds: Date; teamsPublishedAt: Date | null }
export const inputsDueAt = (e: Pick<Dates, 'inputsDue' | 'campEnds'>) => e.inputsDue ?? e.campEnds
export const inputsOpen = (e: Dates, now = new Date()) => e.status === 'PUBLISHED' && !e.teamsPublishedAt && inputsDueAt(e) > now

/** Yanıtlanmış tür silinmez, türü değişmez; sayısı yazılmış girdilerin altına inmez. */
export const saveInputTypes = (actor: Actor, { eventId, inputsDue, liste }: z.infer<typeof inputTypesSchema>) =>
  db.$transaction(async (tx) => {
    const event = await lockEvent(tx, actor, eventId)
    if (inputsDue && inputsDue > event.jamStarts) throw new AppError('INVALID', 'İşaretli alanları düzelt.', { inputsDue: 'Son tarih jam başlamadan önce olmalı.' })
    const existing = await tx.inputType.findMany({ where: { eventId }, include: { entries: { select: { slot: true } } } })
    const keep = new Set(liste.map((t) => t.id))
    for (const t of existing.filter((t) => !keep.has(t.id))) {
      if (t.entries.length) throw new AppError('CONFLICT', `“${t.label}” girdisine yanıt verilmiş, silinemez.`)
      await tx.inputType.delete({ where: { id: t.id } })
    }
    for (const [position, { id, ...row }] of liste.entries()) {
      const old = existing.find((t) => t.id === id)
      if (id && !old) throw new AppError('NOT_FOUND', 'Girdi türü bulunamadı.')
      if (old?.entries.length && old.kind !== row.kind) throw new AppError('INVALID', 'İşaretli alanları düzelt.', { [`liste.${position}.kind`]: 'Yanıt verilmiş girdinin türü değiştirilemez.' })
      if (old?.entries.some((e) => e.slot >= row.count)) throw new AppError('INVALID', 'İşaretli alanları düzelt.', { [`liste.${position}.count`]: 'Yazılmış girdiler var, sayı düşürülemez.' })
      if (old) await tx.inputType.update({ where: { id: old.id }, data: { ...row, position } })
      else await tx.inputType.create({ data: { ...row, position, eventId } })
    }
    await tx.event.update({ where: { id: eventId }, data: { inputsDue } })
    await audit({ actorId: actor.id, eventId, action: 'girdi.turleri', entity: 'Event', entityId: eventId, data: { turler: liste.map((t) => `${t.count} ${t.label}`) } }, tx)
  })

const problem = (kind: InputKind, v: string) =>
  kind === 'COLOR' ? (/^#[0-9a-f]{6}$/i.test(v) ? null : 'Geçerli bir renk seç.') : v.length > INPUT_LIMIT[kind] ? `En fazla ${INPUT_LIMIT[kind]} karakter yaz.` : null

/** Eksik girdiyle de kaydedilir; son tarihe kadar tamamlanabilir. */
export async function saveMyInputs(actor: Actor, { eventId, entries }: z.infer<typeof myInputsSchema>) {
  if (!can(actor.roles, 'event:participate', eventId)) throw new AppError('NOT_FOUND', 'Etkinlik bulunamadı.')
  return db.$transaction(async (tx) => {
    // Paylaşımlı kilit: takımlar yayınlanırken son anda gelen değişiklik araya giremez.
    await tx.$queryRaw`SELECT 1 FROM "Event" WHERE "id" = ${eventId}::uuid FOR SHARE`
    const event = await tx.event.findUniqueOrThrow({ where: { id: eventId }, include: { inputTypes: true } })
    if (!inputsOpen(event)) throw new AppError('CONFLICT', event.teamsPublishedAt ? 'Takımlar açıklandığı için girdiler değiştirilemez.' : 'Girdiler için son tarih geçti.')
    const errors: Record<string, string> = {}
    for (const e of entries) {
      const type = event.inputTypes.find((t) => t.id === e.typeId)
      if (!type || e.slot >= type.count) throw new AppError('NOT_FOUND', 'Girdi alanı bulunamadı.')
      const message = e.value && problem(type.kind, e.value)
      if (message) errors[e.name] = message
    }
    if (Object.keys(errors).length) throw new AppError('INVALID', 'İşaretli alanları düzelt.', errors)
    for (const { typeId, slot, value } of entries) {
      const key = { typeId, slot, userId: actor.id }
      if (value) await tx.inputEntry.upsert({ where: { typeId_userId_slot: key }, create: { ...key, value }, update: { value } })
      else await tx.inputEntry.deleteMany({ where: key })
    }
    const total = event.inputTypes.reduce((n, t) => n + t.count, 0)
    return { missing: total - (await tx.inputEntry.count({ where: { userId: actor.id, type: { eventId } } })) }
  })
}

const types = (tx: Tx, eventId: string) => tx.inputType.findMany({ where: { eventId }, orderBy: { position: 'asc' } })

/** Katılımcı yalnızca kendi girdilerini alır; başkasınınkini isteyecek bir parametre yoktur. */
export async function getMyInputs(actor: Actor, eventId: string) {
  if (!can(actor.roles, 'event:participate', eventId)) return null
  return { types: await types(db, eventId), entries: await db.inputEntry.findMany({ where: { userId: actor.id, type: { eventId } } }) }
}

/** Yalnızca verilen kişilerin girdileri. Çağıran, takım erişimini önce denetlemiş olmalıdır. */
export const inputsOf = async (eventId: string, userIds: string[]) => ({
  types: await types(db, eventId), entries: await db.inputEntry.findMany({ where: { userId: { in: userIds }, type: { eventId } }, orderBy: { slot: 'asc' } }),
})

async function status(tx: Tx, eventId: string) {
  const [all, people] = await Promise.all([
    types(tx, eventId),
    tx.user.findMany({ where: { roles: { some: { eventId, role: 'PARTICIPANT' } } }, orderBy: { name: 'asc' }, select: { id: true, name: true, email: true, _count: { select: { inputs: { where: { type: { eventId } } } } } } }),
  ])
  const total = all.reduce((n, t) => n + t.count, 0)
  return { total, people: people.map(({ _count, ...p }) => ({ ...p, done: _count.inputs })) }
}

/** Organizatör kimin eksiği olduğunu görür; içerikleri takımlar açıklanınca takım sayfasında okur. */
export async function getInputStatus(actor: Actor, eventId: string) {
  return can(actor.roles, 'event:edit', eventId) ? status(db, eventId) : null
}

/** Eksiği olanlara günde en fazla bir hatırlatma gider. */
async function remind(tx: Tx, event: { id: string; name: string; inputsDue: Date | null; campEnds: Date }) {
  const { total, people } = await status(tx, event.id)
  const missing = people.filter((p) => p.done < total)
  return notify(tx, {
    event, template: 'girdi', people: missing, key: `girdi:${event.id}:${new Date().toISOString().slice(0, 10)}`, path: `/panel/jam/${event.id}/girdiler`,
    vars: (p) => ({ sayi: String(total - missing.find((m) => m.id === p.id)!.done), tarih: dayTime(inputsDueAt(event)) }),
  })
}
export const remindMissing = (actor: Actor, eventId: string) =>
  db.$transaction(async (tx) => {
    const event = await lockEvent(tx, actor, eventId)
    if (!inputsOpen(event)) throw new AppError('CONFLICT', 'Girdiler kapandığı için hatırlatma gönderilemez.')
    return remind(tx, event)
  })

/** Zamanlayıcı: son tarihe az kalınca (etkinliğin hatırlatma ayarı) eksikleri hatırlatır. */
export async function runInputReminders() {
  const events = (await db.event.findMany({ where: { status: 'PUBLISHED', teamsPublishedAt: null, campStarts: { lte: new Date() }, jamStarts: { gt: new Date() } } })).filter((e) => inputsOpen(e) && +inputsDueAt(e) - Date.now() < e.reminderHours * 3_600_000)
  for (const e of events) await db.$transaction((tx) => remind(tx, e))
  return events.length
}
