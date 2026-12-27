import { campRole } from '../camp/access'
import { ZodError } from 'zod'
import type { Prisma } from '@/generated/prisma/client'
import { isApplicationOpen } from '@/modules/event/service'
import { audit } from '@/server/audit'
import { sha256 } from '@/server/crypto'
import { db, isUniqueViolation, type Tx } from '@/server/db'
import { AppError, invalidFrom } from '@/server/errors'
import { assertSafePdf } from '@/server/pdf-check'
import { can, type Grant } from '@/server/permissions'
import { assertSpace } from '@/server/quota'
import { rateLimit } from '@/server/rate-limit'
import { newKey, storage } from '@/server/storage'
import { answersSchema, coreSchema, noticeSchema } from './schema'
import { notify } from '../notify/notify'
import { NOTICE_VERSION } from '../privacy/policy'

type Actor = { id: string; email: string; roles: Grant[] }
type RawForm = Record<string, string>

const CLOSED = 'Bu etkinliğin başvuru süresi açık değil.'
const LOCKED = 'Başvurun gönderildiği için kilitli. Değişiklik için düzeltme talep et.'

async function openEvent(tx: Tx, eventId: string) {
  const event = await tx.event.findUnique({
    where: { id: eventId },
    include: { fields: { where: { active: true }, orderBy: { position: 'asc' } } },
  })
  if (!event || event.status !== 'PUBLISHED') throw new AppError('NOT_FOUND', 'Etkinlik bulunamadı.')
  if (!isApplicationOpen(event)) throw new AppError('CONFLICT', CLOSED)
  return event
}

/** Satırı kilitler: aynı başvuruya aynı anda gelen iki istek sıraya girer. */
async function lockOwn(tx: Tx, userId: string, eventId: string) {
  await tx.application.createMany({ data: { userId, eventId }, skipDuplicates: true })
  await tx.$queryRaw`SELECT 1 FROM "Application" WHERE "eventId" = ${eventId}::uuid AND "userId" = ${userId}::uuid FOR UPDATE`
  return tx.application.findUniqueOrThrow({ where: { eventId_userId: { eventId, userId } } })
}

export const getOwnApplication = (userId: string, eventId: string) =>
  db.application.findUnique({
    where: { eventId_userId: { eventId, userId } },
    include: {
      answers: true,
      transcript: { select: { id: true, originalName: true, size: true } },
      department: { include: { faculty: true } },
      corrections: { orderBy: { createdAt: 'desc' } },
      selection: true,
      invitation: true,
    },
  })

export const listOwnApplications = (userId: string) =>
  db.application.findMany({ where: { userId, event: { status: { not: 'DRAFT' } } }, include: { event: true, selection: true, invitation: true }, orderBy: { event: { applicationOpens: 'desc' } } })

/** Taslakta geçerli olan alanlar kaydedilir, henüz geçersiz olanlar yok sayılır. */
export async function saveDraft(actor: Actor, eventId: string, raw: RawForm) {
  await rateLimit(`taslak:${actor.id}`, 120, 600)
  await db.$transaction(async (tx) => {
    const event = await openEvent(tx, eventId)
    const app = await lockOwn(tx, actor.id, eventId)
    if (app.status !== 'DRAFT') throw new AppError('CONFLICT', LOCKED)
    const data: Prisma.ApplicationUncheckedUpdateInput = {}
    for (const [key, field] of Object.entries(coreSchema.shape)) {
      if (key === 'transcriptId' || key === 'departmentId') continue
      const parsed = field.safeParse(raw[key] ?? '')
      if (parsed.success) Object.assign(data, { [key]: parsed.data })
      else if (!raw[key]) Object.assign(data, { [key]: null })
    }
    const departmentId = coreSchema.shape.departmentId.safeParse(raw.departmentId)
    if (departmentId.success && (await tx.department.count({ where: { id: departmentId.data, active: true } }))) data.departmentId = departmentId.data
    await tx.application.update({ where: { id: app.id }, data })
    const shape = answersSchema(event.fields).shape
    await writeAnswers(tx, app.id, event.fields, (key) => {
      const parsed = shape[key]?.safeParse(raw[key] ?? '')
      return parsed?.success ? String(parsed.data) : undefined
    })
  })
}

async function writeAnswers(tx: Tx, applicationId: string, fields: { id: string; key: string }[], get: (key: string) => string | undefined) {
  for (const f of fields) {
    const value = get(`alan_${f.key}`)
    if (value === undefined) continue
    const id = { applicationId_fieldId: { applicationId, fieldId: f.id } }
    if (value === '') await tx.applicationAnswer.deleteMany({ where: { applicationId, fieldId: f.id } })
    else await tx.applicationAnswer.upsert({ where: id, create: { applicationId, fieldId: f.id, value }, update: { value } })
  }
}

