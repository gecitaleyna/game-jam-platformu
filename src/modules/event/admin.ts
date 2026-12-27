import { assertSpace } from '@/server/quota'
import type { Prisma } from '@/generated/prisma/client'
import type { EventStatus } from '@/generated/prisma/enums'
import { audit } from '@/server/audit'
import { db, isUniqueViolation, type Tx } from '@/server/db'
import { AppError } from '@/server/errors'
import { toWebp } from '@/server/image'
import { can, eventScope, type Grant, type Permission } from '@/server/permissions'
import { newKey, storage } from '@/server/storage'
import type { z } from 'zod'
import type { createSchema, faqSchema, FieldRow, GeneralInput, selectionSettingsSchema, themeFormSchema } from './schema'
import { DEFAULT_INPUTS } from '../jam/defaults'
import { issueOnArchive } from '../certificate/certificates'
import { DEFAULT_CATEGORIES, DEFAULT_TIERS } from '../finance/defaults'
import { DEFAULT_AWARDS, DEFAULT_JURY } from '../jury/defaults'
import { parseTheme } from './theme'

export type Actor = { id: string; roles: Grant[] }

/**
 * Etkinlik satırını kilitler. Kontenjan, liste ve davet işlemleri hep bu kilitle başlar;
 * böylece aynı etkinlikte iki organizatörün işlemi birbirini ezemez.
 */
export async function lockEvent(tx: Tx, actor: Actor, id: string, permission: Permission = 'event:edit') {
  if (!can(actor.roles, permission, id)) throw new AppError('NOT_FOUND', 'Etkinlik bulunamadı.')
  await tx.$queryRaw`SELECT 1 FROM "Event" WHERE "id" = ${id}::uuid FOR UPDATE`
  const event = await tx.event.findUnique({ where: { id } })
  if (!event) throw new AppError('NOT_FOUND', 'Etkinlik bulunamadı.')
  if (event.status === 'ARCHIVED') throw new AppError('CONFLICT', 'Arşivlenen etkinlik değiştirilemez.')
  return event
}

export function listManagedEvents(grants: Grant[]) {
  const scope = eventScope(grants, 'event:edit')
  return db.event.findMany({
    where: scope === 'all' ? {} : { id: { in: scope } },
    orderBy: [{ year: 'desc' }, { applicationOpens: 'desc' }],
    include: { _count: { select: { applications: { where: { status: { not: 'DRAFT' } } } } } },
  })
}

export async function getManagedEvent(grants: Grant[], id: string, permission: Permission = 'event:edit') {
  if (!can(grants, permission, id)) return null
  return db.event.findUnique({
    where: { id },
    include: {
      faqs: { orderBy: { position: 'asc' } },
      fields: { where: { active: true }, orderBy: { position: 'asc' }, include: { _count: { select: { answers: true } } } },
      criteria: { orderBy: { position: 'asc' } },
    },
  })
}

export const slugify = (v: string) =>
  v.toLocaleLowerCase('tr').replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'etkinlik'

const DATES = ['applicationOpens', 'applicationCloses', 'campStarts', 'campEnds', 'jamStarts', 'jamEnds', 'resultsAt'] as const
const DAY = 86_400_000

const BLANK = {
  summary: 'Kısa bir özet yaz.', description: 'Etkinliği anlat.', location: 'Balıkesir Üniversitesi', contactEmail: '', rules: [] as string[],
  programmerQuota: 16, designerQuota: 8, theme: {} as Prisma.InputJsonValue,
}
const DEFAULT_CRITERIA = [['Teknik hazırlık', 40], ['Motivasyon', 35], ['Portfolyo', 25]] as const

/**
 * Yeni etkinlik her zaman taslak başlar. Kopyalamada ayarlar yeni satırlara yazılır,
 * paylaşılmaz; yeni etkinliği düzenlemek eskisini değiştiremez. Başvurular ve kişiler kopyalanmaz.
 */
