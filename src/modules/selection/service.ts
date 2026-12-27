import type { Event, Invitation } from '@/generated/prisma/client'
import type { Category, Outcome } from '@/generated/prisma/enums'
import { issueToken } from '@/modules/auth/service'
import { lockEvent, type Actor } from '@/modules/event/admin'
import { audit } from '@/server/audit'
import { db, type Tx } from '@/server/db'
import { env } from '@/server/env'
import { AppError } from '@/server/errors'
import { retryMail } from '@/server/mail'
import { dayTime } from '@/ui/format'
import { allocate, rankCandidates, type Candidate } from './rank'
import { notify } from '../notify/notify'

const PUBLISHED = 'Sonuçlar açıklandığı için bu işlem yapılamaz.'
const CATEGORIES = ['PROGRAMMER', 'DESIGNER'] as const
const quotaOf = (e: Pick<Event, 'programmerQuota' | 'designerQuota'>): Record<Category, number> => ({ PROGRAMMER: e.programmerQuota, DESIGNER: e.designerQuota })

// ── Puanlama ──

/** Her organizatör kendi puanını yazar; başkasının puanını değiştirecek bir yol yoktur. */
export async function saveReview(actor: Actor, input: { applicationId: string; note: string; scores: Record<string, string> }) {
  await db.$transaction(async (tx) => {
    const app = await tx.application.findFirst({ where: { id: input.applicationId, status: { not: 'DRAFT' } } })
    if (!app) throw new AppError('NOT_FOUND', 'Başvuru bulunamadı.')
    const event = await lockEvent(tx, actor, app.eventId, 'application:decide')
    if (event.selectionPublishedAt) throw new AppError('CONFLICT', PUBLISHED)
    if (app.userId === actor.id) throw new AppError('FORBIDDEN', 'Kendi başvurunu puanlayamazsın.')
    const criteria = await tx.criterion.findMany({ where: { eventId: event.id } })
    const errors: Record<string, string> = {}
    const scores = criteria.map((c) => {
      const raw = input.scores[c.id] ?? ''
      if (!/^(\d|10)$/.test(raw)) errors[`puan_${c.id}`] = '0 ile 10 arasında bir puan ver.'
      return { criterionId: c.id, value: Number(raw) }
    })
    if (Object.keys(errors).length) throw new AppError('INVALID', 'İşaretli alanları düzelt.', errors)
    const key = { applicationId: app.id, reviewerId: actor.id }
    const review = await tx.review.upsert({ where: { applicationId_reviewerId: key }, create: { ...key, note: input.note || null }, update: { note: input.note || null } })
    await tx.reviewScore.deleteMany({ where: { reviewId: review.id } })
    await tx.reviewScore.createMany({ data: scores.map((s) => ({ ...s, reviewId: review.id })) })
    await audit({ actorId: actor.id, eventId: event.id, action: 'aday.puanlandi', entity: 'Application', entityId: app.id }, tx)
  })
}

