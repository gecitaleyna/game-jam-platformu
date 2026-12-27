import type { z } from 'zod'
import { audit } from '@/server/audit'
import { db, type Tx } from '@/server/db'
import { AppError } from '@/server/errors'
import { can } from '@/server/permissions'
import { dayTime } from '@/ui/format'
import { lockEvent, type Actor } from '../event/admin'
import { notify } from '../notify/notify'
import type { taskSchema, taskStatusSchema } from './schema'

const PERSON = { id: true, name: true, email: true } as const
const organizers = (tx: Tx | typeof db, eventId: string) => tx.user.findMany({ where: { status: 'ACTIVE', roles: { some: { eventId, role: 'ORGANIZER' } } }, select: PERSON, orderBy: { name: 'asc' } })

export const saveTask = (actor: Actor, { eventId, taskId, title, detail, assigneeId, dueAt }: z.infer<typeof taskSchema>) =>
  db.$transaction(async (tx) => {
    const event = await lockEvent(tx, actor, eventId)
    const person = assigneeId ? (await organizers(tx, eventId)).find((o) => o.id === assigneeId) : undefined
    if (assigneeId && !person) throw new AppError('INVALID', 'İşaretli alanları düzelt.', { assigneeId: 'Bu etkinliğin bir organizatörünü seç.' })
    const before = taskId ? await tx.eventTask.findFirst({ where: { id: taskId, eventId } }) : null
    if (taskId && !before) throw new AppError('NOT_FOUND', 'Görev bulunamadı.')
    const data = { title, detail, assigneeId: assigneeId || null, dueAt: dueAt || null }
    const row = before ? await tx.eventTask.update({ where: { id: before.id }, data }) : await tx.eventTask.create({ data: { ...data, eventId, createdById: actor.id } })
    if (person && person.id !== actor.id && person.id !== before?.assigneeId) {
      await notify(tx, { event, template: 'gorev', people: [person], key: `gorev:${row.id}:${+row.updatedAt}`, path: `/panel/etkinlikler/${eventId}/gorevler`, vars: { gorev: title, tarih: dueAt ? `Son tarih: ${dayTime(dueAt)}` : '' } })
    }
    await audit({ actorId: actor.id, eventId, action: before ? 'gorev.guncellendi' : 'gorev.eklendi', entity: 'EventTask', entityId: row.id, data: { baslik: title, sorumlu: assigneeId || null } }, tx)
  })

async function lockTask(tx: Tx, actor: Actor, id: string) {
  const found = await tx.eventTask.findUnique({ where: { id }, select: { eventId: true } })
  if (!found) throw new AppError('NOT_FOUND', 'Görev bulunamadı.')
  await lockEvent(tx, actor, found.eventId)
  return tx.eventTask.findUniqueOrThrow({ where: { id } })
}
export const setTaskStatus = (actor: Actor, { taskId, status }: z.infer<typeof taskStatusSchema>) =>
  db.$transaction(async (tx) => {
    const t = await lockTask(tx, actor, taskId)
    if (t.status === status) return
    await tx.eventTask.update({ where: { id: t.id }, data: { status } })
    await audit({ actorId: actor.id, eventId: t.eventId, action: 'gorev.durum', entity: 'EventTask', entityId: t.id, data: { onceki: t.status, yeni: status } }, tx)
  })
export const deleteTask = (actor: Actor, taskId: string) =>
  db.$transaction(async (tx) => {
    const t = await lockTask(tx, actor, taskId)
    await tx.eventTask.delete({ where: { id: t.id } })
    await audit({ actorId: actor.id, eventId: t.eventId, action: 'gorev.silindi', entity: 'EventTask', entityId: t.id, data: { baslik: t.title } }, tx)
  })

export async function getTasks(actor: Actor, eventId: string) {
  if (!can(actor.roles, 'event:edit', eventId)) return null
  const [tasks, people] = await Promise.all([
    db.eventTask.findMany({ where: { eventId }, orderBy: [{ dueAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }], include: { assignee: { select: { id: true, name: true } } } }),
    organizers(db, eventId),
  ])
  return { tasks, people: people.map(({ id, name }) => ({ id, name })) }
}
/** Genel bakıştaki "görevlerim"; rolü kaldırılan kişi eski görevlerini görmez. */
export const listMyTasks = (userId: string) =>
  db.eventTask.findMany({
    where: { assigneeId: userId, status: { not: 'DONE' }, event: { status: { not: 'ARCHIVED' }, roles: { some: { userId, role: 'ORGANIZER' } } } },
    orderBy: { dueAt: { sort: 'asc', nulls: 'last' } }, take: 8, include: { event: { select: { id: true, name: true } } },
  })