export async function createEvent(actor: Actor & { email: string }, { name, year, sourceId }: z.infer<typeof createSchema>) {
  if (eventScope(actor.roles, 'event:edit').length === 0) throw new AppError('FORBIDDEN', 'Etkinlik oluşturma yetkin yok.')
  return db.$transaction(async (tx) => {
    const source = sourceId
      ? await tx.event.findUnique({ where: { id: sourceId }, include: { faqs: true, fields: { where: { active: true } }, criteria: true, inputTypes: true, juryCriteria: true, awards: true, mailTemplates: true, certificateTemplates: true, certificateSigners: true, sponsorTiers: true, budgetCategories: true } })
      : null
    if (sourceId && (!source || !can(actor.roles, 'event:edit', sourceId))) throw new AppError('NOT_FOUND', 'Kopyalanacak etkinlik bulunamadı.')

    const start = Math.floor(Date.now() / DAY) * DAY + 30 * DAY + 6 * 3_600_000
    const offsets = [0, 14, 21, 25, 26, 28, 29]
    const dates = Object.fromEntries(
      DATES.map((key, i) => {
        if (!source) return [key, new Date(start + offsets[i]! * DAY)]
        const d = new Date(source[key])
        d.setUTCFullYear(d.getUTCFullYear() + year - source.year)
        return [key, d]
      }),
    ) as Record<(typeof DATES)[number], Date>

    const base = slugify(`${name} ${name.includes(String(year)) ? '' : year}`)
    const taken = new Set((await tx.event.findMany({ where: { slug: { startsWith: base } }, select: { slug: true } })).map((e) => e.slug))
    let slug = base
    for (let i = 2; taken.has(slug); i++) slug = `${base}-${i}`

    const event = await tx.event.create({
      data: {
        ...BLANK, contactEmail: actor.email,
        ...(source && {
          summary: source.summary, description: source.description, location: source.location, contactEmail: source.contactEmail, rules: source.rules,
          programmerQuota: source.programmerQuota, designerQuota: source.designerQuota, correctionLimit: source.correctionLimit, transcriptKeepMonths: source.transcriptKeepMonths, personalKeepMonths: source.personalKeepMonths, listed: source.listed,
          theme: source.theme as Prisma.InputJsonValue, logoId: source.logoId, coverId: source.coverId,
          priorityClasses: source.priorityClasses, classBonus: source.classBonus, rejectedBonus: source.rejectedBonus,
          reserveQuota: source.reserveQuota, confirmHours: source.confirmHours, autoInvite: source.autoInvite,
          attendanceThreshold: source.attendanceThreshold, lateAfterMinutes: source.lateAfterMinutes, lateCredit: source.lateCredit, excusedIgnored: source.excusedIgnored,
          teamCount: source.teamCount, teamProgrammers: source.teamProgrammers, teamDesigners: source.teamDesigners, jamRules: source.jamRules, reminderHours: source.reminderHours, mediaApproval: source.mediaApproval, certificatesAuto: source.certificatesAuto,
          // Oylama tarihleri kopyalanmadığı için oya dayanan eşitlik kuralı da taşınmaz.
          tieRule: source.tieRule === 'VOTES' ? 'CRITERIA' : source.tieRule,
        }),
        ...dates, name, year, slug,
        faqs: { create: source?.faqs.map(({ question, answer, position }) => ({ question, answer, position })) },
        fields: { create: source?.fields.map(({ key, label, help, type, required, options, position }) => ({ key, label, help, type, required, options, position })) },
        mailTemplates: { create: source?.mailTemplates.map(({ key, subject, body }) => ({ key, subject, body, updatedById: actor.id })) },
        certificateTemplates: { create: source?.certificateTemplates.map(({ eventId: _, updatedAt: __, ...t }) => t) },
        certificateSigners: { create: source?.certificateSigners.map(({ position, name, title }) => ({ position, name, title })) },
        // Sponsorlar ve harcamalar o yıla aittir; yalnızca kategoriler ve plan taşınır.
        sponsorTiers: { create: source?.sponsorTiers.map(({ name, position }) => ({ name, position })) ?? DEFAULT_TIERS.map((name, position) => ({ name, position })) },
        budgetCategories: { create: source?.budgetCategories.map(({ kind, name, plannedKurus, position }) => ({ kind, name, plannedKurus, position })) ?? DEFAULT_CATEGORIES.map((c, position) => ({ ...c, position })) },
        inputTypes: { create: (source?.inputTypes ?? DEFAULT_INPUTS).map(({ kind, label, count, position }) => ({ kind, label, count, position })) },
        criteria: {
          create: source?.criteria.length
            ? source.criteria.map(({ label, help, weight, position }) => ({ label, help, weight, position }))
            : DEFAULT_CRITERIA.map(([label, weight], position) => ({ label, weight, position })),
        },
        juryCriteria: { create: (source?.juryCriteria.length ? source.juryCriteria : DEFAULT_JURY).map(({ label, help, min, max, weight, position }) => ({ label, help, min, max, weight, position })) },
      },
      include: { juryCriteria: true },
    })
    await tx.award.createMany({
      data: (source ? source.awards : DEFAULT_AWARDS).map(({ name, kind, place, position, ...a }) => {
        const from = 'criterionId' in a ? source!.juryCriteria.find((c) => c.id === a.criterionId) : undefined
        return { eventId: event.id, name, kind, place, position, criterionId: from ? event.juryCriteria.find((c) => c.position === from.position)!.id : null }
      }),
    })
    // Sistem yöneticisi olmayan kişi, açtığı etkinliğin organizatörü olur.
    if (!can(actor.roles, 'event:edit')) await tx.roleAssignment.create({ data: { userId: actor.id, role: 'ORGANIZER', eventId: event.id } })
    await audit({ actorId: actor.id, eventId: event.id, action: source ? 'etkinlik.kopyalandi' : 'etkinlik.olusturuldu', entity: 'Event', entityId: event.id, data: source ? { kaynak: source.id } : undefined }, tx)
    return event.id
  })
}

