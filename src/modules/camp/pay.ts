import type { TeachingRole } from '@/generated/prisma/enums'
import type { z } from 'zod'
import { audit } from '@/server/audit'
import { db, type Tx } from '@/server/db'
import { AppError } from '@/server/errors'
import { can } from '@/server/permissions'
import { lockEvent, type Actor } from '../event/admin'
import type { approveSchema, correctSchema, paySchema, ratesSchema, reportSchema, undoPaySchema } from './schema'

type Rate = { role: TeachingRole; userId: string | null; hourlyKurus: number }

/** Öncelik: bu eğitime özel ücret, kişinin tarifesi, görevin genel tarifesi. */
export function resolveRate(staff: { role: TeachingRole; userId: string; hourlyKurus: number | null }, rates: Rate[]) {
  return staff.hourlyKurus ?? rates.find((r) => r.role === staff.role && r.userId === staff.userId)?.hourlyKurus ?? rates.find((r) => r.role === staff.role && r.userId === null)?.hourlyKurus ?? null
}
export const amountOf = (minutes: number, hourlyKurus: number) => Math.round((minutes * hourlyKurus) / 60)

export const saveRates = (actor: Actor, { eventId, liste, ...defaults }: z.infer<typeof ratesSchema>) =>
  db.$transaction(async (tx) => {
    await lockEvent(tx, actor, eventId)
    const rows = liste.map((r) => ({ eventId, role: r.kisi.split(':')[0] as TeachingRole, userId: r.kisi.split(':')[1]!, hourlyKurus: r.ucret }))
    const team = await tx.roleAssignment.findMany({ where: { eventId, role: { in: ['INSTRUCTOR', 'ASSISTANT'] } } })
    const taught = await tx.trainingStaff.findMany({ where: { training: { eventId } }, select: { userId: true, role: true } })
    const i = rows.findIndex((r) => ![...team, ...taught].some((t) => t.userId === r.userId && t.role === r.role))
    if (i >= 0) throw new AppError('INVALID', 'İşaretli alanları düzelt.', { [`liste.${i}.kisi`]: 'Bu kişi etkinliğin ekibinde değil.' })
    await tx.payRate.deleteMany({ where: { eventId } })
    await tx.payRate.createMany({ data: [...rows, ...(['INSTRUCTOR', 'ASSISTANT'] as const).flatMap((role) => (defaults[role] === null ? [] : [{ eventId, role, userId: null, hourlyKurus: defaults[role] }]))] })
    await audit({ actorId: actor.id, eventId, action: 'ucret.tarife', entity: 'Event', entityId: eventId, data: { genel: defaults, kisi: rows.map(({ role, userId, hourlyKurus }) => ({ role, userId, hourlyKurus })) } }, tx)
  })

/** Gerçekleşen süreyi eğitmen kendisi için, organizatör herkes için bildirir. Onaydan sonra yalnızca düzeltme yapılır. */
export async function reportMinutes(actor: Actor, { staffId, minutes }: z.infer<typeof reportSchema>) {
  await db.$transaction(async (tx) => {
    const s = await tx.trainingStaff.findUnique({ where: { id: staffId }, include: { training: { include: { event: { select: { status: true } } } } } })
    const manage = !!s && can(actor.roles, 'event:edit', s.training.eventId)
    if (!s || !(manage || (s.userId === actor.id && can(actor.roles, 'camp:teach', s.training.eventId)))) throw new AppError('NOT_FOUND', 'Kayıt bulunamadı.')
    if (s.training.event.status === 'ARCHIVED') throw new AppError('CONFLICT', 'Arşivlenen etkinlik değiştirilemez.')
    if (s.training.status === 'CANCELLED') throw new AppError('CONFLICT', 'İptal edilen eğitim için süre bildirilemez.')
    if (s.training.endsAt > new Date()) throw new AppError('CONFLICT', 'Süre, eğitim bitince bildirilir.')
    await tx.earning.createMany({ data: { staffId, actualMinutes: minutes }, skipDuplicates: true })
    const { count } = await tx.earning.updateMany({ where: { staffId, status: 'PENDING' }, data: { actualMinutes: minutes } })
    if (!count) throw new AppError('CONFLICT', 'Onaylanan hakedişin süresi değiştirilemez. Düzeltme gerekir.')
    await audit({ actorId: actor.id, eventId: s.training.eventId, action: 'hakedis.sure', entity: 'TrainingStaff', entityId: staffId, data: { dakika: minutes } }, tx)
  })
}

