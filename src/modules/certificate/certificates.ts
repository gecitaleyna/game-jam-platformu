import { randomInt } from 'node:crypto'
import type { Event } from '@/generated/prisma/client'
import type { AttendanceStatus, CertificateKind } from '@/generated/prisma/enums'
import type { z } from 'zod'
import { audit } from '@/server/audit'
import { db, type Tx } from '@/server/db'
import { AppError } from '@/server/errors'
import { can } from '@/server/permissions'
import { duration, percent, span } from '@/ui/format'
import { plannedMinutes } from '../camp/pay'
import { attendanceRate, meetsRule } from '../camp/rate'
import { lockEvent, type Actor } from '../event/admin'
import { parseTheme } from '../event/theme'
import { notify } from '../notify/notify'
import { fill } from '../notify/templates'
import { DEFAULTS, KINDS, type Signer, type TemplateValue } from './defaults'
import type { grantSchema, revokeSchema, signersSchema, templateIdSchema, templateSchema } from './schema'

type Reader = Tx | typeof db
export type Candidate = { kind: CertificateKind; awardId: string | null; awardName?: string; user: { id: string; name: string; email: string; active: boolean }; vars: Record<string, string>; ok: boolean; why: string }

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
/** 50 bitlik rastgele numara: sıradan sayılar denenerek başka belge bulunamaz. */
const newNumber = (year: number) => {
  const c = Array.from({ length: 10 }, () => ALPHABET[randomInt(32)]).join('')
  return `GJ${String(year).slice(-2)}-${c.slice(0, 5)}-${c.slice(5)}`
}

export async function templatesOf(tx: Reader, eventId: string) {
  const rows = await tx.certificateTemplate.findMany({ where: { eventId } })
  return Object.fromEntries(KINDS.map((k) => [k, rows.find((r) => r.kind === k) ?? DEFAULTS[k]])) as Record<CertificateKind, TemplateValue>
}

/**
 * Kim hangi belgeyi hak ediyor? Organizatörün gördüğü liste de dağıtım da bu tek işlevi kullanır,
 * ekrandaki "hak etti" ile verilen belge ayrışamaz.
 */
export async function candidates(tx: Reader, event: Event, templates: Record<CertificateKind, TemplateValue>, now = new Date()): Promise<Candidate[]> {
  // Bir transaction tek bağlantı kullanır; sorgular sırayla gider.
  const roles = await tx.roleAssignment.findMany({ where: { eventId: event.id, role: { in: ['PARTICIPANT', 'INSTRUCTOR', 'ASSISTANT', 'JUDGE'] } }, select: { role: true, user: { select: { id: true, name: true, email: true, status: true } } } })
  // Belgeye, başvuruda beyan edilen ad soyad yazılır.
  const names = new Map((await tx.application.findMany({ where: { eventId: event.id, status: { not: 'DRAFT' } }, select: { userId: true, fullName: true } })).map((a) => [a.userId, a.fullName]))
  const trainings = await tx.training.findMany({ where: { eventId: event.id, status: 'PLANNED' }, include: { attendance: { select: { userId: true, status: true } }, staff: { include: { earning: { select: { approvedMinutes: true } } } } } })
  const teams = await tx.team.findMany({ where: { eventId: event.id }, include: { members: { select: { userId: true } }, game: { select: { title: true, finalVersionId: true } } } })
  const reviews = await tx.juryReview.groupBy({ by: ['judgeId'], where: { status: 'SUBMITTED', game: { eventId: event.id } }, _count: true })

  const person = (u: (typeof roles)[number]['user']) => ({ id: u.id, name: names.get(u.id) ?? u.name, email: u.email, active: u.status === 'ACTIVE' })
  const common = { etkinlik: event.name, tarih: span(event.campStarts, event.jamEnds) }
  const mandatory = trainings.filter((t) => t.mandatory)
  const open = mandatory.filter((t) => !t.attendanceClosedAt)
  const early = event.jamEnds > now ? 'Jam henüz bitmedi.' : ''

  const list: Candidate[] = roles.map(({ role, user }) => {
    const kind = role as Exclude<CertificateKind, 'AWARD'>
    const rule = templates[kind]
    const u = person(user)
    const problems = [early]
    const vars: Record<string, string> = { ...common, ad: u.name }
    if (kind === 'PARTICIPANT') {
      const statuses = mandatory.filter((t) => t.attendanceClosedAt).flatMap((t) => t.attendance.filter((a) => a.userId === u.id).map((a) => a.status as AttendanceStatus))
      const rate = attendanceRate(statuses, event)
      const team = teams.find((t) => t.members.some((m) => m.userId === u.id))
      Object.assign(vars, { oran: rate === null ? '-' : percent(rate), takim: team?.name ?? '-', oyun: team?.game?.finalVersionId ? team.game.title : '-' })
      if (rule.needsAttend) {
        if (open.length) problems.push(`${open.length} eğitimin yoklaması kapanmadı.`)
        else if (rate === null && mandatory.length && !statuses.length) problems.push('Devam kaydı yok.')
        else if (!meetsRule(rate, event)) problems.push(`Devam oranı ${percent(rate!)}, koşul ${percent(event.attendanceThreshold)}.`)
      }
      if (rule.needsGame && !team?.game?.finalVersionId) problems.push(team ? 'Takımı oyun teslim etmedi.' : 'Takımı yok.')
    } else if (kind === 'JUDGE') {
      const n = reviews.find((r) => r.judgeId === u.id)?._count ?? 0
      vars.oyun_sayisi = String(n)
      if (rule.needsWork && !n) problems.push('Onayladığı değerlendirme yok.')
    } else {
      const given = trainings.filter((t) => t.endsAt <= now).flatMap((t) => t.staff.filter((s) => s.userId === u.id && s.role === kind).map((s) => s.earning?.approvedMinutes ?? plannedMinutes(t)))
      Object.assign(vars, { egitim_sayisi: String(given.length), sure: duration(given.reduce((a, b) => a + b, 0)) })
      if (rule.needsWork && !given.length) problems.push('Verdiği eğitim yok.')
    }
    const why = problems.filter(Boolean).join(' ')
    return { kind, awardId: null, user: u, vars, ok: !why, why }
  })

  if (event.resultsFinalizedAt && event.resultsAt <= now) {
    const awards = await tx.award.findMany({ where: { eventId: event.id }, orderBy: { position: 'asc' }, include: { winners: { include: { game: { select: { title: true, team: { select: { name: true, members: { select: { user: { select: { id: true, name: true, email: true, status: true } } } } } } } } } } } })
    for (const a of awards) for (const { game } of a.winners) for (const { user } of game.team.members) {
      const u = person(user)
      list.push({ kind: 'AWARD', awardId: a.id, awardName: a.name, user: u, vars: { ...common, ad: u.name, takim: game.team.name, oyun: game.title, odul: a.name }, ok: true, why: '' })
    }
  }
  return list.filter((c) => templates[c.kind].enabled).sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || a.user.name.localeCompare(b.user.name, 'tr'))
}

