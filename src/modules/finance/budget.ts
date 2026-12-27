import type { z } from 'zod'
import type { BudgetKind } from '@/generated/prisma/enums'
import { audit } from '@/server/audit'
import { db, type Tx } from '@/server/db'
import { AppError } from '@/server/errors'
import { can } from '@/server/permissions'
import { amountOf, getPayBoard } from '../camp/pay'
import { lockEvent, type Actor } from '../event/admin'
import type { categoriesSchema, entrySchema } from './schema'

export const saveCategories = (actor: Actor, { eventId, liste }: z.infer<typeof categoriesSchema>) =>
  db.$transaction(async (tx) => {
    await lockEvent(tx, actor, eventId)
    const existing = await tx.budgetCategory.findMany({ where: { eventId }, include: { _count: { select: { entries: true } } } })
    for (const c of existing) {
      const next = liste.find((l) => l.id === c.id)
      if (c._count.entries && (!next || next.kind !== c.kind)) throw new AppError('CONFLICT', `“${c.name}” kategorisinde kayıt var; silinemez ve türü değiştirilemez.`)
      if (!next) await tx.budgetCategory.delete({ where: { id: c.id } })
      else await tx.budgetCategory.update({ where: { id: c.id }, data: { name: `#${c.id}` } })
    }
    for (const [position, { id, planned, ...row }] of liste.entries()) {
      const data = { ...row, plannedKurus: planned ?? 0, position }
      if (id && !existing.some((c) => c.id === id)) throw new AppError('NOT_FOUND', 'Kategori bulunamadı.')
      if (id) await tx.budgetCategory.update({ where: { id }, data })
      else await tx.budgetCategory.create({ data: { ...data, eventId } })
    }
    await audit({ actorId: actor.id, eventId, action: 'butce.plan', entity: 'Event', entityId: eventId, data: { kategori: liste.map((l) => ({ ad: l.name, tur: l.kind, planKurus: l.planned ?? 0 })) } }, tx)
  })

export const saveEntry = (actor: Actor, { eventId, entryId, categoryId, description, amount, date }: z.infer<typeof entrySchema>) =>
  db.$transaction(async (tx) => {
    await lockEvent(tx, actor, eventId)
    const category = await tx.budgetCategory.findFirst({ where: { id: categoryId, eventId } })
    if (!category) throw new AppError('INVALID', 'İşaretli alanları düzelt.', { categoryId: 'Bir kategori seç.' })
    const data = { categoryId, description, amountKurus: amount, occurredAt: date }
    const before = entryId ? await tx.budgetEntry.findFirst({ where: { id: entryId, eventId } }) : null
    if (entryId && !before) throw new AppError('NOT_FOUND', 'Kayıt bulunamadı.')
    const row = before ? await tx.budgetEntry.update({ where: { id: before.id }, data }) : await tx.budgetEntry.create({ data: { ...data, eventId, createdById: actor.id } })
    await audit({ actorId: actor.id, eventId, action: before ? 'butce.duzeltildi' : 'butce.eklendi', entity: 'BudgetEntry', entityId: row.id, data: { kategori: category.name, tutarKurus: amount, ...(before && { oncekiKurus: before.amountKurus }) } }, tx)
  })

export const deleteEntry = (actor: Actor, entryId: string) =>
  db.$transaction(async (tx: Tx) => {
    const row = await tx.budgetEntry.findUnique({ where: { id: entryId }, include: { category: true } })
    if (!row) throw new AppError('NOT_FOUND', 'Kayıt bulunamadı.')
    await lockEvent(tx, actor, row.eventId)
    await tx.budgetEntry.delete({ where: { id: row.id } })
    await audit({ actorId: actor.id, eventId: row.eventId, action: 'butce.silindi', entity: 'BudgetEntry', entityId: row.id, data: { kategori: row.category.name, aciklama: row.description, tutarKurus: row.amountKurus } }, tx)
  })

export type Line = { id: string | null; kind: BudgetKind; name: string; planned: number; actual: number; auto?: string }

/**
 * Tek maliyet raporu. Eğitmen ücreti, sponsor parası ve yemek kendi kayıtlarından hesaplanır;
 * elle ikinci kez yazılmadığı için hakediş ile bütçe birbirinden ayrı düşemez.
 */
export async function getBudget(actor: Actor, eventId: string) {
  if (!can(actor.roles, 'event:edit', eventId)) return null
  const pay = await getPayBoard(actor, eventId)
  if (!pay) return null
  const [categories, entries, supports, meals, participants] = await Promise.all([
    db.budgetCategory.findMany({ where: { eventId }, orderBy: { position: 'asc' } }),
    db.budgetEntry.findMany({ where: { eventId }, orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }], include: { category: true, createdBy: { select: { name: true } } } }),
    db.sponsorSupport.findMany({ where: { sponsor: { eventId } } }),
    db.meal.findMany({ where: { eventId } }),
    db.roleAssignment.count({ where: { eventId, role: 'PARTICIPANT' } }),
  ])
  const sum = <T>(list: T[], of: (x: T) => number) => list.reduce((n, x) => n + of(x), 0)
  const cash = supports.filter((s) => s.kind === 'CASH')
  // Onaylı hakediş kesin tutardır; onaylanmayan eğitim planlanan süre ve güncel ücretle tahmin edilir.
  const fixed = (r: (typeof pay.rows)[number]) => (r.earning && r.earning.status !== 'PENDING' ? r.earning.amountKurus! : null)
  const lines: Line[] = [
    { id: null, kind: 'INCOME', name: 'Sponsorların nakdî desteği', planned: sum(cash, (s) => s.amountKurus!), actual: sum(cash.filter((s) => s.receivedAt), (s) => s.amountKurus!), auto: 'sponsorlar' },
    { id: null, kind: 'EXPENSE', name: 'Eğitmen ücretleri', planned: sum(pay.rows, (r) => fixed(r) ?? (r.rate === null ? 0 : amountOf(r.planned, r.rate))), actual: pay.total, auto: 'hakedis' },
    { id: null, kind: 'EXPENSE', name: 'Yemek ve ikram planı', planned: sum(meals, (m) => m.servings * m.unitKurus), actual: sum(meals, (m) => m.paidKurus ?? 0), auto: 'yemek' },
    ...categories.map((c) => ({ id: c.id, kind: c.kind, name: c.name, planned: c.plannedKurus, actual: sum(entries.filter((e) => e.categoryId === c.id), (e) => e.amountKurus) })),
  ]
  const total = (kind: BudgetKind) => {
    const own = lines.filter((l) => l.kind === kind)
    return { planned: sum(own, (l) => l.planned), actual: sum(own, (l) => l.actual) }
  }
  const income = total('INCOME')
  const expense = total('EXPENSE')
  return {
    event: pay.event, categories, entries, lines, income, expense, participants,
    net: { planned: income.planned - expense.planned, actual: income.actual - expense.actual },
    perPerson: participants ? Math.round(expense.actual / participants) : null,
    unpaid: pay.total - pay.paid,
    missingRates: pay.rows.filter((r) => r.rate === null && fixed(r) === null).length,
    inKind: sum(supports.filter((s) => s.kind === 'IN_KIND'), (s) => s.amountKurus ?? 0),
  }
}
export type Budget = NonNullable<Awaited<ReturnType<typeof getBudget>>>