/**
 * Gönderir ve kilitler. Düzeltmeye açılmış başvuruda da aynı yol kullanılır; böylece yarım kalan
 * düzeltme hiçbir zaman kaydedilmez ve önceki geçerli gönderim korunur.
 */
export async function submitApplication(actor: Actor, eventId: string, raw: RawForm) {
  await rateLimit(`gonder:${actor.id}`, 20, 600)
  try {
    return await db.$transaction(async (tx) => {
      const event = await openEvent(tx, eventId)
      const app = await lockOwn(tx, actor.id, eventId)
      if (app.status === 'SUBMITTED') throw new AppError('CONFLICT', LOCKED)

      const parsedCore = coreSchema.safeParse(raw)
      const parsedAnswers = answersSchema(event.fields).safeParse(raw)
      const notice = noticeSchema.safeParse(raw)
      if (!parsedCore.success || !parsedAnswers.success || !notice.success) {
        throw invalidFrom(new ZodError([...(parsedCore.error?.issues ?? []), ...(parsedAnswers.error?.issues ?? []), ...(notice.error?.issues ?? [])]))
      }
      const core = parsedCore.data
      const answers = parsedAnswers.data as Record<string, string>
      const { fullName, departmentId, transcriptId } = core

      const department = await tx.department.findFirst({ where: { id: departmentId, active: true } })
      // Başkasının veya başka etkinliğin dosyası iliştirilemez.
      const file = await tx.storedFile.findFirst({ where: { id: transcriptId, ownerId: actor.id, eventId, kind: 'TRANSCRIPT' } })
      if (!department) throw new AppError('INVALID', 'İşaretli alanları düzelt.', { departmentId: 'Bölümünü seç.' })
      if (!file) throw new AppError('INVALID', 'İşaretli alanları düzelt.', { transcriptId: 'Transkriptini yükle.' })

      const number = (await tx.applicationRevision.count({ where: { applicationId: app.id } })) + 1
      const now = new Date()
      await tx.application.update({ where: { id: app.id }, data: { ...core, status: 'SUBMITTED', submittedAt: app.submittedAt ?? now, noticeVersion: NOTICE_VERSION } })
      await writeAnswers(tx, app.id, event.fields, (key) => String(answers[key] ?? ''))
      await tx.applicationRevision.create({ data: { applicationId: app.id, number, data: { ...core, answers } } })
      await notify(tx, { event, template: number === 1 ? 'basvuru_alindi' : 'basvuru_duzeltildi', people: [{ id: actor.id, email: actor.email, name: fullName }], key: `basvuru:${app.id}:${number}`, path: `/panel/basvurum?etkinlik=${eventId}` })
      await audit({ actorId: actor.id, eventId, action: number === 1 ? 'basvuru.gonderildi' : 'basvuru.duzeltildi', entity: 'Application', entityId: app.id, data: { surum: number } }, tx)
      return app.id
    })
  } catch (e) {
    if (isUniqueViolation(e)) {
      throw new AppError('CONFLICT', 'Bu öğrenci numarasıyla zaten bir başvuru var.', { studentNo: 'Bu numarayla başvuru yapılmış.' })
    }
    throw e
  }
}

export async function uploadTranscript(actor: Actor, eventId: string, name: string, data: Uint8Array) {
  await rateLimit(`yukle:${actor.id}`, 10, 86_400)
  assertSafePdf(data)
  await openEvent(db, eventId)
  await assertSpace(actor.id, eventId, data.byteLength)
  const key = newKey('transkript')
  await storage.put(key, data)
  return db.$transaction(async (tx) => {
    const app = await lockOwn(tx, actor.id, eventId)
    if (app.status === 'SUBMITTED') throw new AppError('CONFLICT', LOCKED)
    const file = await tx.storedFile.create({
      data: {
        ownerId: actor.id, eventId, kind: 'TRANSCRIPT', storageKey: key, mime: 'application/pdf', size: data.byteLength, sha256: sha256(data),
        originalName: name.replace(/[^\p{L}\p{N}._ -]/gu, '_').slice(-120) || 'transkript.pdf',
      },
      select: { id: true, originalName: true, size: true },
    })
    if (app.status === 'DRAFT') await tx.application.update({ where: { id: app.id }, data: { transcriptId: file.id } })
    return file
  })
}