/** Aynı öğrenci numarası veya hesap, daha önceki açıklanmış bir etkinlikte reddedilmiş mi? */
export async function findPreviouslyRejected(tx: Tx, eventId: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT a."id" FROM "Application" a JOIN "Event" e ON e."id" = a."eventId"
    WHERE a."eventId" = ${eventId}::uuid AND a."status" <> 'DRAFT' AND EXISTS (
      SELECT 1 FROM "Selection" s JOIN "Application" p ON p."id" = s."applicationId" JOIN "Event" pe ON pe."id" = p."eventId"
      WHERE s."outcome" = 'REJECTED' AND pe."selectionPublishedAt" IS NOT NULL AND pe."applicationOpens" < e."applicationOpens"
        AND (p."studentNo" = a."studentNo" OR p."userId" = a."userId"))`
  return new Set(rows.map((r) => r.id))
}

export async function loadRanking(tx: Tx, event: Event) {
  // Transaction tek bağlantı kullanır; sorgular bu yüzden sırayla çalışır.
  const apps = await tx.application.findMany({ where: { eventId: event.id, status: { not: 'DRAFT' } }, include: { reviews: { include: { scores: true } } } })
  const criteria = await tx.criterion.findMany({ where: { eventId: event.id } })
  const rejected = await findPreviouslyRejected(tx, event.id)
  const candidates = apps.map((a): Candidate => ({
    id: a.id, category: a.category!, classYear: a.classYear!, gpa: Number(a.gpa), submittedAt: a.submittedAt!,
    previouslyRejected: rejected.has(a.id), reviews: a.reviews.map((r) => r.scores),
  }))
  return rankCandidates(candidates, { ...event, criteria })
}

// ── Liste ──

async function lockForList(tx: Tx, actor: Actor, eventId: string) {
  const event = await lockEvent(tx, actor, eventId, 'application:decide')
  if (event.selectionPublishedAt) throw new AppError('CONFLICT', PUBLISHED)
  if (event.status !== 'PUBLISHED' || event.applicationCloses > new Date()) throw new AppError('CONFLICT', 'Liste, başvuru süresi bitince oluşturulur.')
  return event
}

export const generateList = (actor: Actor, eventId: string) =>
  db.$transaction(async (tx) => {
    const event = await lockForList(tx, actor, eventId)
    const ranked = await loadRanking(tx, event)
    if (!ranked.length) throw new AppError('CONFLICT', 'Bu etkinliğe başvuru yok.')
    const missing = ranked.filter((r) => !r.reviewCount).length
    if (missing) throw new AppError('CONFLICT', `${missing} aday henüz puanlanmadı. Liste için her adayın en az bir puanı olmalı.`)
    const manualRows = await tx.selection.findMany({ where: { eventId, manual: true } })
    const manual = new Map(manualRows.map((m) => [m.applicationId, m.outcome]))
    await tx.selection.deleteMany({ where: { eventId, manual: false } })
    await tx.selection.createMany({
      data: allocate(ranked, manual, quotaOf(event), event.reserveQuota).map(({ row, outcome }) => ({
        applicationId: row.id, eventId, category: row.category, outcome, score: row.total, rank: row.rank,
      })),
    })
    for (const r of ranked.filter((r) => manual.has(r.id))) {
      await tx.selection.update({ where: { applicationId: r.id }, data: { score: r.total, rank: r.rank, category: r.category } })
    }
    await audit({ actorId: actor.id, eventId, action: 'liste.olusturuldu', entity: 'Event', entityId: eventId, data: { aday: ranked.length, elle: manual.size } }, tx)
  })

export const placeManually = (actor: Actor, input: { applicationId: string; outcome: Outcome; reason: string }) =>
  db.$transaction(async (tx) => {
    const app = await tx.application.findFirst({ where: { id: input.applicationId, status: { not: 'DRAFT' } }, select: { eventId: true, userId: true } })
    if (!app) throw new AppError('NOT_FOUND', 'Başvuru bulunamadı.')
    const event = await lockForList(tx, actor, app.eventId)
    if (app.userId === actor.id) throw new AppError('FORBIDDEN', 'Kendi başvurun için karar veremezsin.')
    const row = (await loadRanking(tx, event)).find((r) => r.id === input.applicationId)!
    const previous = await tx.selection.findUnique({ where: { applicationId: input.applicationId } })
    const data = { outcome: input.outcome, reason: input.reason, manual: true, decidedById: actor.id, score: row.total, rank: row.rank, category: row.category }
    await tx.selection.upsert({ where: { applicationId: row.id }, create: { ...data, applicationId: row.id, eventId: event.id }, update: data })
    await audit({ actorId: actor.id, eventId: event.id, action: 'aday.elle_yerlestirildi', entity: 'Application', entityId: row.id, data: { onceki: previous?.outcome ?? null, yeni: input.outcome, gerekce: input.reason } }, tx)
  })

/** Sonuçları açıklar: aynı işlemde davetler ve e-postalar oluşur, ya hepsi ya hiçbiri. */
export const publishList = (actor: Actor, eventId: string) =>
  db.$transaction(
    async (tx) => {
      const event = await lockForList(tx, actor, eventId)
      if (event.campStarts <= new Date()) throw new AppError('CONFLICT', 'Kamp başladığı için sonuç açıklanamaz. Önce tarihleri güncelle.')
      const rows = await tx.selection.findMany({ where: { eventId }, orderBy: { rank: 'asc' }, include: { application: { include: { user: true } } } })
      const total = await tx.application.count({ where: { eventId, status: { not: 'DRAFT' } } })
      if (!total || rows.length !== total) throw new AppError('CONFLICT', 'Listede olmayan adaylar var. Listeyi yeniden oluştur.')
      const quota = quotaOf(event)
      for (const c of CATEGORIES) {
        const count = rows.filter((r) => r.category === c && r.outcome === 'MAIN').length
        if (count > quota[c]) throw new AppError('CONFLICT', `${c === 'PROGRAMMER' ? 'Programcı' : 'Tasarımcı'} kontenjanı ${quota[c]}, asil listede ${count} kişi var.`)
      }
      await tx.event.update({ where: { id: eventId }, data: { selectionPublishedAt: new Date() } })
      for (const r of rows) {
        if (r.outcome === 'MAIN') await invite(tx, event, r.application)
        else {
          await notify(tx, { event, template: r.outcome === 'RESERVE' ? 'yedek' : 'ret', people: [person(r.application)], key: `sonuc:${r.applicationId}`, path: `/panel/basvurum?etkinlik=${eventId}` })
        }
      }
      await audit({ actorId: actor.id, eventId, action: 'sonuc.aciklandi', entity: 'Event', entityId: eventId, data: { aday: rows.length } }, tx)
    },
    { timeout: 30_000 },
  )

// ── Davet ──

type Invitee = { id: string; eventId: string; category: Category | null; fullName: string | null; user: { id: string; name: string; email: string; passwordHash: string | null } }
/** Bildirimlerde başvurudaki ad kullanılır. */
const person = (a: Pick<Invitee, 'fullName' | 'user'>) => ({ id: a.user.id, email: a.user.email, name: a.fullName ?? a.user.name })

/** Bekleyen ve onaylanan davetler yer tutar; süresi dolmuş olan tutmaz. */
async function freePlaces(tx: Tx, event: Event, category: Category) {
  const used = await tx.invitation.count({
    where: { eventId: event.id, category, OR: [{ status: 'ACCEPTED' }, { status: 'PENDING', expiresAt: { gt: new Date() } }] },
  })
  return quotaOf(event)[category] - used
}

/** Etkinlik kilidi altında çağrılır. */
async function invite(tx: Tx, event: Event, app: Invitee) {
  const expiresAt = new Date(Math.min(Date.now() + event.confirmHours * 3_600_000, event.campStarts.getTime()))
  const row = await tx.invitation.upsert({
    where: { applicationId: app.id },
    create: { applicationId: app.id, eventId: event.id, category: app.category!, expiresAt },
    update: { status: 'PENDING', expiresAt, respondedAt: null, round: { increment: 1 } },
  })
  // Parolası olmayan hesaba geçici parola yerine tek kullanımlık etkinleştirme bağlantısı gider.
  const mailUrl = app.user.passwordHash ? undefined : `${env().APP_URL}/etkinlestir?token=${(await issueToken(tx, app.user.id, 'ACTIVATE', expiresAt)).token}`
  await notify(tx, { event, template: 'davet', people: [person(app)], key: `davet:${row.id}:${row.round}`, path: `/panel/basvurum?etkinlik=${event.id}`, vars: { tarih: dayTime(expiresAt) }, mailUrl })
}

/** Boşalan yerlere yedekleri sırayla çağırır. */
async function fillVacancies(tx: Tx, event: Event) {
  if (!event.selectionPublishedAt || event.campStarts <= new Date()) return 0
  let invited = 0
  for (const category of CATEGORIES) {
    const free = await freePlaces(tx, event, category)
    if (free <= 0) continue
    const next = await tx.selection.findMany({
      where: { eventId: event.id, category, outcome: 'RESERVE', application: { invitation: null } },
      orderBy: { rank: 'asc' }, take: free, include: { application: { include: { user: true } } },
    })
    for (const s of next) await invite(tx, event, s.application)
    invited += next.length
  }
  return invited
}

const closeExpired = (tx: Tx, eventId: string) =>
  tx.invitation.updateMany({ where: { eventId, status: 'PENDING', expiresAt: { lte: new Date() } }, data: { status: 'EXPIRED' } })

/** Aday katılımını bildirir. Onayladıktan sonra da kamp başlamadan vazgeçebilir. */
export async function respondInvitation(userId: string, invitationId: string, answer: 'ACCEPT' | 'DECLINE') {
  const mine = { id: invitationId, application: { userId } }
  const found = await db.invitation.findFirst({ where: mine, select: { eventId: true } })
  if (!found) throw new AppError('NOT_FOUND', 'Davet bulunamadı.')
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM "Event" WHERE "id" = ${found.eventId}::uuid FOR UPDATE`
    const event = await tx.event.findUniqueOrThrow({ where: { id: found.eventId } })
    const row = await tx.invitation.findFirstOrThrow({ where: mine, include: { application: { include: { user: true } } } })
    const now = new Date()
    if (event.status !== 'PUBLISHED' || event.campStarts <= now) throw new AppError('CONFLICT', 'Kamp başladığı için yanıtın değiştirilemez.')
    const live = row.status === 'PENDING' && row.expiresAt > now
    if (answer === 'ACCEPT') {
      if (row.status === 'ACCEPTED') return
      if (!live) throw new AppError('CONFLICT', 'Bu davetin süresi dolmuş veya daha önce yanıtlanmış.')
      const accepted = await tx.invitation.count({ where: { eventId: event.id, category: row.category, status: 'ACCEPTED' } })
      if (accepted >= quotaOf(event)[row.category]) throw new AppError('CONFLICT', 'Kontenjan dolu. Organizatörle iletişime geç.')
      await tx.invitation.update({ where: { id: row.id }, data: { status: 'ACCEPTED', respondedAt: now } })
      await tx.roleAssignment.createMany({ data: { userId, role: 'PARTICIPANT', eventId: event.id }, skipDuplicates: true })
      await notify(tx, { event, template: 'katilim', people: [person(row.application)], key: `katilim:${row.id}:${row.round}`, path: '/panel', vars: { tarih: dayTime(event.campStarts), yer: event.location } })
    } else {
      if (!live && row.status !== 'ACCEPTED') throw new AppError('CONFLICT', 'Bu davet daha önce sonuçlanmış.')
      await tx.invitation.update({ where: { id: row.id }, data: { status: 'DECLINED', respondedAt: now } })
      await tx.roleAssignment.deleteMany({ where: { userId, role: 'PARTICIPANT', eventId: event.id } })
      if (event.autoInvite) await fillVacancies(tx, event)
    }
    await audit({ actorId: userId, eventId: event.id, action: answer === 'ACCEPT' ? 'davet.onaylandi' : 'davet.reddedildi', entity: 'Invitation', entityId: row.id }, tx)
  })
}