const same = (c: { kind: CertificateKind; awardId: string | null }, userId: string) => (x: { kind: CertificateKind; awardId: string | null; userId: string }) => x.kind === c.kind && x.awardId === c.awardId && x.userId === userId

/** Belgeleri yazar ve herkese tek bildirim gönderir. Çağıran, etkinlik satırını kilitlemiş olmalı. */
async function write(tx: Tx, event: Event, templates: Record<CertificateKind, TemplateValue>, list: Candidate[], actorId: string | null, issuedAt = new Date()) {
  if (!list.length) return 0
  const signers = (await tx.certificateSigner.findMany({ where: { eventId: event.id }, orderBy: { position: 'asc' } })).map(({ name, title }) => ({ name, title }))
  const accent = parseTheme(event.theme).accent
  const rows = list.map((c) => ({
    number: newNumber(event.year), eventId: event.id, userId: c.user.id, kind: c.kind, awardId: c.awardId, personName: c.user.name, eventName: event.name,
    title: fill(templates[c.kind].title, c.vars), body: fill(templates[c.kind].body, c.vars), accent, signers, issuedById: actorId, issuedAt,
  }))
  await tx.certificate.createMany({ data: rows })
  const people = [...new Map(list.filter((c) => c.user.active).map((c) => [c.user.id, c.user])).values()]
  for (const p of people) {
    const own = rows.filter((r) => r.userId === p.id)
    await notify(tx, { event, template: 'belge', people: [p], key: `belge:${own[0]!.number}`, path: '/panel/belgeler', vars: { belgeler: own.map((r) => `${r.title} (${r.number})`).join('\n') } })
  }
  return rows.length
}

/** Hak edip belgesi olmayanlar. İptal edilen belge kendiliğinden yeniden verilmez, organizatör karar verir. */
async function issueMissing(tx: Tx, event: Event, actorId: string | null, now = new Date()) {
  const templates = await templatesOf(tx, event.id)
  const existing = await tx.certificate.findMany({ where: { eventId: event.id }, select: { kind: true, awardId: true, userId: true } })
  const due = (await candidates(tx, event, templates, now)).filter((c) => c.ok && !existing.some(same(c, c.user.id)))
  const count = await write(tx, event, templates, due, actorId, now)
  if (count) await audit({ actorId, eventId: event.id, action: 'belge.dagitildi', entity: 'Event', entityId: event.id, data: { adet: count } }, tx)
  return count
}

