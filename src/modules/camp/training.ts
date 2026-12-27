import type { Event } from '@/generated/prisma/client'
import type { z } from 'zod'
import { audit } from '@/server/audit'
import { sha256 } from '@/server/crypto'
import { db, type Tx } from '@/server/db'
import { AppError } from '@/server/errors'
import { assertSafePdf } from '@/server/pdf-check'
import { assertSpace } from '@/server/quota'
import { rateLimit } from '@/server/rate-limit'
import { assertClean, assertSafeArchive } from '@/server/scan'
import { newKey, storage } from '@/server/storage'
import { dayTime } from '@/ui/format'
import { lockEvent, type Actor } from '../event/admin'
import { campRole, runsTraining } from './access'
import type { answerSchema, materialSchema, questionSchema, ratingSchema, TrainingInput } from './schema'
import { notify } from '../notify/notify'

const NOT_FOUND = () => new AppError('NOT_FOUND', 'Eğitim bulunamadı.')
const fieldError = (fields: Record<string, string>) => new AppError('INVALID', 'İşaretli alanları düzelt.', fields)

/** Programdaki değişikliği katılımcılara ve eğitmenlere bildirir. */
async function announce(tx: Tx, event: Event, trainingId: string, template: 'egitim_yeni' | 'egitim_degisti' | 'egitim_iptal' | 'egitim_geri', vars: Record<string, string>) {
  if (event.status !== 'PUBLISHED') return
  const people = await tx.user.findMany({
    where: { status: 'ACTIVE', OR: [{ roles: { some: { eventId: event.id, role: 'PARTICIPANT' } } }, { teaching: { some: { trainingId } } }] },
    select: { id: true, email: true, name: true },
  })
  await notify(tx, { event, template, people, key: `program:${trainingId}:${Date.now()}`, path: `/panel/egitim/${event.id}/${trainingId}`, vars })
}

/**
 * Eğitimi oluşturur veya günceller. Etkinlik kilidi altında çalıştığı için aynı salon ya da
 * eğitmen, iki organizatör aynı anda kaydetse de aynı saate iki kez yazılamaz.
 */
export async function saveTraining(actor: Actor, input: TrainingInput) {
  return db.$transaction(async (tx) => {
    const { eventId, trainingId, liste, bildir, ...data } = input
    const event = await lockEvent(tx, actor, eventId)
    const old = trainingId ? await tx.training.findFirst({ where: { id: trainingId, eventId }, include: { staff: { include: { earning: true } } } }) : null
    if (trainingId && !old) throw NOT_FOUND()
    if (data.startsAt < event.campStarts || data.endsAt > event.campEnds) {
      throw fieldError({ startsAt: `Kamp ${dayTime(event.campStarts)} ile ${dayTime(event.campEnds)} arasında.` })
    }
    const moved = !!old && (+old.startsAt !== +data.startsAt || +old.endsAt !== +data.endsAt)
    if (moved && old.attendanceClosedAt) throw fieldError({ startsAt: 'Yoklaması kapanan eğitimin saati değiştirilemez.' })

    const staff = liste.map((r) => ({ role: r.kisi.split(':')[0] as 'INSTRUCTOR' | 'ASSISTANT', userId: r.kisi.split(':')[1]!, hourlyKurus: r.ucret }))
    const overlap = { id: { not: trainingId || undefined }, status: 'PLANNED' as const, startsAt: { lt: data.endsAt }, endsAt: { gt: data.startsAt } }
    const room = await tx.training.findFirst({ where: { ...overlap, eventId, location: { equals: data.location, mode: 'insensitive' } } })
    if (room) throw fieldError({ location: `Bu saatte burada “${room.title}” var.` })
    const busy = await tx.trainingStaff.findMany({ where: { userId: { in: staff.map((s) => s.userId) }, training: overlap }, include: { training: { select: { title: true } } } })
    const team = await tx.roleAssignment.findMany({ where: { eventId, role: { in: ['INSTRUCTOR', 'ASSISTANT'] } } })
    const errors: Record<string, string> = {}
    staff.forEach((s, i) => {
      const clash = busy.find((b) => b.userId === s.userId)
      if (!team.some((t) => t.userId === s.userId && t.role === s.role)) errors[`liste.${i}.kisi`] = 'Bu kişi etkinliğin ekibinde değil.'
      else if (clash) errors[`liste.${i}.kisi`] = `Bu saatte “${clash.training.title}” eğitiminde.`
    })
    if (Object.keys(errors).length) throw fieldError(errors)

    for (const s of old?.staff ?? []) {
      const next = staff.find((n) => n.userId === s.userId)
      if (s.earning && (!next || next.role !== s.role)) throw new AppError('CONFLICT', 'Süresi bildirilen eğitmen çıkarılamaz ve görevi değiştirilemez.')
      if (!next) await tx.trainingStaff.delete({ where: { id: s.id } })
    }
    const row = old ? await tx.training.update({ where: { id: old.id }, data }) : await tx.training.create({ data: { ...data, eventId } })
    for (const s of staff) {
      await tx.trainingStaff.upsert({ where: { trainingId_userId: { trainingId: row.id, userId: s.userId } }, create: { ...s, trainingId: row.id }, update: { role: s.role, hourlyKurus: s.hourlyKurus } })
    }
    await audit({ actorId: actor.id, eventId, action: old ? 'egitim.guncellendi' : 'egitim.eklendi', entity: 'Training', entityId: row.id, data: moved ? { eskiBaslangic: old.startsAt.toISOString(), yeniBaslangic: data.startsAt.toISOString() } : undefined }, tx)
    if (bildir && old?.status !== 'CANCELLED' && (!old || moved || old.location !== data.location)) {
      const where = `${dayTime(data.startsAt)}, ${data.location}`
      await announce(tx, event, row.id, old ? 'egitim_degisti' : 'egitim_yeni', { egitim: data.title, yeni: where, eski: old ? `${dayTime(old.startsAt)}, ${old.location}` : '' })
    }
    return row.id
  }, { timeout: 20_000 })
}