/** Süresi dolanları kapatır ve boş yerlere yedek çağırır. */
export const inviteReserves = (actor: Actor, eventId: string) =>
  db.$transaction(async (tx) => {
    const event = await lockEvent(tx, actor, eventId, 'application:decide')
    if (!event.selectionPublishedAt) throw new AppError('CONFLICT', 'Önce sonuçları açıkla.')
    if (event.campStarts <= new Date()) throw new AppError('CONFLICT', 'Kamp başladığı için davet gönderilemez.')
    const { count: expired } = await closeExpired(tx, eventId)
    const invited = await fillVacancies(tx, event)
    await audit({ actorId: actor.id, eventId, action: 'yedek.cagrildi', entity: 'Event', entityId: eventId, data: { kapanan: expired, davet: invited } }, tx)
    return { expired, invited }
  })

/** Süresi dolan veya katılmayacağını bildiren adaya, yer varsa yeniden davet gönderir. */
export const renewInvitation = (actor: Actor, invitationId: string) =>
  db.$transaction(async (tx) => {
    const found = await tx.invitation.findUnique({ where: { id: invitationId }, select: { eventId: true } })
    if (!found) throw new AppError('NOT_FOUND', 'Davet bulunamadı.')
    const event = await lockEvent(tx, actor, found.eventId, 'application:decide')
    if (event.campStarts <= new Date()) throw new AppError('CONFLICT', 'Kamp başladığı için davet gönderilemez.')
    await closeExpired(tx, event.id)
    const row = await tx.invitation.findUniqueOrThrow({ where: { id: invitationId }, include: { application: { include: { user: true } } } })
    if (row.status === 'PENDING' || row.status === 'ACCEPTED') throw new AppError('CONFLICT', 'Bu davet zaten geçerli.')
    if ((await freePlaces(tx, event, row.category)) <= 0) throw new AppError('CONFLICT', 'Boş yer yok.')
    await invite(tx, event, row.application)
    await audit({ actorId: actor.id, eventId: event.id, action: 'davet.yenilendi', entity: 'Invitation', entityId: invitationId }, tx)
  })

