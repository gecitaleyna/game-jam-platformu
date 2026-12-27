import { assertSpace } from '@/server/quota'
import type { z } from 'zod'
import { db, type Tx } from '@/server/db'
import { AppError } from '@/server/errors'
import { toWebp } from '@/server/image'
import { rateLimit } from '@/server/rate-limit'
import { newKey, storage } from '@/server/storage'
import { campRole } from '../camp/access'
import type { Actor } from '../event/admin'
import { requireMember, teamAccess } from './access'
import { inputsOf } from './inputs'
import type { devlogSchema, supportReplySchema, supportSchema, taskSchema, taskUpdateSchema } from './schema'
import { notify } from '../notify/notify'

const NAME = { select: { id: true, name: true } }

export async function getWorkspace(actor: Actor, teamId: string) {
  const { team, as, member, writable } = await teamAccess(db, actor, teamId)
  const [members, tasks, devlogs, supports] = await Promise.all([
    db.teamMember.findMany({ where: { teamId }, orderBy: [{ category: 'asc' }, { user: { name: 'asc' } }], include: { user: NAME } }),
    db.teamTask.findMany({ where: { teamId }, orderBy: { createdAt: 'asc' }, include: { assignee: NAME } }),
    db.devlog.findMany({ where: { teamId }, orderBy: { createdAt: 'desc' }, take: 50, include: { author: NAME } }),
    db.supportRequest.findMany({ where: { teamId }, orderBy: { createdAt: 'desc' }, include: THREAD }),
  ])
  // Girdiler yalnızca takımın içinde kalır; eğitmen çalışma alanını görür ama bunları görmez.
  const inputs = as !== 'teach' && team.event.teamsPublishedAt ? await inputsOf(team.eventId, members.map((m) => m.userId)) : null
  return { team, as, canEdit: member && writable, writable, members, tasks, devlogs, supports, inputs }
}

// ── Görevler ──

const checkAssignee = async (tx: Tx, teamId: string, userId: string) => {
  if (userId && !(await tx.teamMember.findUnique({ where: { teamId_userId: { teamId, userId } } }))) throw new AppError('INVALID', 'İşaretli alanları düzelt.', { assigneeId: 'Bu kişi takımda değil.' })
}
/** Üyelik satırı paylaşımlı kilitlenir; kişi aynı anda takımdan çıkarılırsa görev ona atanmış kalmaz. */
const holdTeam = (tx: Tx, teamId: string) => tx.$queryRaw`SELECT 1 FROM "TeamMember" WHERE "teamId" = ${teamId}::uuid FOR SHARE`

export const addTask = (actor: Actor, { teamId, title, assigneeId }: z.infer<typeof taskSchema>) =>
  db.$transaction(async (tx) => {
    await holdTeam(tx, teamId)
    await requireMember(tx, actor, teamId)
    await checkAssignee(tx, teamId, assigneeId)
    if ((await tx.teamTask.count({ where: { teamId } })) >= 200) throw new AppError('CONFLICT', 'Bir takımın en fazla 200 görevi olabilir.')
    await tx.teamTask.create({ data: { teamId, title, assigneeId: assigneeId || null, createdById: actor.id } })
  })

export const updateTask = (actor: Actor, { taskId, status, assigneeId }: z.infer<typeof taskUpdateSchema>) =>
  db.$transaction(async (tx) => {
    const task = await tx.teamTask.findUnique({ where: { id: taskId } })
    if (!task) throw new AppError('NOT_FOUND', 'Görev bulunamadı.')
    await holdTeam(tx, task.teamId)
    await requireMember(tx, actor, task.teamId)
    await checkAssignee(tx, task.teamId, assigneeId)
    await tx.teamTask.update({ where: { id: taskId }, data: { status, assigneeId: assigneeId || null } })
  })

export async function removeTask(actor: Actor, taskId: string) {
  const task = await db.teamTask.findUnique({ where: { id: taskId } })
  if (!task) throw new AppError('NOT_FOUND', 'Görev bulunamadı.')
  await requireMember(db, actor, task.teamId)
  await db.teamTask.deleteMany({ where: { id: taskId } })
}

// ── Devlog ──

export async function addDevlog(actor: Actor, input: z.infer<typeof devlogSchema>) {
  await rateLimit(`devlog:${actor.id}`, 20, 3600)
  await requireMember(db, actor, input.teamId)
  await db.devlog.create({ data: { ...input, authorId: actor.id } })
}

