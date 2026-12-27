import { createHmac, timingSafeEqual } from 'node:crypto'
import type { AttendanceMethod, AttendanceStatus } from '@/generated/prisma/enums'
import type { z } from 'zod'
import { audit } from '@/server/audit'
import { newToken } from '@/server/crypto'
import { db, type Tx } from '@/server/db'
import { env } from '@/server/env'
import { AppError } from '@/server/errors'
import { can } from '@/server/permissions'
import { rateLimit } from '@/server/rate-limit'
import { lockEvent, type Actor } from '../event/admin'
import { campRole, runsTraining } from './access'
import { attendanceRate, meetsRule } from './rate'
import type { attendanceSchema, rulesSchema } from './schema'
import { percent } from '@/ui/format'
import { notify } from '../notify/notify'

const EARLY = 30 * 60_000
const NOT_FOUND = () => new AppError('NOT_FOUND', 'Eğitim bulunamadı.')

/** Eğitim satırını kilitler: QR okutma, elle işaretleme ve yoklamayı kapatma birbirini ezemez. */
async function lockTraining(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT 1 FROM "Training" WHERE "id" = ${id}::uuid FOR UPDATE`
  return tx.training.findUnique({ where: { id }, include: { staff: true, event: true } })
}
async function lockOwn(tx: Tx, actor: Actor, id: string) {
  const t = await lockTraining(tx, id)
  if (!t || !runsTraining(actor, t)) throw NOT_FOUND()
  if (t.event.status === 'ARCHIVED') throw new AppError('CONFLICT', 'Arşivlenen etkinlik değiştirilemez.')
  if (t.status === 'CANCELLED') throw new AppError('CONFLICT', 'İptal edilen eğitimde yoklama alınmaz.')
  if (t.startsAt.getTime() - EARLY > Date.now()) throw new AppError('CONFLICT', 'Yoklama, eğitimden 30 dakika önce açılır.')
  return t
}
const participants = (tx: Tx, eventId: string) =>
  tx.user.findMany({ where: { roles: { some: { eventId, role: 'PARTICIPANT' } } }, select: { id: true, name: true, email: true, status: true }, orderBy: { name: 'asc' } })

type Mark = { trainingId: string; userId: string; actorId: string | null; before: AttendanceStatus | null; after: AttendanceStatus; method: AttendanceMethod; reason?: string }
const record = (tx: Tx, m: Mark) => tx.attendanceChange.create({ data: { ...m, reason: m.reason || null } })

// ── Elle yoklama ──

/** Var olan bir kaydı değiştirmek gerekçe ister; her değişiklik eski değeriyle birlikte saklanır. */
export async function saveAttendance(actor: Actor, { trainingId, entries, reason }: z.infer<typeof attendanceSchema>) {
  return db.$transaction(async (tx) => {
    const t = await lockOwn(tx, actor, trainingId)
    const people = new Set((await participants(tx, t.eventId)).map((p) => p.id))
    const current = new Map((await tx.attendance.findMany({ where: { trainingId } })).map((a) => [a.userId, a]))
    if (entries.some(([id]) => !people.has(id) && !current.has(id))) throw new AppError('NOT_FOUND', 'Listede bu etkinliğin katılımcısı olmayan biri var.')
    if (entries.some(([id]) => id === actor.id)) throw new AppError('FORBIDDEN', 'Kendi yoklamanı değiştiremezsin.')
    const changes = entries.filter(([id, status]) => current.get(id)?.status !== status)
    if (changes.some(([id]) => current.has(id)) && reason.length < 5) throw new AppError('INVALID', 'Kayıtlı bir yoklamayı değiştiriyorsun. Listenin altına gerekçesini yaz.', { reason: 'Kısa bir gerekçe yaz.' })
    for (const [userId, status] of changes) {
      const before = current.get(userId)?.status ?? null
      const data = { status, method: 'MANUAL' as const, markedById: actor.id }
      await tx.attendance.upsert({ where: { trainingId_userId: { trainingId, userId } }, create: { ...data, trainingId, userId }, update: data })
      await record(tx, { trainingId, userId, actorId: actor.id, before, after: status, method: 'MANUAL', reason })
    }
    return changes.length
  }, { timeout: 20_000 })
}

// ── QR yoklama ──

export const STEP_SECONDS = 30
const tokenFor = (secret: string, step: number) => createHmac('sha256', secret).update(String(step)).digest('base64url').slice(0, 22)
const stepAt = (ms: number) => Math.floor(ms / 1000 / STEP_SECONDS)

export async function openCode(actor: Actor, trainingId: string, minutes: number) {
  return db.$transaction(async (tx) => {
    const t = await lockOwn(tx, actor, trainingId)
    if (t.attendanceClosedAt) throw new AppError('CONFLICT', 'Yoklama kapandı. Değişiklikleri elle yapabilirsin.')
    if (t.endsAt <= new Date()) throw new AppError('CONFLICT', 'Eğitim bitti. Yoklamayı elle alabilirsin.')
    await tx.attendanceCode.updateMany({ where: { trainingId, closedAt: null }, data: { closedAt: new Date() } })
    const code = await tx.attendanceCode.create({ data: { trainingId, secret: newToken(), expiresAt: new Date(Date.now() + minutes * 60_000), createdById: actor.id } })
    await audit({ actorId: actor.id, eventId: t.eventId, action: 'yoklama.qr_acildi', entity: 'Training', entityId: t.id, data: { dakika: minutes } }, tx)
    return code.id
  })
}

export async function closeCode(actor: Actor, trainingId: string) {
  await db.$transaction(async (tx) => {
    await lockOwn(tx, actor, trainingId)
    await tx.attendanceCode.updateMany({ where: { trainingId, closedAt: null }, data: { closedAt: new Date() } })
  })
}

const live = () => ({ closedAt: null, expiresAt: { gt: new Date() } })

/** Yoklama ekranı bunu birkaç saniyede bir sorar. Gizli anahtar tarayıcıya hiç gönderilmez. */
export async function currentCode(actor: Actor, trainingId: string) {
  const t = await db.training.findUnique({ where: { id: trainingId }, include: { staff: true } })
  if (!t || !runsTraining(actor, t)) throw NOT_FOUND()
  const [code, count] = await Promise.all([
    db.attendanceCode.findFirst({ where: { trainingId, ...live() }, orderBy: { createdAt: 'desc' } }),
    db.attendance.count({ where: { trainingId, status: { in: ['PRESENT', 'LATE'] } } }),
  ])
  if (!code) return { open: false as const, count }
  return { open: true as const, count, url: `${env().APP_URL}/yoklama/${code.id}?kod=${tokenFor(code.secret, stepAt(Date.now()))}`, expiresAt: code.expiresAt }
}

/** Kodun görüntüsü paylaşılsa bile en geç bir dakika içinde geçersizleşir. */
export async function checkIn(actor: Actor, codeId: string, token: string, now = Date.now()) {
  await rateLimit(`yoklama:${actor.id}`, 20, 300)
  const code = await db.attendanceCode.findUnique({ where: { id: codeId } })
  if (!code) throw new AppError('NOT_FOUND', 'Bu yoklama kodu geçerli değil.')
  return db.$transaction(async (tx) => {
    const t = (await lockTraining(tx, code.trainingId))!
    if (!can(actor.roles, 'event:participate', t.eventId)) throw new AppError('FORBIDDEN', 'Bu etkinliğin katılımcısı değilsin.')
    const fresh = await tx.attendanceCode.findUniqueOrThrow({ where: { id: codeId } })
    const given = Buffer.from(token)
    const step = stepAt(now)
    const valid = [step, step - 1].some((s) => {
      const expected = Buffer.from(tokenFor(fresh.secret, s))
      return expected.length === given.length && timingSafeEqual(expected, given)
    })
    if (fresh.closedAt || fresh.expiresAt.getTime() <= now || !valid || t.attendanceClosedAt || t.status === 'CANCELLED') {
      throw new AppError('CONFLICT', 'Kodun süresi doldu. Ekrandaki yeni kodu okut.')
    }
    const status = now > t.startsAt.getTime() + t.event.lateAfterMinutes * 60_000 ? 'LATE' : 'PRESENT'
    const { count } = await tx.attendance.createMany({ data: { trainingId: t.id, userId: actor.id, status, method: 'QR' }, skipDuplicates: true })
    if (!count) throw new AppError('CONFLICT', 'Yoklaman daha önce alınmış.')
    await record(tx, { trainingId: t.id, userId: actor.id, actorId: actor.id, before: null, after: status, method: 'QR' })
    return { status, title: t.title } as const
  })
}

// ── Kapatma ve uyarı ──

/** Kaydı olmayanları "gelmedi" yazar, oturumu orana katar ve koşulun altında kalanlara haber verir. */
async function close(tx: Tx, t: NonNullable<Awaited<ReturnType<typeof lockTraining>>>, actorId: string | null) {
  const people = await participants(tx, t.eventId)
  const have = new Set((await tx.attendance.findMany({ where: { trainingId: t.id }, select: { userId: true } })).map((a) => a.userId))
  const missing = people.filter((p) => !have.has(p.id))
  await tx.attendance.createMany({ data: missing.map((p) => ({ trainingId: t.id, userId: p.id, status: 'ABSENT' as const, method: 'SYSTEM' as const, markedById: actorId })) })
  await tx.attendanceChange.createMany({ data: missing.map((p) => ({ trainingId: t.id, userId: p.id, actorId, after: 'ABSENT' as const, method: 'SYSTEM' as const })) })
  await tx.attendanceCode.updateMany({ where: { trainingId: t.id, closedAt: null }, data: { closedAt: new Date() } })
  await tx.training.update({ where: { id: t.id }, data: { attendanceClosedAt: new Date() } })
  await audit({ actorId, eventId: t.eventId, action: 'yoklama.kapandi', entity: 'Training', entityId: t.id, data: { gelmeyen: missing.length } }, tx)
  if (!t.mandatory) return { absent: missing.length, warned: 0 }

  const rows = await tx.attendance.findMany({ where: { userId: { in: people.map((p) => p.id) }, training: { eventId: t.eventId, ...COUNTED } }, select: { userId: true, status: true, trainingId: true } })
  let warned = 0
  for (const p of people) {
    const own = rows.filter((r) => r.userId === p.id)
    const last = own.find((r) => r.trainingId === t.id)?.status
    const rate = attendanceRate(own.map((r) => r.status), t.event)
    // Yalnızca bu oturumda eksiği olan kişiye yazılır; herkese her gün aynı uyarı gitmez.
    if (meetsRule(rate, t.event) || last === 'PRESENT') continue
    warned++
    await notify(tx, {
      event: t.event, template: 'devam', people: [p], key: `devam:${t.id}`, path: `/panel/egitim/${t.eventId}/devam`,
      vars: { oran: percent(rate!), kosul: percent(t.event.attendanceThreshold), iletisim: t.event.contactEmail },
    })
  }
  return { absent: missing.length, warned }
}
/** Orana giren oturumlar: zorunlu, iptal edilmemiş ve yoklaması kapanmış. */
const COUNTED = { mandatory: true, status: 'PLANNED', attendanceClosedAt: { not: null } } as const

export async function closeAttendance(actor: Actor, trainingId: string) {
  return db.$transaction(async (tx) => {
    const t = await lockOwn(tx, actor, trainingId)
    if (t.attendanceClosedAt) throw new AppError('CONFLICT', 'Yoklama zaten kapalı.')
    if (t.startsAt > new Date()) throw new AppError('CONFLICT', 'Eğitim başlamadan yoklama kapatılamaz.')
    return close(tx, t, actor.id)
  }, { timeout: 20_000 })
}

/** Zamanlayıcı: yoklaması alınmış ama kapatılması unutulmuş eğitimleri bitişten 12 saat sonra kapatır. */
export async function runAttendanceMaintenance() {
  const due = await db.training.findMany({
    where: { status: 'PLANNED', attendanceClosedAt: null, endsAt: { lt: new Date(Date.now() - 12 * 3_600_000) }, event: { status: 'PUBLISHED' }, attendance: { some: {} } }, select: { id: true },
  })
  for (const { id } of due) {
    await db.$transaction(async (tx) => {
      const t = await lockTraining(tx, id)
      if (t && !t.attendanceClosedAt && t.status === 'PLANNED') await close(tx, t, null)
    }, { timeout: 20_000 })
  }
  return { closed: due.length }
}

export const updateRules = (actor: Actor, { eventId, ...rules }: z.infer<typeof rulesSchema>) =>
  db.$transaction(async (tx) => {
    await lockEvent(tx, actor, eventId)
    await tx.event.update({ where: { id: eventId }, data: rules })
    await audit({ actorId: actor.id, eventId, action: 'devam.kosul', entity: 'Event', entityId: eventId, data: rules }, tx)
  })

// ── Okuma ──

/** Yoklama ekranı: katılımcılar, kayıtları ve değişiklik geçmişi. */
export async function getRoll(actor: Actor, eventId: string, trainingId: string) {
  const t = await db.training.findFirst({ where: { id: trainingId, eventId }, include: { staff: true, event: true, attendance: { include: { user: { select: { id: true, name: true, email: true, status: true } } } } } })
  if (!t || !runsTraining(actor, t)) return null
  const people = await participants(db, eventId)
  // Etkinlikten ayrılan ama kaydı olan kişi de listede kalır.
  for (const a of t.attendance) if (!people.some((p) => p.id === a.userId)) people.push(a.user)
  const [changes, code] = await Promise.all([
    db.attendanceChange.findMany({ where: { trainingId, before: { not: null } }, orderBy: { createdAt: 'desc' }, take: 50, include: { user: { select: { name: true } }, actor: { select: { name: true } } } }),
    db.attendanceCode.findFirst({ where: { trainingId, ...live() } }),
  ])
  return { training: t, open: !!code, changes, rows: people.map((p) => ({ id: p.id, name: p.name, record: t.attendance.find((a) => a.userId === p.id) ?? null })) }
}

/** Katılımcı yalnızca kendi satırını, ekip bütün katılımcıları görür. */
export async function getAttendanceReport(actor: Actor, eventId: string) {
  const role = campRole(actor.roles, eventId)
  if (!role) return null
  const event = await db.event.findUniqueOrThrow({ where: { id: eventId } })
  const trainings = await db.training.findMany({ where: { eventId, status: 'PLANNED', attendanceClosedAt: { not: null } }, orderBy: { startsAt: 'asc' }, select: { id: true, title: true, startsAt: true, mandatory: true } })
  const people = role === 'join' ? [{ id: actor.id, name: '', email: '' }] : await participants(db, eventId)
  const records = await db.attendance.findMany({ where: { trainingId: { in: trainings.map((t) => t.id) }, userId: { in: people.map((p) => p.id) } } })
  const rows = people.map((p) => {
    const cells = trainings.map((t) => records.find((r) => r.userId === p.id && r.trainingId === t.id)?.status ?? null)
    const rate = attendanceRate(cells.filter((c, i) => c !== null && trainings[i]!.mandatory) as AttendanceStatus[], event)
    return { id: p.id, name: p.name, cells, rate, ok: meetsRule(rate, event) }
  })
  return { role, event, trainings, rows }
}