export async function setTrainingStatus(actor: Actor, trainingId: string, status: 'PLANNED' | 'CANCELLED') {
  const found = await db.training.findUnique({ where: { id: trainingId }, select: { eventId: true } })
  if (!found) throw NOT_FOUND()
  await db.$transaction(async (tx) => {
    const event = await lockEvent(tx, actor, found.eventId)
    const t = await tx.training.findUniqueOrThrow({ where: { id: trainingId }, include: { staff: { include: { earning: true } } } })
    if (t.status === status) return
    if (status === 'CANCELLED' && (t.attendanceClosedAt || t.staff.some((s) => s.earning))) throw new AppError('CONFLICT', 'Yoklaması kapanan ya da süresi bildirilen eğitim iptal edilemez.')
    if (status === 'PLANNED') {
      const clash = await tx.training.findFirst({
        where: { id: { not: t.id }, status: 'PLANNED', startsAt: { lt: t.endsAt }, endsAt: { gt: t.startsAt }, OR: [{ eventId: t.eventId, location: { equals: t.location, mode: 'insensitive' } }, { staff: { some: { userId: { in: t.staff.map((s) => s.userId) } } } }] },
      })
      if (clash) throw new AppError('CONFLICT', `Salonu veya eğitmeni bu saatte “${clash.title}” için ayrılmış.`)
    }
    await tx.training.update({ where: { id: t.id }, data: { status } })
    await tx.attendanceCode.updateMany({ where: { trainingId, closedAt: null }, data: { closedAt: new Date() } })
    await audit({ actorId: actor.id, eventId: t.eventId, action: status === 'CANCELLED' ? 'egitim.iptal' : 'egitim.geri_alindi', entity: 'Training', entityId: t.id }, tx)
    await announce(tx, event, t.id, status === 'CANCELLED' ? 'egitim_iptal' : 'egitim_geri', { egitim: t.title, yeni: `${dayTime(t.startsAt)}, ${t.location}` })
  }, { timeout: 20_000 })
}

export const listTrainings = (eventId: string) =>
  db.training.findMany({ where: { eventId }, orderBy: [{ startsAt: 'asc' }, { title: 'asc' }], include: { staff: { orderBy: { role: 'asc' }, include: { user: { select: { name: true } } } } } })