async function ownDevlog(actor: Actor, id: string) {
  const log = await db.devlog.findUnique({ where: { id }, include: { team: { select: { eventId: true } } } })
  if (!log) throw new AppError('NOT_FOUND', 'Kayıt bulunamadı.')
  const team = await requireMember(db, actor, log.teamId)
  if (log.authorId !== actor.id) throw new AppError('FORBIDDEN', 'Yalnızca kendi kaydını değiştirebilirsin.')
  return { log, eventId: team.eventId }
}
export async function removeDevlog(actor: Actor, id: string) {
  await ownDevlog(actor, id)
  await db.devlog.deleteMany({ where: { id } })
}
export async function setDevlogImage(actor: Actor, id: string, name: string, data: Uint8Array) {
  const { eventId } = await ownDevlog(actor, id)
  const image = await toWebp(data, 1600)
  await assertSpace(actor.id, eventId, image.data.byteLength)
  const storageKey = newKey('gorsel')
  await storage.put(storageKey, image.data)
  await db.$transaction(async (tx) => {
    const file = await tx.storedFile.create({ data: { ownerId: actor.id, eventId, kind: 'DEVLOG_IMAGE', storageKey, originalName: name.slice(-120) || 'devlog', mime: 'image/webp', size: image.data.byteLength, sha256: image.sha256 } })
    await tx.devlog.update({ where: { id }, data: { imageId: file.id } })
  })
}

// ── Destek ──

const THREAD = { createdBy: NAME, helper: NAME, team: { select: { id: true, name: true } }, messages: { orderBy: { createdAt: 'asc' as const }, include: { author: NAME } } }

export async function askSupport(actor: Actor, { teamId, title, body }: z.infer<typeof supportSchema>) {
  await rateLimit(`destek:${actor.id}`, 10, 3600)
  await db.$transaction(async (tx) => {
    const team = await requireMember(tx, actor, teamId)
    const row = await tx.supportRequest.create({ data: { eventId: team.eventId, teamId, title, body, createdById: actor.id } })
    const staff = await tx.user.findMany({ where: { status: 'ACTIVE', roles: { some: { eventId: team.eventId, role: { in: ['INSTRUCTOR', 'ASSISTANT'] } } } }, select: { id: true, name: true, email: true } })
    await notify(tx, { event: team.event, template: 'destek', people: staff, key: `destek:${row.id}`, path: `/panel/jam/${team.eventId}/destek`, vars: { takim: team.name, konu: title, mesaj: body } })
  })
}

/** Talebi satır kilidiyle okur; aynı anda iki eğitmen üstlenemez. */
async function lockSupport(tx: Tx, actor: Actor, id: string) {
  await tx.$queryRaw`SELECT 1 FROM "SupportRequest" WHERE "id" = ${id}::uuid FOR UPDATE`
  const row = await tx.supportRequest.findUnique({ where: { id }, include: { createdBy: true, event: true } })
  if (!row) throw new AppError('NOT_FOUND', 'Talep bulunamadı.')
  const { member, as } = await teamAccess(tx, actor, row.teamId)
  if (row.event.status === 'ARCHIVED') throw new AppError('CONFLICT', 'Arşivlenen etkinlik değiştirilemez.')
  if (row.status === 'RESOLVED') throw new AppError('CONFLICT', 'Bu talep çözüldü olarak kapandı.')
  return { row, staff: as !== 'member', member }
}

export const claimSupport = (actor: Actor, id: string) =>
  db.$transaction(async (tx) => {
    const { row, staff } = await lockSupport(tx, actor, id)
    if (!staff) throw new AppError('FORBIDDEN', 'Talebi yalnızca eğitmenler üstlenebilir.')
    if (row.status !== 'OPEN') throw new AppError('CONFLICT', 'Bu taleple başka biri ilgileniyor.')
    await tx.supportRequest.update({ where: { id }, data: { status: 'CLAIMED', helperId: actor.id, claimedAt: new Date() } })
  })

/** Bekleyen talebi yanıtlayan eğitmen onu üstlenmiş de olur. */
export const replySupport = (actor: Actor, { requestId, body }: z.infer<typeof supportReplySchema>) =>
  db.$transaction(async (tx) => {
    const { row, staff } = await lockSupport(tx, actor, requestId)
    const message = await tx.supportMessage.create({ data: { requestId, authorId: actor.id, body } })
    if (!staff) return
    if (row.status === 'OPEN') await tx.supportRequest.update({ where: { id: requestId }, data: { status: 'CLAIMED', helperId: actor.id, claimedAt: new Date() } })
    await notify(tx, { event: row.event, template: 'destek_yaniti', people: [row.createdBy], key: `destekyanit:${message.id}`, path: `/panel/jam/${row.eventId}/takim/${row.teamId}`, vars: { konu: row.title, mesaj: body } })
  })

export const resolveSupport = (actor: Actor, id: string) =>
  db.$transaction(async (tx) => {
    await lockSupport(tx, actor, id)
    await tx.supportRequest.update({ where: { id }, data: { status: 'RESOLVED', resolvedAt: new Date() } })
  })

/** Eğitmen ve organizatör etkinliğin bütün taleplerini görür; takım yalnızca kendininkini çalışma alanında. */
export async function listSupport(actor: Actor, eventId: string) {
  const role = campRole(actor.roles, eventId)
  if (role !== 'manage' && role !== 'teach') return null
  const rows = await db.supportRequest.findMany({ where: { eventId, event: { teamsPublishedAt: { not: null } } }, orderBy: [{ status: 'asc' }, { createdAt: 'asc' }], take: 200, include: THREAD })
  return rows
}