const holding = () => ({ OR: [{ status: 'ACCEPTED' as const }, { status: 'PENDING' as const, expiresAt: { gt: new Date() } }] })

export async function updateGeneral(actor: Actor, { eventId, ...input }: GeneralInput) {
  try {
    await db.$transaction(async (tx) => {
      const event = await lockEvent(tx, actor, eventId)
      if (event.status !== 'DRAFT' && input.slug !== event.slug) {
        throw new AppError('INVALID', 'İşaretli alanları düzelt.', { slug: 'Yayındaki etkinliğin adresi değiştirilemez.' })
      }
      // Form dakika hassasiyetindedir; saniye farkı değişiklik sayılmaz.
      const sameEnd = Math.floor(+event.jamEnds / 60_000) === Math.floor(+input.jamEnds / 60_000)
      if (sameEnd) input.jamEnds = event.jamEnds
      else if (event.status === 'PUBLISHED' && event.jamStarts <= new Date()) throw new AppError('INVALID', 'İşaretli alanları düzelt.', { jamEnds: 'Jam başladı. Süreyi gerekçesiyle Jam sekmesinden uzat.' })
      const theme = await tx.jamTheme.findUnique({ where: { eventId }, select: { revealAt: true } })
      if (theme && theme.revealAt >= input.jamEnds) throw new AppError('INVALID', 'İşaretli alanları düzelt.', { jamEnds: 'Jam teması bu tarihten sonra açıklanıyor. Önce Jam sekmesinden açıklanma zamanını değiştir.' })
      if (event.inputsDue && event.inputsDue > input.jamStarts) throw new AppError('INVALID', 'İşaretli alanları düzelt.', { jamStarts: 'Yaratıcı girdilerin son tarihi bundan sonra. Önce Girdiler sekmesinden değiştir.' })
      if (event.voteOpens && event.voteOpens < input.jamEnds) throw new AppError('INVALID', 'İşaretli alanları düzelt.', { jamEnds: 'Halk oylaması bundan önce başlıyor. Önce Jüri sekmesinden değiştir.' })
      if (event.voteCloses && event.voteCloses > input.resultsAt) throw new AppError('INVALID', 'İşaretli alanları düzelt.', { resultsAt: 'Halk oylaması bundan sonra bitiyor. Önce Jüri sekmesinden değiştir.' })
      if (event.resultsFinalizedAt && event.resultsAt <= new Date() && Math.floor(+event.resultsAt / 60_000) !== Math.floor(+input.resultsAt / 60_000)) throw new AppError('INVALID', 'İşaretli alanları düzelt.', { resultsAt: 'Sonuçlar açıklandı, tarih değiştirilemez.' })
      for (const [category, key] of [['PROGRAMMER', 'programmerQuota'], ['DESIGNER', 'designerQuota']] as const) {
        const used = await tx.invitation.count({ where: { ...holding(), eventId, category } })
        if (input[key] < used) throw new AppError('INVALID', 'İşaretli alanları düzelt.', { [key]: `Şu anda ${used} kişi davetli veya onaylı; daha düşük olamaz.` })
      }
      const changed = (Object.keys(input) as (keyof typeof input)[]).filter((k) => String(event[k]) !== String(input[k]))
      if (!changed.length) return
      await tx.event.update({ where: { id: eventId }, data: input })
      await audit({ actorId: actor.id, eventId, action: 'etkinlik.guncellendi', entity: 'Event', entityId: eventId, data: { alanlar: changed } }, tx)
    })
  } catch (e) {
    if (isUniqueViolation(e)) throw new AppError('CONFLICT', 'İşaretli alanları düzelt.', { slug: 'Bu adres kullanılıyor.' })
    throw e
  }
}

