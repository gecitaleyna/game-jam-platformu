import type { z } from 'zod'
import { audit } from '@/server/audit'
import { db, type Tx } from '@/server/db'
import { AppError } from '@/server/errors'
import { can } from '@/server/permissions'
import { lockEvent, type Actor } from '../event/admin'
import type { allocateSchema, equipmentSchema, mealSchema, placeSchema, workspacesSchema } from './schema'

const seated = (w: { teams: { team: { _count: { members: number } } }[] }) => w.teams.reduce((n, t) => n + t.team._count.members, 0)
const withTeams = { teams: { include: { team: { select: { name: true, _count: { select: { members: true } } } } } } } as const

export const saveWorkspaces = (actor: Actor, { eventId, liste }: z.infer<typeof workspacesSchema>) =>
  db.$transaction(async (tx) => {
    await lockEvent(tx, actor, eventId)
    const existing = await tx.workspace.findMany({ where: { eventId }, include: { ...withTeams, _count: { select: { equipment: { where: { returnedAt: null } } } } } })
    for (const w of existing) {
      const next = liste.find((l) => l.id === w.id)
      if (!next && (w.teams.length || w._count.equipment)) throw new AppError('CONFLICT', `“${w.name}” kullanımda. Önce takımları ve ekipmanı başka yere al.`)
      if (next && next.capacity < seated(w)) throw new AppError('CONFLICT', `“${w.name}” alanında ${seated(w)} kişi var; kapasite bundan az olamaz.`)
      if (!next) await tx.workspace.delete({ where: { id: w.id } })
      else await tx.workspace.update({ where: { id: w.id }, data: { name: `#${w.id}` } })
    }
    for (const { id, ...data } of liste) {
      if (id && !existing.some((w) => w.id === id)) throw new AppError('NOT_FOUND', 'Alan bulunamadı.')
      if (id) await tx.workspace.update({ where: { id }, data })
      else await tx.workspace.create({ data: { ...data, eventId } })
    }
    await audit({ actorId: actor.id, eventId, action: 'alan.kaydedildi', entity: 'Event', entityId: eventId, data: { alan: liste.length } }, tx)
  })

export const placeTeam = (actor: Actor, { eventId, teamId, workspaceId }: z.infer<typeof placeSchema>) =>
  db.$transaction(async (tx) => {
    await lockEvent(tx, actor, eventId)
    const team = await tx.team.findFirst({ where: { id: teamId, eventId }, include: { _count: { select: { members: true } } } })
    if (!team) throw new AppError('NOT_FOUND', 'Takım bulunamadı.')
    if (!workspaceId) await tx.workspaceTeam.deleteMany({ where: { teamId } })
    else {
      const w = await tx.workspace.findFirst({ where: { id: workspaceId, eventId }, include: withTeams })
      if (!w) throw new AppError('NOT_FOUND', 'Alan bulunamadı.')
      const others = seated({ teams: w.teams.filter((t) => t.teamId !== teamId) })
      if (others + team._count.members > w.capacity) throw new AppError('CONFLICT', `“${w.name}” ${w.capacity} kişilik; ${Math.max(0, w.capacity - others)} yer kaldı, takım ${team._count.members} kişi.`)
      await tx.workspaceTeam.upsert({ where: { teamId }, create: { teamId, workspaceId, eventId }, update: { workspaceId } })
    }
    await audit({ actorId: actor.id, eventId, action: 'alan.takim', entity: 'Team', entityId: teamId, data: { alan: workspaceId || null } }, tx)
  })

const outOf = (tx: Tx, equipmentId: string) => tx.equipmentAllocation.aggregate({ where: { equipmentId, returnedAt: null }, _sum: { quantity: true } }).then((r) => r._sum.quantity ?? 0)