/** Etkinliği ve hakedişi kilitler. Kişi kendi hakedişi üzerinde karar veremez. */
async function lockEarning(tx: Tx, actor: Actor, id: string) {
  const found = await tx.earning.findUnique({ where: { id }, select: { staff: { select: { training: { select: { eventId: true } } } } } })
  if (!found) throw new AppError('NOT_FOUND', 'Hakediş bulunamadı.')
  const { eventId } = found.staff.training
  await lockEvent(tx, actor, eventId)
  await tx.$queryRaw`SELECT 1 FROM "Earning" WHERE "id" = ${id}::uuid FOR UPDATE`
  const earning = await tx.earning.findUniqueOrThrow({ where: { id }, include: { staff: true } })
  if (earning.staff.userId === actor.id) throw new AppError('FORBIDDEN', 'Kendi hakedişin için işlem yapamazsın. Başka bir organizatör yapmalı.')
  return { ...earning, eventId }
}

/** Tutar onay anında hesaplanıp kopyalanır; sonraki tarife değişikliği bu kaydı etkilemez. */
export async function approveEarning(actor: Actor, { earningId, minutes }: z.infer<typeof approveSchema>) {
  await db.$transaction(async (tx) => {
    const e = await lockEarning(tx, actor, earningId)
    if (e.status !== 'PENDING') throw new AppError('CONFLICT', 'Bu hakediş zaten onaylı.')
    const hourlyKurus = resolveRate(e.staff, await tx.payRate.findMany({ where: { eventId: e.eventId } }))
    if (hourlyKurus === null) throw new AppError('CONFLICT', 'Bu kişi için saatlik ücret yok. Önce tarifeyi gir.')
    const amountKurus = amountOf(minutes, hourlyKurus)
    await tx.earning.update({ where: { id: e.id }, data: { status: 'APPROVED', approvedMinutes: minutes, hourlyKurus, amountKurus, approvedById: actor.id, approvedAt: new Date() } })
    await audit({ actorId: actor.id, eventId: e.eventId, action: 'hakedis.onaylandi', entity: 'Earning', entityId: e.id, data: { bildirilen: e.actualMinutes, onaylanan: minutes, hourlyKurus, amountKurus } }, tx)
  })
}

export async function correctEarning(actor: Actor, { earningId, minutes, hourly, reason }: z.infer<typeof correctSchema>) {
  await db.$transaction(async (tx) => {
    const e = await lockEarning(tx, actor, earningId)
    if (e.status === 'PAID') throw new AppError('CONFLICT', 'Ödenen hakediş düzeltilemez. Önce ödemeyi geri al.')
    if (e.status === 'PENDING') throw new AppError('CONFLICT', 'Bu hakediş henüz onaylanmadı.')
    const next = { approvedMinutes: minutes, hourlyKurus: hourly, amountKurus: amountOf(minutes, hourly) }
    if (next.approvedMinutes === e.approvedMinutes && next.hourlyKurus === e.hourlyKurus) throw new AppError('CONFLICT', 'Değişen bir şey yok.')
    await tx.earningCorrection.create({
      data: { earningId: e.id, actorId: actor.id, reason, beforeMinutes: e.approvedMinutes!, beforeHourly: e.hourlyKurus!, beforeAmount: e.amountKurus!, afterMinutes: minutes, afterHourly: hourly, afterAmount: next.amountKurus },
    })
    await tx.earning.update({ where: { id: e.id }, data: next })
    await audit({ actorId: actor.id, eventId: e.eventId, action: 'hakedis.duzeltildi', entity: 'Earning', entityId: e.id, data: next }, tx)
  })
}

export async function markPaid(actor: Actor, { earningId, paidAt, note }: z.infer<typeof paySchema>) {
  await db.$transaction(async (tx) => {
    const e = await lockEarning(tx, actor, earningId)
    if (e.status !== 'APPROVED') throw new AppError('CONFLICT', e.status === 'PAID' ? 'Bu ödeme zaten kayıtlı.' : 'Önce hakedişi onayla.')
    await tx.earning.update({ where: { id: e.id }, data: { status: 'PAID', paidAt, paymentNote: note || null } })
    await audit({ actorId: actor.id, eventId: e.eventId, action: 'hakedis.odendi', entity: 'Earning', entityId: e.id, data: { tarih: paidAt.toISOString(), amountKurus: e.amountKurus } }, tx)
  })
}