export const updateTheme = (actor: Actor, { eventId, ...theme }: z.infer<typeof themeFormSchema>) =>
  db.$transaction(async (tx) => {
    const event = await lockEvent(tx, actor, eventId)
    if (theme.hero === 'kapak' && !event.coverId) throw new AppError('INVALID', 'İşaretli alanları düzelt.', { hero: 'Önce bir kapak görseli yükle.' })
    await tx.event.update({ where: { id: eventId }, data: { theme } })
    await audit({ actorId: actor.id, eventId, action: 'etkinlik.gorunum', entity: 'Event', entityId: eventId }, tx)
  })

export type ImageSlot = 'logo' | 'cover'
export async function setImage(actor: Actor, eventId: string, slot: ImageSlot, name: string, data: Uint8Array) {
  if (!can(actor.roles, 'event:edit', eventId)) throw new AppError('NOT_FOUND', 'Etkinlik bulunamadı.')
  const image = await toWebp(data, slot === 'logo' ? 512 : 1920)
  await assertSpace(actor.id, eventId, image.data.byteLength)
  const storageKey = newKey('gorsel')
  await storage.put(storageKey, image.data)
  return db.$transaction(async (tx) => {
    await lockEvent(tx, actor, eventId)
    const file = await tx.storedFile.create({
      data: { ownerId: actor.id, eventId, kind: slot === 'logo' ? 'EVENT_LOGO' : 'EVENT_COVER', storageKey, originalName: name.slice(-120) || 'gorsel', mime: 'image/webp', size: image.data.byteLength, sha256: image.sha256 },
    })
    await tx.event.update({ where: { id: eventId }, data: slot === 'logo' ? { logoId: file.id } : { coverId: file.id } })
    await audit({ actorId: actor.id, eventId, action: `etkinlik.${slot === 'logo' ? 'logo' : 'kapak'}`, entity: 'StoredFile', entityId: file.id }, tx)
    return file.id
  })
}

export const removeImage = (actor: Actor, eventId: string, slot: ImageSlot) =>
  db.$transaction(async (tx) => {
    const event = await lockEvent(tx, actor, eventId)
    const theme = parseTheme(event.theme)
    await tx.event.update({
      where: { id: eventId },
      // Kapak kalkınca kapaklı görünüm boş kalmasın.
      data: slot === 'logo' ? { logoId: null } : { coverId: null, theme: { ...theme, hero: theme.hero === 'kapak' ? 'sade' : theme.hero } },
    })
  })

/** Görsel, yayındaki bir etkinlikte kullanılıyorsa herkese; taslakta yalnızca düzenleyenlere açıktır. */
export async function readEventImage(id: string, grants: () => Promise<Grant[]>) {
  const file = await db.storedFile.findFirst({
    where: { id, kind: { in: ['EVENT_LOGO', 'EVENT_COVER', 'SPONSOR_LOGO'] } },
    include: { sponsor: { select: { visible: true, event: { select: { id: true, status: true } } } }, logoOf: { select: { id: true, status: true } }, coverOf: { select: { id: true, status: true } } },
  })
  const events = file ? [...file.logoOf, ...file.coverOf, ...(file.sponsor ? [file.sponsor.event] : [])] : []
  // Gizlenen sponsorun logosu da yalnızca düzenleyenlere açıktır.
  const open = file?.sponsor?.visible !== false && events.some((e) => e.status !== 'DRAFT')
  if (!file || (!open && !(await grants().then((g) => events.some((e) => can(g, 'event:edit', e.id)))))) throw new AppError('NOT_FOUND', 'Görsel bulunamadı.')
  return { data: await storage.get(file.storageKey), mime: file.mime, open }
}

export const updateFaqs = (actor: Actor, { eventId, liste }: z.infer<typeof faqSchema>) =>
  db.$transaction(async (tx) => {
    await lockEvent(tx, actor, eventId)
    await tx.faq.deleteMany({ where: { eventId } })
    await tx.faq.createMany({ data: liste.map((f, position) => ({ ...f, eventId, position })) })
    await audit({ actorId: actor.id, eventId, action: 'etkinlik.sss', entity: 'Event', entityId: eventId }, tx)
  })