export const issueAll = (actor: Actor, eventId: string) =>
  db.$transaction(async (tx) => {
    const event = await lockEvent(tx, actor, eventId)
    if (event.jamEnds > new Date()) throw new AppError('CONFLICT', 'Belgeler jam bittikten sonra dağıtılabilir.')
    return issueMissing(tx, event, actor.id)
  }, { timeout: 20_000 })

/** Arşivlenmeden önceki son adım: zamanlayıcı henüz uğramadıysa belgeler eksik kalmasın. */
export const issueOnArchive = (tx: Tx, event: Event, actorId: string) => (event.certificatesAuto ? issueMissing(tx, event, actorId) : Promise.resolve(0))

/** Zamanlayıcı: sonuç tarihi geçen etkinliklerde eksik belgeleri verir; yeniden çalışması zararsızdır. */
export async function runCertificates(eventId?: string, now = new Date()) {
  const due = await db.event.findMany({ where: { id: eventId, status: 'PUBLISHED', certificatesAuto: true, resultsAt: { lte: now } }, select: { id: true } })
  let issued = 0
  for (const { id } of due) {
    issued += await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "Event" WHERE "id" = ${id}::uuid FOR UPDATE`
      const event = await tx.event.findUniqueOrThrow({ where: { id } })
      return event.status === 'PUBLISHED' && event.certificatesAuto ? issueMissing(tx, event, null, now) : 0
    }, { timeout: 20_000 })
  }
  return issued
}

/** Belge işlemleri arşivde de açıktır: yanlış belge yıllar sonra fark edilebilir. */
async function lockForCertificates(tx: Tx, actor: Actor, eventId: string) {
  if (!can(actor.roles, 'event:edit', eventId)) throw new AppError('NOT_FOUND', 'Etkinlik bulunamadı.')
  await tx.$queryRaw`SELECT 1 FROM "Event" WHERE "id" = ${eventId}::uuid FOR UPDATE`
  return tx.event.findUniqueOrThrow({ where: { id: eventId } })
}

/** Tek kişiye elle belge: iptalden sonra yenisi ya da gerekçeli istisna. */
export const grant = (actor: Actor, { eventId, userId, kind, awardId, reason }: z.infer<typeof grantSchema>) =>
  db.$transaction(async (tx) => {
    const event = await lockForCertificates(tx, actor, eventId)
    if (event.jamEnds > new Date()) throw new AppError('CONFLICT', 'Belgeler jam bittikten sonra verilebilir.')
    const templates = await templatesOf(tx, eventId)
    const c = (await candidates(tx, event, templates)).find((c) => c.kind === kind && c.user.id === userId && (c.awardId ?? '') === awardId)
    if (!c) throw new AppError('NOT_FOUND', 'Bu kişi bu belge için uygun değil.')
    if (await tx.certificate.count({ where: { eventId, userId, kind, awardId: c.awardId, revokedAt: null } })) throw new AppError('CONFLICT', 'Bu kişinin geçerli belgesi zaten var.')
    if (!c.ok && reason.length < 10) throw new AppError('INVALID', `Koşul sağlanmıyor: ${c.why}`, { reason: 'Yine de vermek için en az 10 karakterlik gerekçe yaz.' })
    await write(tx, event, templates, [c], actor.id)
    await audit({ actorId: actor.id, eventId, action: 'belge.elle_verildi', entity: 'User', entityId: userId, data: { tur: kind, ...(!c.ok && { eksik: c.why, gerekce: reason }) } }, tx)
  })

export const revoke = (actor: Actor, { certificateId, reason }: z.infer<typeof revokeSchema>) =>
  db.$transaction(async (tx) => {
    const found = await tx.certificate.findUnique({ where: { id: certificateId }, select: { eventId: true } })
    if (!found) throw new AppError('NOT_FOUND', 'Belge bulunamadı.')
    const event = await lockForCertificates(tx, actor, found.eventId)
    const c = await tx.certificate.findUniqueOrThrow({ where: { id: certificateId }, include: { user: { select: { id: true, name: true, email: true, status: true } } } })
    if (c.revokedAt) throw new AppError('CONFLICT', 'Bu belge zaten iptal edilmiş.')
    await tx.certificate.update({ where: { id: c.id }, data: { revokedAt: new Date(), revokedById: actor.id, revokeReason: reason } })
    if (c.user.status === 'ACTIVE') await notify(tx, { event, template: 'belge_iptal', people: [c.user], key: `belge-iptal:${c.id}`, path: '/panel/belgeler', vars: { belge: `${c.title} (${c.number})`, gerekce: reason } })
    await audit({ actorId: actor.id, eventId: c.eventId, action: 'belge.iptal', entity: 'Certificate', entityId: c.id, data: { numara: c.number, gerekce: reason } }, tx)
  })

// ── Ayarlar ──

export const saveCertificateTemplate = (actor: Actor, { eventId, kind, ...data }: z.infer<typeof templateSchema>) =>
  db.$transaction(async (tx) => {
    await lockEvent(tx, actor, eventId)
    await tx.certificateTemplate.upsert({ where: { eventId_kind: { eventId, kind } }, create: { eventId, kind, ...data }, update: data })
    await audit({ actorId: actor.id, eventId, action: 'belge.sablon', entity: 'Event', entityId: eventId, data: { tur: kind } }, tx)
  })
export const resetCertificateTemplate = (actor: Actor, { eventId, kind }: z.infer<typeof templateIdSchema>) =>
  db.$transaction(async (tx) => {
    await lockEvent(tx, actor, eventId)
    await tx.certificateTemplate.deleteMany({ where: { eventId, kind } })
  })
export const saveSigners = (actor: Actor, { eventId, certificatesAuto, liste }: z.infer<typeof signersSchema>) =>
  db.$transaction(async (tx) => {
    await lockEvent(tx, actor, eventId)
    await tx.certificateSigner.deleteMany({ where: { eventId } })
    await tx.certificateSigner.createMany({ data: liste.map((s, position) => ({ ...s, eventId, position })) })
    await tx.event.update({ where: { id: eventId }, data: { certificatesAuto } })
    await audit({ actorId: actor.id, eventId, action: 'belge.imzalar', entity: 'Event', entityId: eventId, data: { otomatik: certificatesAuto, imza: liste.length } }, tx)
  })

// ── Okuma ──

export async function getCertificateBoard(actor: Actor, eventId: string) {
  if (!can(actor.roles, 'event:edit', eventId)) return null
  const event = await db.event.findUniqueOrThrow({ where: { id: eventId } })
  const templates = await templatesOf(db, eventId)
  const [list, issued, signers, edits] = await Promise.all([
    candidates(db, event, templates),
    db.certificate.findMany({ where: { eventId }, orderBy: { issuedAt: 'desc' }, include: { issuedBy: { select: { name: true } }, revokedBy: { select: { name: true } } } }),
    db.certificateSigner.findMany({ where: { eventId }, orderBy: { position: 'asc' } }),
    db.certificateTemplate.findMany({ where: { eventId }, select: { kind: true, updatedAt: true } }),
  ])
  const waiting = list.filter((c) => !issued.some((x) => !x.revokedAt && same(c, c.user.id)(x))).map((c) => ({ ...c, revoked: issued.some(same(c, c.user.id)) }))
  return { event, templates, edits, signers, issued, waiting }
}

export const listOwnCertificates = (userId: string) => db.certificate.findMany({ where: { userId }, orderBy: { issuedAt: 'desc' } })

const PUBLIC = { number: true, kind: true, personName: true, eventName: true, title: true, issuedAt: true, revokedAt: true, event: { select: { slug: true, status: true } } } as const
/** Doğrulama sayfası: kişinin e-postası, gerekçe ve veren kişi bilerek dönmez. */
export const verifyCertificate = (number: string) => db.certificate.findUnique({ where: { number }, select: PUBLIC })

/** PDF'i yalnızca sahibi ve etkinliğin organizatörü indirir. */
export async function getCertificateFile(actor: Actor, id: string) {
  const c = await db.certificate.findUnique({ where: { id }, include: { event: { select: { logoId: true } } } })
  if (!c || (c.userId !== actor.id && !can(actor.roles, 'event:edit', c.eventId))) throw new AppError('NOT_FOUND', 'Belge bulunamadı.')
  return { ...c, signers: c.signers as Signer[] }
}

/** Organizatörün gördüğü örnek: gerçek kişi yerine açıklamalar yazılır. */
export async function getCertificateSample(actor: Actor, eventId: string, kind: CertificateKind) {
  if (!can(actor.roles, 'event:edit', eventId)) throw new AppError('NOT_FOUND', 'Etkinlik bulunamadı.')
  const event = await db.event.findUniqueOrThrow({ where: { id: eventId } })
  const t = (await templatesOf(db, eventId))[kind]
  const vars = { etkinlik: event.name, ad: 'Ada Demir', tarih: span(event.campStarts, event.jamEnds), oran: '%92', takim: 'Kök Salanlar', oyun: 'Son Işık', egitim_sayisi: '3', sure: '7 sa 30 dk', oyun_sayisi: '8', odul: 'Birincilik' }
  const signers = await db.certificateSigner.findMany({ where: { eventId }, orderBy: { position: 'asc' } })
  return { number: `GJ${String(event.year).slice(-2)}-00000-00000`, personName: 'Ada Demir', eventName: event.name, title: fill(t.title, vars), body: fill(t.body, vars), accent: parseTheme(event.theme).accent, signers: signers as Signer[], issuedAt: new Date(), revokedAt: null, event: { logoId: event.logoId } }
}