export const retryEventMail = (actor: Actor, eventId: string, mailId: string) =>
  db.$transaction(async (tx) => {
    await lockEvent(tx, actor, eventId, 'application:decide')
    const { count } = await retryMail(tx, eventId, mailId)
    if (!count) throw new AppError('CONFLICT', 'Bu e-posta yeniden gönderilemez.')
  })

/** Zamanlayıcı çalıştırır: süresi dolan davetleri kapatır, etkinlik izin veriyorsa yedekleri çağırır. */
export async function runInvitationMaintenance() {
  const due = await db.invitation.findMany({
    where: { status: 'PENDING', expiresAt: { lte: new Date() }, event: { status: 'PUBLISHED' } }, distinct: ['eventId'], select: { eventId: true },
  })
  let invited = 0
  for (const { eventId } of due) {
    invited += await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "Event" WHERE "id" = ${eventId}::uuid FOR UPDATE`
      const event = await tx.event.findUniqueOrThrow({ where: { id: eventId } })
      await closeExpired(tx, eventId)
      return event.autoInvite ? fillVacancies(tx, event) : 0
    })
  }
  return { events: due.length, invited }
}

/** Süresi dolan davet, zamanlayıcı henüz çalışmamış olsa da dolmuş görünür. */
export const liveStatus = (i: Pick<Invitation, 'status' | 'expiresAt'>) => (i.status === 'PENDING' && i.expiresAt <= new Date() ? 'EXPIRED' : i.status)