/** Etkinliğin kampındaki yeri olmayan kişi eğitimin varlığını da öğrenemez. */
export async function getTraining(actor: Actor, eventId: string, id: string) {
  const role = campRole(actor.roles, eventId)
  if (!role) return null
  const training = await db.training.findFirst({
    where: { id, eventId },
    include: {
      event: true,
      staff: { orderBy: { role: 'asc' }, include: { user: { select: { id: true, name: true } } } },
      materials: { orderBy: { createdAt: 'asc' }, include: { file: { select: { id: true, originalName: true, size: true } } } },
      questions: { orderBy: { createdAt: 'desc' }, take: 100, include: { author: { select: { name: true } }, answers: { orderBy: { createdAt: 'asc' }, include: { author: { select: { id: true, name: true } } } } } },
      ratings: true,
      attendance: { where: { userId: actor.id } },
    },
  })
  if (!training) return null
  const { ratings, attendance, ...rest } = training
  const runs = runsTraining(actor, training)
  return {
    ...rest, role, runs,
    mine: attendance[0] ?? null,
    myRating: ratings.find((r) => r.userId === actor.id) ?? null,
    // Yorumu kimin yazdığı eğitmene ve organizatöre de gösterilmez.
    rating: runs && ratings.length ? { average: ratings.reduce((n, r) => n + r.score, 0) / ratings.length, count: ratings.length, comments: ratings.flatMap((r) => (r.comment ? [r.comment] : [])).sort() } : null,
  }
}

async function editable(tx: Tx, actor: Actor, trainingId: string) {
  const t = await tx.training.findUnique({ where: { id: trainingId }, include: { staff: true, event: { select: { id: true, name: true, status: true } } } })
  if (!t || !runsTraining(actor, t)) throw NOT_FOUND()
  if (t.event.status === 'ARCHIVED') throw new AppError('CONFLICT', 'Arşivlenen etkinlik değiştirilemez.')
  return t
}

// ── Materyal ──

export async function addMaterial(actor: Actor, { trainingId, ...data }: z.infer<typeof materialSchema>) {
  const t = await editable(db, actor, trainingId)
  await db.trainingMaterial.create({ data: { ...data, trainingId: t.id, createdById: actor.id } })
}