export const saveEquipment = (actor: Actor, { eventId, liste }: z.infer<typeof equipmentSchema>) =>
  db.$transaction(async (tx) => {
    await lockEvent(tx, actor, eventId)
    const existing = await tx.equipment.findMany({ where: { eventId } })
    for (const e of existing) {
      const next = liste.find((l) => l.id === e.id)
      const used = await outOf(tx, e.id)
      if (!next && used) throw new AppError('CONFLICT', `“${e.name}” dağıtılmış. Silmeden önce geri al.`)
      if (next && next.quantity < used) throw new AppError('CONFLICT', `“${e.name}” ekipmanından ${used} adet dağıtılmış; adet bundan az olamaz.`)
      if (!next) await tx.equipment.delete({ where: { id: e.id } })
      else await tx.equipment.update({ where: { id: e.id }, data: { name: `#${e.id}` } })
    }
    for (const { id, ...data } of liste) {
      if (id && !existing.some((e) => e.id === id)) throw new AppError('NOT_FOUND', 'Ekipman bulunamadı.')
      if (id) await tx.equipment.update({ where: { id }, data })
      else await tx.equipment.create({ data: { ...data, eventId } })
    }
    await audit({ actorId: actor.id, eventId, action: 'ekipman.kaydedildi', entity: 'Event', entityId: eventId, data: { kalem: liste.length } }, tx)
  })

/** Uygulama kilidi anlaşılır hata verir; veritabanı tetikleyicisi aynı kuralı ikinci kez korur. */
export const allocate = (actor: Actor, { equipmentId, target, quantity }: z.infer<typeof allocateSchema>) =>
  db.$transaction(async (tx) => {
    const found = await tx.equipment.findUnique({ where: { id: equipmentId }, select: { eventId: true } })
    if (!found) throw new AppError('NOT_FOUND', 'Ekipman bulunamadı.')
    const { eventId } = found
    await lockEvent(tx, actor, eventId)
    const e = await tx.equipment.findUniqueOrThrow({ where: { id: equipmentId } })
    const [kind, id] = target.split(':') as ['takim' | 'alan', string]
    const exists = kind === 'takim' ? await tx.team.count({ where: { id, eventId } }) : await tx.workspace.count({ where: { id, eventId } })
    if (!exists) throw new AppError('NOT_FOUND', kind === 'takim' ? 'Takım bulunamadı.' : 'Alan bulunamadı.')
    const free = e.quantity - (await outOf(tx, e.id))
    if (quantity > free) throw new AppError('INVALID', 'İşaretli alanları düzelt.', { quantity: free ? `Elde ${free} adet kaldı.` : 'Elde kalmadı.' })
    const row = await tx.equipmentAllocation.create({ data: { eventId, equipmentId, quantity, ...(kind === 'takim' ? { teamId: id } : { workspaceId: id }) } })
    await audit({ actorId: actor.id, eventId, action: 'ekipman.verildi', entity: 'EquipmentAllocation', entityId: row.id, data: { ekipman: e.name, adet: quantity, hedef: target } }, tx)
  })

export const returnAllocation = (actor: Actor, allocationId: string) =>
  db.$transaction(async (tx) => {
    const found = await tx.equipmentAllocation.findUnique({ where: { id: allocationId }, select: { eventId: true } })
    if (!found) throw new AppError('NOT_FOUND', 'Kayıt bulunamadı.')
    await lockEvent(tx, actor, found.eventId)
    const { count } = await tx.equipmentAllocation.updateMany({ where: { id: allocationId, returnedAt: null }, data: { returnedAt: new Date() } })
    if (!count) throw new AppError('CONFLICT', 'Bu ekipman zaten geri alınmış.')
    await audit({ actorId: actor.id, eventId: found.eventId, action: 'ekipman.geri_alindi', entity: 'EquipmentAllocation', entityId: allocationId }, tx)
  })

export async function getResources(actor: Actor, eventId: string) {
  if (!can(actor.roles, 'event:edit', eventId)) return null
  const [workspaces, equipment, teams] = await Promise.all([
    db.workspace.findMany({ where: { eventId }, orderBy: { name: 'asc' }, include: withTeams }),
    db.equipment.findMany({ where: { eventId }, orderBy: { name: 'asc' }, include: { allocations: { orderBy: { givenAt: 'desc' }, include: { team: { select: { name: true } }, workspace: { select: { name: true } } } } } }),
    db.team.findMany({ where: { eventId }, orderBy: { name: 'asc' }, select: { id: true, name: true, _count: { select: { members: true } }, workspace: { select: { workspaceId: true } } } }),
  ])
  return {
    teams, workspaces: workspaces.map((w) => ({ ...w, seated: seated(w) })),
    equipment: equipment.map((e) => ({ ...e, free: e.quantity - e.allocations.filter((a) => !a.returnedAt).reduce((n, a) => n + a.quantity, 0) })),
  }
}