/** Dosyayı yalnızca sahibi veya o etkinliğin başvurularını görebilenler indirebilir. */
export async function readFileFor(actor: Actor, fileId: string) {
  const file = await db.storedFile.findUnique({ where: { id: fileId }, include: { application: { select: { id: true, status: true } }, material: { select: { id: true } } } })
  if (file?.kind === 'MATERIAL') {
    // Kaldırılan materyalin dosyası da açılmaz.
    if (!file.material || !campRole(actor.roles, file.eventId)) throw new AppError('NOT_FOUND', 'Dosya bulunamadı.')
    return { name: file.originalName, mime: file.mime, data: await storage.get(file.storageKey) }
  }
  const own = file?.ownerId === actor.id
  const staff = file && file.application && file.application.status !== 'DRAFT' && can(actor.roles, 'application:read', file.eventId)
  // Dosyanın var olduğu da belli edilmez.
  if (!file || (!own && !staff)) throw new AppError('NOT_FOUND', 'Dosya bulunamadı.')
  if (!own) await audit({ actorId: actor.id, eventId: file.eventId, action: 'transkript.goruntulendi', entity: 'StoredFile', entityId: file.id })
  return { name: file.originalName, mime: file.mime, data: await storage.get(file.storageKey) }
}

// ── Düzeltme ──

export async function requestCorrection(actor: Actor, applicationId: string, reason: string) {
  await rateLimit(`duzeltme:${actor.id}`, 10, 3600)
  try {
    await db.$transaction(async (tx) => {
      const app = await tx.application.findFirst({ where: { id: applicationId, userId: actor.id }, include: { event: true, corrections: true } })
      if (!app) throw new AppError('NOT_FOUND', 'Başvuru bulunamadı.')
      if (app.status !== 'SUBMITTED') throw new AppError('CONFLICT', 'Başvurun şu anda kilitli değil.')
      if (!isApplicationOpen(app.event)) throw new AppError('CONFLICT', CLOSED)
      if (app.corrections.filter((c) => c.status === 'APPROVED').length >= app.event.correctionLimit) {
        throw new AppError('CONFLICT', 'Düzeltme hakkını kullandın.')
      }
      const request = await tx.correctionRequest.create({ data: { applicationId, reason } })
      await audit({ actorId: actor.id, eventId: app.eventId, action: 'duzeltme.istendi', entity: 'CorrectionRequest', entityId: request.id }, tx)
    })
  } catch (e) {
    if (isUniqueViolation(e)) throw new AppError('CONFLICT', 'Bekleyen bir talebin zaten var.')
    throw e
  }
}

export async function decideCorrection(actor: Actor, requestId: string, decision: 'APPROVED' | 'REJECTED', note: string) {
  await db.$transaction(async (tx) => {
    const request = await tx.correctionRequest.findUnique({
      where: { id: requestId },
      include: { application: { include: { event: true, user: { select: { id: true, name: true, email: true } } } } },
    })
    if (!request || !can(actor.roles, 'application:decide', request.application.eventId)) throw new AppError('NOT_FOUND', 'Talep bulunamadı.')
    const { application: app } = request
    if (app.userId === actor.id) throw new AppError('FORBIDDEN', 'Kendi talebine karar veremezsin.')
    await tx.$queryRaw`SELECT 1 FROM "Application" WHERE "id" = ${app.id}::uuid FOR UPDATE`
    if (decision === 'APPROVED') {
      if (!isApplicationOpen(app.event)) throw new AppError('CONFLICT', 'Başvuru süresi bittiği için düzeltmeye açılamaz.')
      const used = await tx.correctionRequest.count({ where: { applicationId: app.id, status: 'APPROVED' } })
      if (used >= app.event.correctionLimit) throw new AppError('CONFLICT', 'Bu aday düzeltme hakkını kullanmış.')
    }
    // Koşullu güncelleme: iki organizatör aynı anda karar verirse ikincisi reddedilir.
    const { count } = await tx.correctionRequest.updateMany({
      where: { id: requestId, status: 'PENDING' },
      data: { status: decision, decidedById: actor.id, decisionNote: note || null, decidedAt: new Date() },
    })
    if (!count) throw new AppError('CONFLICT', 'Bu talep daha önce karara bağlanmış.')
    if (decision === 'APPROVED') await tx.application.update({ where: { id: app.id }, data: { status: 'CORRECTION' } })
    await notify(tx, {
      event: app.event, template: decision === 'APPROVED' ? 'duzeltme_acildi' : 'duzeltme_reddedildi', people: [app.user],
      key: `duzeltme-karari:${requestId}`, path: `/panel/basvurum?etkinlik=${app.eventId}`, vars: { not: note ? `Organizatörün notu: ${note}` : '' },
    })
    await audit({ actorId: actor.id, eventId: app.eventId, action: decision === 'APPROVED' ? 'duzeltme.onaylandi' : 'duzeltme.reddedildi', entity: 'Application', entityId: app.id }, tx)
  })
}