export async function undoPayment(actor: Actor, { earningId, reason }: z.infer<typeof undoPaySchema>) {
  await db.$transaction(async (tx) => {
    const e = await lockEarning(tx, actor, earningId)
    if (e.status !== 'PAID') throw new AppError('CONFLICT', 'Kayıtlı bir ödeme yok.')
    await tx.earning.update({ where: { id: e.id }, data: { status: 'APPROVED', paidAt: null, paymentNote: null } })
    await audit({ actorId: actor.id, eventId: e.eventId, action: 'hakedis.odeme_geri_alindi', entity: 'Earning', entityId: e.id, data: { gerekce: reason, eskiTarih: e.paidAt!.toISOString() } }, tx)
  })
}

// ── Okuma ──

const VIEW = {
  user: { select: { id: true, name: true } },
  training: { select: { id: true, title: true, startsAt: true, endsAt: true, eventId: true, event: { select: { name: true } } } },
  earning: { include: { corrections: { orderBy: { createdAt: 'asc' as const }, include: { actor: { select: { name: true } } } } } },
}
export const plannedMinutes = (t: { startsAt: Date; endsAt: Date }) => Math.round((+t.endsAt - +t.startsAt) / 60_000)

export async function getPayBoard(actor: Actor, eventId: string) {
  if (!can(actor.roles, 'event:edit', eventId)) return null
  const event = await db.event.findUnique({ where: { id: eventId } })
  if (!event) return null
  const [rates, staff, team] = await Promise.all([
    db.payRate.findMany({ where: { eventId }, include: { user: { select: { name: true } } } }),
    db.trainingStaff.findMany({ where: { training: { eventId, status: 'PLANNED' } }, include: VIEW, orderBy: { training: { startsAt: 'asc' } } }),
    listTeam(eventId),
  ])
  const rows = staff.map((s) => ({ ...s, planned: plannedMinutes(s.training), rate: resolveRate(s, rates) }))
  const people = [...new Map(rows.map((r) => [r.userId, r.user.name]))].map(([id, name]) => {
    const own = rows.filter((r) => r.userId === id)
    const fixed = own.filter((r) => r.earning && r.earning.status !== 'PENDING')
    const sum = (list: typeof own) => list.reduce((n, r) => n + r.earning!.amountKurus!, 0)
    return { id, name, minutes: fixed.reduce((n, r) => n + r.earning!.approvedMinutes!, 0), amount: sum(fixed), paid: sum(fixed.filter((r) => r.earning!.status === 'PAID')) }
  }).sort((a, b) => a.name.localeCompare(b.name, 'tr'))
  return { event, rates, team, rows, people, total: people.reduce((n, p) => n + p.amount, 0), paid: people.reduce((n, p) => n + p.paid, 0) }
}

/** Sorgu her zaman oturumdaki kişiyle sınırlıdır; başkasının ücretini isteyecek bir parametre yoktur. */
export async function listOwnEarnings(userId: string) {
  const staff = await db.trainingStaff.findMany({ where: { userId, training: { status: 'PLANNED', event: { status: { not: 'DRAFT' } } } }, include: VIEW, orderBy: { training: { startsAt: 'desc' } } })
  const rates = await db.payRate.findMany({ where: { eventId: { in: staff.map((s) => s.training.eventId) }, OR: [{ userId }, { userId: null }] } })
  return staff.map((s) => ({ ...s, planned: plannedMinutes(s.training), rate: resolveRate(s, rates.filter((r) => r.eventId === s.training.eventId)) }))
}

export const listTeam = (eventId: string) =>
  db.roleAssignment.findMany({ where: { eventId, role: { in: ['ORGANIZER', 'INSTRUCTOR', 'ASSISTANT', 'JUDGE'] } }, include: { user: { select: { id: true, name: true, email: true, status: true, passwordHash: true } } }, orderBy: [{ role: 'asc' }, { user: { name: 'asc' } }] })
    .then((rows) => rows.map(({ user: { passwordHash, ...user }, ...r }) => ({ ...r, user: { ...user, ready: !!passwordHash && user.status === 'ACTIVE' } })))