/** Takımın kendi alanı ve teslim aldığı ekipman; çağıran, kişinin bu takımda olduğunu doğrulamış olmalı. */
export const getTeamResources = async (teamId: string) => {
  const [place, equipment] = await Promise.all([
    db.workspaceTeam.findUnique({ where: { teamId }, include: { workspace: { include: { equipment: { where: { returnedAt: null }, include: { equipment: true } } } } } }),
    db.equipmentAllocation.findMany({ where: { teamId, returnedAt: null }, include: { equipment: true } }),
  ])
  const row = (a: (typeof equipment)[number], shared: boolean) => ({ id: a.id, name: a.equipment.name, detail: a.equipment.detail, quantity: a.quantity, shared })
  return { workspace: place?.workspace ?? null, equipment: [...equipment.map((a) => row(a, false)), ...(place?.workspace.equipment ?? []).map((a) => row(a, true))] }
}

// ── Yemek ──

export const saveMeal = (actor: Actor, { eventId, mealId, unit, paid, ...input }: z.infer<typeof mealSchema>) =>
  db.$transaction(async (tx) => {
    const event = await lockEvent(tx, actor, eventId)
    const DAY = 86_400_000
    if (+input.servesAt < +event.campStarts - DAY || +input.servesAt > +event.resultsAt + DAY) throw new AppError('INVALID', 'İşaretli alanları düzelt.', { servesAt: 'Etkinlik tarihleri içinde olmalı.' })
    const data = { ...input, unitKurus: unit ?? 0, paidKurus: paid }
    if (mealId && !(await tx.meal.count({ where: { id: mealId, eventId } }))) throw new AppError('NOT_FOUND', 'Öğün bulunamadı.')
    const row = mealId ? await tx.meal.update({ where: { id: mealId }, data }) : await tx.meal.create({ data: { ...data, eventId } })
    await audit({ actorId: actor.id, eventId, action: mealId ? 'yemek.guncellendi' : 'yemek.eklendi', entity: 'Meal', entityId: row.id, data: { ad: row.name, kisi: row.servings, birimKurus: row.unitKurus, odenenKurus: row.paidKurus } }, tx)
  })

export const deleteMeal = (actor: Actor, mealId: string) =>
  db.$transaction(async (tx) => {
    const m = await tx.meal.findUnique({ where: { id: mealId } })
    if (!m) throw new AppError('NOT_FOUND', 'Öğün bulunamadı.')
    await lockEvent(tx, actor, m.eventId)
    await tx.meal.delete({ where: { id: mealId } })
    await audit({ actorId: actor.id, eventId: m.eventId, action: 'yemek.silindi', entity: 'Meal', entityId: mealId, data: { ad: m.name, odenenKurus: m.paidKurus } }, tx)
  })

export async function getMeals(actor: Actor, eventId: string) {
  if (!can(actor.roles, 'event:edit', eventId)) return null
  const [meals, people] = await Promise.all([
    db.meal.findMany({ where: { eventId }, orderBy: { servesAt: 'asc' } }),
    db.roleAssignment.findMany({ where: { eventId }, distinct: ['userId'], select: { userId: true } }),
  ])
  return { meals, people: people.length }
}
/** Katılımcı ve ekip menüyü görür, maliyeti görmez. */
export const listMenu = (eventId: string, now = new Date()) => db.meal.findMany({ where: { eventId, servesAt: { gte: new Date(+now - 2 * 3_600_000) } }, orderBy: { servesAt: 'asc' }, take: 6, select: { id: true, name: true, menu: true, location: true, servesAt: true } })