export const MAX_MATERIAL_BYTES = 20 * 1024 * 1024
const ZIP = [0x50, 0x4b, 0x03, 0x04]
const TYPES: Record<string, { mime: string; magic: number[] }> = {
  pdf: { mime: 'application/pdf', magic: [0x25, 0x50, 0x44, 0x46] },
  pptx: { mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', magic: ZIP },
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', magic: ZIP },
  zip: { mime: 'application/zip', magic: ZIP },
  png: { mime: 'image/png', magic: [0x89, 0x50, 0x4e, 0x47] },
  jpg: { mime: 'image/jpeg', magic: [0xff, 0xd8, 0xff] },
}

/** Uzantı izinli listede olmalı ve içerik o türün imzasıyla başlamalı. Dosya her zaman indirilir, sitede açılmaz. */
export async function uploadMaterial(actor: Actor, trainingId: string, title: string, name: string, data: Uint8Array) {
  await rateLimit(`materyal:${actor.id}`, 30, 3600)
  const t = await editable(db, actor, trainingId)
  if (data.byteLength > MAX_MATERIAL_BYTES) throw new AppError('INVALID', 'Dosya 20 MB sınırını aşıyor.')
  const ext = name.toLowerCase().split('.').at(-1)!.replace('jpeg', 'jpg')
  const type = Object.hasOwn(TYPES, ext) ? TYPES[ext]! : null
  if (!type || !type.magic.every((b, i) => data[i] === b)) throw new AppError('INVALID', 'PDF, PPTX, DOCX, ZIP, PNG veya JPG türünde geçerli bir dosya seç.')
  assertClean(data)
  if (ext === 'pdf') assertSafePdf(data, MAX_MATERIAL_BYTES)
  if (type.magic === ZIP) assertSafeArchive(data)
  await assertSpace(actor.id, t.eventId, data.byteLength)
  const storageKey = newKey('materyal')
  await storage.put(storageKey, data)
  await db.$transaction(async (tx) => {
    const file = await tx.storedFile.create({ data: { ownerId: actor.id, eventId: t.eventId, kind: 'MATERIAL', storageKey, originalName: name.slice(-150), mime: type.mime, size: data.byteLength, sha256: sha256(data) } })
    await tx.trainingMaterial.create({ data: { trainingId, kind: 'FILE', title: title.trim().slice(0, 120) || name.slice(0, 120), fileId: file.id, createdById: actor.id } })
  })
}

export async function removeMaterial(actor: Actor, materialId: string) {
  const found = await db.trainingMaterial.findUnique({ where: { id: materialId } })
  if (!found) throw new AppError('NOT_FOUND', 'Materyal bulunamadı.')
  const t = await editable(db, actor, found.trainingId)
  await db.$transaction(async (tx) => {
    await tx.trainingMaterial.delete({ where: { id: materialId } })
    await audit({ actorId: actor.id, eventId: t.eventId, action: 'materyal.silindi', entity: 'Training', entityId: t.id, data: { baslik: found.title } }, tx)
  })
}

// ── Soru, yanıt, değerlendirme ──

export async function askQuestion(actor: Actor, { trainingId, body }: z.infer<typeof questionSchema>) {
  await rateLimit(`soru:${actor.id}`, 20, 3600)
  const t = await db.training.findUnique({ where: { id: trainingId }, include: { event: { select: { id: true, status: true, name: true } }, staff: { include: { user: true } } } })
  if (!t || !campRole(actor.roles, t.eventId)) throw NOT_FOUND()
  if (t.event.status === 'ARCHIVED') throw new AppError('CONFLICT', 'Arşivlenen etkinlikte soru sorulamaz.')
  await db.$transaction(async (tx) => {
    const q = await tx.trainingQuestion.create({ data: { trainingId, authorId: actor.id, body } })
    await notify(tx, {
      event: t.event, template: 'soru', people: t.staff.filter((s) => s.role === 'INSTRUCTOR' && s.userId !== actor.id).map((s) => s.user),
      key: `soru:${q.id}`, path: `/panel/egitim/${t.eventId}/${t.id}`, vars: { egitim: t.title, soru: body },
    })
  })
}

export async function answerQuestion(actor: Actor, { questionId, body }: z.infer<typeof answerSchema>) {
  const q = await db.trainingQuestion.findUnique({ where: { id: questionId }, include: { author: true, training: { select: { title: true } } } })
  if (!q) throw new AppError('NOT_FOUND', 'Soru bulunamadı.')
  const t = await editable(db, actor, q.trainingId)
  await db.$transaction(async (tx) => {
    const a = await tx.trainingAnswer.create({ data: { questionId, authorId: actor.id, body } })
    if (q.authorId !== actor.id) await notify(tx, { event: t.event, template: 'yanit', people: [q.author], key: `yanit:${a.id}`, path: `/panel/egitim/${t.eventId}/${t.id}`, vars: { egitim: q.training.title, soru: q.body, yanit: body } })
  })
}

/** Soruyu yazan (yanıtlanmadıysa) ya da eğitimi yürüten kaldırabilir. */
export async function removeQuestion(actor: Actor, questionId: string) {
  const q = await db.trainingQuestion.findUnique({ where: { id: questionId }, include: { answers: { select: { id: true } }, training: { include: { staff: true } } } })
  const own = q?.authorId === actor.id && campRole(actor.roles, q.training.eventId) !== null && q.answers.length === 0
  if (!q || (!own && !runsTraining(actor, q.training))) throw new AppError('NOT_FOUND', 'Soru bulunamadı.')
  await db.$transaction(async (tx) => {
    await tx.trainingQuestion.delete({ where: { id: questionId } })
    await audit({ actorId: actor.id, eventId: q.training.eventId, action: 'soru.silindi', entity: 'Training', entityId: q.trainingId }, tx)
  })
}

export async function rateTraining(actor: Actor, { trainingId, score, comment }: z.infer<typeof ratingSchema>) {
  const t = await db.training.findUnique({ where: { id: trainingId }, include: { event: { select: { status: true } }, attendance: { where: { userId: actor.id } } } })
  if (!t || campRole(actor.roles, t.eventId) === null) throw NOT_FOUND()
  if (t.event.status === 'ARCHIVED') throw new AppError('CONFLICT', 'Arşivlenen etkinlik değerlendirilemez.')
  if (t.endsAt > new Date()) throw new AppError('CONFLICT', 'Eğitimi bittikten sonra değerlendirebilirsin.')
  if (!['PRESENT', 'LATE'].includes(t.attendance[0]?.status ?? '')) throw new AppError('FORBIDDEN', 'Yalnızca katıldığın eğitimi değerlendirebilirsin.')
  const data = { score, comment: comment || null }
  await db.trainingRating.upsert({ where: { trainingId_userId: { trainingId, userId: actor.id } }, create: { ...data, trainingId, userId: actor.id }, update: data })
}