/** Yanıtlanmış alan silinmez, gizlenir; eski başvuruların yanıtları kaybolmaz. */
export const updateFields = (actor: Actor, eventId: string, rows: FieldRow[]) =>
  db.$transaction(async (tx) => {
    await lockEvent(tx, actor, eventId)
    const existing = await tx.formField.findMany({ where: { eventId }, include: { _count: { select: { answers: true } } } })
    const keep = new Set(rows.map((r) => r.id))
    for (const f of existing.filter((f) => !keep.has(f.id))) {
      if (f._count.answers) await tx.formField.update({ where: { id: f.id }, data: { active: false } })
      else await tx.formField.delete({ where: { id: f.id } })
    }
    const keys = new Set(existing.map((f) => f.key))
    for (const [position, { id, help, ...row }] of rows.entries()) {
      const data = { ...row, help: help || null, options: row.type === 'SELECT' ? row.options : [], position, active: true }
      const current = existing.find((f) => f.id === id)
      if (id && !current) throw new AppError('NOT_FOUND', 'Alan bulunamadı.')
      if (current) {
        if (current.type !== row.type && current._count.answers) {
          throw new AppError('INVALID', 'İşaretli alanları düzelt.', { [`liste.${position}.type`]: 'Yanıtlanmış alanın türü değiştirilemez. Yeni alan ekle.' })
        }
        await tx.formField.update({ where: { id: current.id }, data })
      } else {
        const base = slugify(row.label).replaceAll('-', '_').slice(0, 40)
        let key = base
        for (let i = 2; keys.has(key); i++) key = `${base}_${i}`
        keys.add(key)
        await tx.formField.create({ data: { ...data, eventId, key } })
      }
    }
    await audit({ actorId: actor.id, eventId, action: 'etkinlik.form', entity: 'Event', entityId: eventId, data: { alan: rows.length } }, tx)
  })

export const updateSelectionSettings = (actor: Actor, { eventId, liste, ...settings }: z.infer<typeof selectionSettingsSchema>) =>
  db.$transaction(async (tx) => {
    const event = await lockEvent(tx, actor, eventId)
    if (event.selectionPublishedAt) throw new AppError('CONFLICT', 'Sonuçlar açıklandığı için seçim ayarları değiştirilemez.')
    const existing = await tx.criterion.findMany({ where: { eventId }, include: { _count: { select: { scores: true } } } })
    const keep = new Set(liste.map((c) => c.id))
    for (const c of existing.filter((c) => !keep.has(c.id))) {
      if (c._count.scores) throw new AppError('CONFLICT', `“${c.label}” ölçütüyle puan verilmiş, silinemez. Ağırlığını düşürebilirsin.`)
      await tx.criterion.delete({ where: { id: c.id } })
    }
    const scored = existing.some((c) => c._count.scores)
    for (const [position, { id, help, ...row }] of liste.entries()) {
      const data = { ...row, help: help || null, position }
      if (id) {
        if (!existing.some((c) => c.id === id)) throw new AppError('NOT_FOUND', 'Ölçüt bulunamadı.')
        await tx.criterion.update({ where: { id }, data })
      } else {
        // Yarım puanlanmış adaylar oluşmasın.
        if (scored) throw new AppError('CONFLICT', 'Puanlama başladığı için yeni ölçüt eklenemez.')
        await tx.criterion.create({ data: { ...data, eventId } })
      }
    }
    await tx.event.update({ where: { id: eventId }, data: settings })
    await audit({ actorId: actor.id, eventId, action: 'secim.ayarlandi', entity: 'Event', entityId: eventId, data: { agirliklar: Object.fromEntries(liste.map((c) => [c.label, c.weight])) } }, tx)
  })

export const setEventStatus = (actor: Actor, eventId: string, status: EventStatus) =>
  db.$transaction(async (tx) => {
    const event = await lockEvent(tx, actor, eventId)
    const move = `${event.status}>${status}`
    if (move === 'PUBLISHED>DRAFT') {
      if (await tx.application.count({ where: { eventId } })) throw new AppError('CONFLICT', 'Başvurusu olan etkinlik taslağa alınamaz. Listeden gizleyebilirsin.')
    } else if (move === 'PUBLISHED>ARCHIVED') {
      if (event.resultsAt > new Date()) throw new AppError('CONFLICT', 'Sonuç tarihi geçmeden etkinlik arşivlenemez.')
      await issueOnArchive(tx, event, actor.id)
    } else if (move !== 'DRAFT>PUBLISHED') throw new AppError('CONFLICT', 'Bu durum değişikliği yapılamaz.')
    await tx.event.update({ where: { id: eventId }, data: { status } })
    await audit({ actorId: actor.id, eventId, action: 'etkinlik.durum', entity: 'Event', entityId: eventId, data: { onceki: event.status, yeni: status } }, tx)
  }, { timeout: 20_000 })
