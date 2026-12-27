import { assertSpace } from '@/server/quota'
import type { Category } from '@/generated/prisma/enums'
import type { z } from 'zod'
import { audit } from '@/server/audit'
import { db, type Tx } from '@/server/db'
import { AppError } from '@/server/errors'
import { toWebp } from '@/server/image'
import { can } from '@/server/permissions'
import { newKey, storage } from '@/server/storage'
import { campRole } from '../camp/access'
import { attendanceRate, meetsRule } from '../camp/rate'
import { lockEvent, type Actor } from '../event/admin'
import { NO_TEAM, requireMember, teamAccess } from './access'
import { drawTeams } from './draw'
import { CATEGORY_SHORT, type drawSchema, type leaveSchema, type moveSchema, type teamProfileSchema, type teamSettingsSchema } from './schema'
import { notify } from '../notify/notify'

/** Katılımcılar; kategori, puan, sınıf ve bölüm başvurudan gelir. */
async function participants(tx: Tx, eventId: string) {
  const people = await tx.user.findMany({
    where: { roles: { some: { eventId, role: 'PARTICIPANT' } } }, orderBy: { name: 'asc' },
    select: {
      id: true, name: true, email: true,
      applications: { where: { eventId }, select: { category: true, classYear: true, departmentId: true, department: { select: { name: true } }, selection: { select: { score: true } } } },
      attendance: { where: { training: { eventId, mandatory: true, status: 'PLANNED', attendanceClosedAt: { not: null } } }, select: { status: true } },
    },
  })
  return people.map(({ applications: [a], attendance, ...p }) => ({
    ...p, category: a?.category ?? null, classYear: a?.classYear ?? null, departmentId: a?.departmentId ?? null, department: a?.department?.name ?? null,
    score: a?.selection ? Number(a.selection.score) : null, attendance: attendance.map((x) => x.status),
  }))
}

export const saveTeamSettings = (actor: Actor, { eventId, ...data }: z.infer<typeof teamSettingsSchema>) =>
  db.$transaction(async (tx) => {
    const event = await lockEvent(tx, actor, eventId)
    if (event.teamsPublishedAt) throw new AppError('CONFLICT', 'Takımlar açıklandığı için dağılım değiştirilemez.')
    await tx.event.update({ where: { id: eventId }, data })
    await audit({ actorId: actor.id, eventId, action: 'takim.ayar', entity: 'Event', entityId: eventId, data }, tx)
  })

/**
 * Ön izleme oluşturur ya da yeniler. Takımlar açıklanana kadar yalnızca organizatör görür.
 * Her deneme TeamDraw'da kalır; kişi yetmezse işlem bütünüyle geri alınır, eski ön izleme de bozulmaz.
 */
export const createDraw = (actor: Actor, { eventId, method, onlyEligible }: z.infer<typeof drawSchema>) =>
  db.$transaction(async (tx) => {
    const event = await lockEvent(tx, actor, eventId)
    if (event.teamsPublishedAt) throw new AppError('CONFLICT', 'Açıklanan takımlar yeniden oluşturulamaz. Kişileri gerekçesiyle taşıyabilirsin.')
    if (event.jamEnds <= new Date()) throw new AppError('CONFLICT', 'Jam bittiği için takım oluşturulamaz.')
    const everyone = await participants(tx, eventId)
    const people = everyone.flatMap((p) => (p.category && (!onlyEligible || meetsRule(attendanceRate(p.attendance, event), event)) ? [{ ...p, userId: p.id, category: p.category }] : []))
    const settings = { teamCount: event.teamCount, teamProgrammers: event.teamProgrammers, teamDesigners: event.teamDesigners }
    const { teams, gap } = drawTeams(people, settings, method)

    await tx.team.deleteMany({ where: { eventId } })
    for (const [i, members] of teams.entries()) {
      const team = await tx.team.create({ data: { eventId, number: i + 1, name: `Takım ${i + 1}` } })
      await tx.teamMember.createMany({ data: members.map((m) => ({ teamId: team.id, eventId, userId: m.userId, category: m.category })) })
    }
    const number = (await tx.teamDraw.count({ where: { eventId } })) + 1
    await tx.teamDraw.create({ data: { eventId, number, method, settings: { ...settings, onlyEligible, gap }, result: teams.map((t) => t.map((m) => m.userId)), createdById: actor.id } })
    await audit({ actorId: actor.id, eventId, action: 'takim.olusturuldu', entity: 'Event', entityId: eventId, data: { deneme: number, method, ...settings } }, tx)
    return { number, outside: everyone.length - teams.flat().length }
  }, { timeout: 20_000 })

export const publishTeams = (actor: Actor, eventId: string) =>
  db.$transaction(async (tx) => {
    const event = await lockEvent(tx, actor, eventId)
    if (event.teamsPublishedAt) throw new AppError('CONFLICT', 'Takımlar zaten açıklandı.')
    if (event.status !== 'PUBLISHED') throw new AppError('CONFLICT', 'Önce etkinliği yayınla.')
    const teams = await tx.team.findMany({ where: { eventId }, include: { members: { include: { user: { select: { name: true, email: true } } } } } })
    if (!teams.length) throw new AppError('CONFLICT', 'Önce takımları oluştur.')
    const empty = teams.find((t) => !t.members.length)
    if (empty) throw new AppError('CONFLICT', `${empty.name} boş. Birini taşı ya da takımları yeniden oluştur.`)
    await tx.event.update({ where: { id: eventId }, data: { teamsPublishedAt: new Date() } })
    for (const t of teams) {
      await notify(tx, {
        event, template: 'takim', people: t.members.map((m) => ({ id: m.userId, ...m.user })), key: `takim:${eventId}`, path: `/panel/jam/${eventId}/takim/${t.id}`,
        vars: { takim: t.name, uyeler: t.members.map((x) => `- ${x.user.name}, ${CATEGORY_SHORT[x.category].toLocaleLowerCase('tr')}`).join('\n') },
      })
    }
    await audit({ actorId: actor.id, eventId, action: 'takim.aciklandi', entity: 'Event', entityId: eventId, data: { takim: teams.length } }, tx)
  }, { timeout: 20_000 })

async function leave(tx: Tx, eventId: string, userId: string) {
  const old = await tx.teamMember.findUnique({ where: { eventId_userId: { eventId, userId } }, include: { team: true } })
  if (old) await tx.teamMember.delete({ where: { eventId_userId: { eventId, userId } } })
  return old
}

/** Gerekçeli elle değişiklik. teamId boşsa kişi takımsız kalır ama katılımcı olmayı sürdürür. */
export const moveMember = (actor: Actor, { eventId, userId, teamId, category, reason }: z.infer<typeof moveSchema>) =>
  db.$transaction(async (tx) => {
    const event = await lockEvent(tx, actor, eventId)
    const person = (await participants(tx, eventId)).find((p) => p.id === userId)
    if (!person) throw new AppError('NOT_FOUND', 'Bu kişi etkinliğin katılımcısı değil.')
    const target = teamId ? await tx.team.findFirst({ where: { id: teamId, eventId } }) : null
    if (teamId && !target) throw NO_TEAM()
    const old = await leave(tx, eventId, userId)
    if ((old?.teamId ?? null) === (target?.id ?? null)) throw new AppError('CONFLICT', target ? 'Kişi zaten bu takımda.' : 'Kişi zaten bir takımda değil.')
    if (target) {
      const as: Category | '' = old?.category ?? person.category ?? category
      if (!as) throw new AppError('INVALID', 'İşaretli alanları düzelt.', { category: 'Bu kişinin başvurusu yok; görevini seç.' })
      await tx.teamMember.create({ data: { teamId: target.id, eventId, userId, category: as } })
    }
    const change = await tx.teamChange.create({ data: { eventId, userId, actorId: actor.id, fromNumber: old?.team.number, toNumber: target?.number, reason } })
    if (event.teamsPublishedAt) {
      await notify(tx, {
        event, template: 'takim_degisti', people: [person], key: `takimdegisti:${change.id}`, path: `/panel/jam/${eventId}`,
        vars: { durum: target ? `Artık ${target.name} takımındasın.` : 'Takımından ayrıldın. Organizatör seni yeni bir takıma yerleştirecek.', gerekce: reason },
      })
    }
    await audit({ actorId: actor.id, eventId, action: 'takim.tasindi', entity: 'User', entityId: userId, data: { eski: old?.team.number ?? null, yeni: target?.number ?? null } }, tx)
  })

/** Kişi etkinlikten ayrılır: takım üyeliği, rolü ve davetteki yeri aynı işlemde kapanır. */
export const removeParticipant = (actor: Actor, { eventId, userId, reason }: z.infer<typeof leaveSchema>) =>
  db.$transaction(async (tx) => {
    await lockEvent(tx, actor, eventId)
    const old = await leave(tx, eventId, userId)
    if (old) await tx.teamChange.create({ data: { eventId, userId, actorId: actor.id, fromNumber: old.team.number, reason } })
    const { count } = await tx.roleAssignment.deleteMany({ where: { eventId, userId, role: 'PARTICIPANT' } })
    if (!count) throw new AppError('NOT_FOUND', 'Bu kişi etkinliğin katılımcısı değil.')
    await tx.invitation.updateMany({ where: { eventId, application: { userId }, status: 'ACCEPTED' }, data: { status: 'DECLINED' } })
    await audit({ actorId: actor.id, eventId, action: 'katilimci.ayrildi', entity: 'User', entityId: userId, data: { gerekce: reason } }, tx)
  })

// ── Takımın kendi bilgileri ──

export const updateTeam = (actor: Actor, { teamId, name, profile, repoUrl }: z.infer<typeof teamProfileSchema>) =>
  db.$transaction(async (tx) => {
    const team = await requireMember(tx, actor, teamId)
    const taken = await tx.team.findFirst({ where: { eventId: team.eventId, id: { not: teamId }, name: { equals: name, mode: 'insensitive' } } })
    if (taken) throw new AppError('INVALID', 'İşaretli alanları düzelt.', { name: 'Bu adı başka bir takım kullanıyor.' })
    await tx.team.update({ where: { id: teamId }, data: { name, profile, repoUrl: repoUrl || null } })
    await audit({ actorId: actor.id, eventId: team.eventId, action: 'takim.profil', entity: 'Team', entityId: teamId }, tx)
  })

export async function setTeamLogo(actor: Actor, teamId: string, name: string, data: Uint8Array) {
  const { eventId } = await requireMember(db, actor, teamId)
  const image = await toWebp(data, 512)
  await assertSpace(actor.id, eventId, image.data.byteLength)
  const storageKey = newKey('gorsel')
  await storage.put(storageKey, image.data)
  await db.$transaction(async (tx) => {
    const team = await requireMember(tx, actor, teamId)
    const file = await tx.storedFile.create({ data: { ownerId: actor.id, eventId: team.eventId, kind: 'TEAM_LOGO', storageKey, originalName: name.slice(-120) || 'logo', mime: 'image/webp', size: image.data.byteLength, sha256: image.sha256 } })
    await tx.team.update({ where: { id: teamId }, data: { logoId: file.id } })
  })
}

/** Logo etkinliktekilere, devlog görseli yalnızca takım alanına girebilenlere açıktır. */
export async function readTeamImage(actor: Actor, id: string) {
  const file = await db.storedFile.findFirst({ where: { id, kind: { in: ['TEAM_LOGO', 'DEVLOG_IMAGE'] } }, include: { teamLogo: { select: { eventId: true, event: { select: { teamsPublishedAt: true } } } }, devlog: { select: { teamId: true } } } })
  const gone = new AppError('NOT_FOUND', 'Görsel bulunamadı.')
  if (!file) throw gone
  if (file.devlog) await teamAccess(db, actor, file.devlog.teamId)
  else if (!file.teamLogo || !campRole(actor.roles, file.teamLogo.eventId)) throw gone
  return storage.get(file.storageKey)
}

// ── Okuma ──

const LIST = { logo: { select: { id: true } }, members: { orderBy: [{ category: 'asc' as const }, { user: { name: 'asc' as const } }], include: { user: { select: { id: true, name: true } } } } }

/** Açıklanmadan önce takımlar organizatör dışında kimseye dönmez. */
export async function listTeams(actor: Actor, eventId: string) {
  const role = campRole(actor.roles, eventId)
  const event = role && (await db.event.findUnique({ where: { id: eventId }, select: { teamsPublishedAt: true } }))
  if (!event || (!event.teamsPublishedAt && role !== 'manage')) return []
  return db.team.findMany({ where: { eventId }, orderBy: { number: 'asc' }, include: LIST })
}
export const myTeam = (userId: string, eventId: string) =>
  db.team.findFirst({ where: { eventId, event: { teamsPublishedAt: { not: null } }, members: { some: { userId } } }, include: LIST })

/** Organizatörün takım kurma ekranı. */
export async function getTeamBoard(actor: Actor, eventId: string) {
  if (!can(actor.roles, 'event:edit', eventId)) return null
  const event = await db.event.findUniqueOrThrow({ where: { id: eventId } })
  const [everyone, teams, draws, changes] = await Promise.all([
    participants(db, eventId), listTeams(actor, eventId),
    db.teamDraw.findMany({ where: { eventId }, orderBy: { number: 'desc' }, take: 20, include: { createdBy: { select: { name: true } } } }),
    db.teamChange.findMany({ where: { eventId }, orderBy: { createdAt: 'desc' }, take: 50, include: { user: { select: { name: true } }, actor: { select: { name: true } } } }),
  ])
  const placed = new Set(teams.flatMap((t) => t.members.map((m) => m.userId)))
  const people = everyone.map(({ attendance, email: _email, ...p }) => ({ ...p, eligible: meetsRule(attendanceRate(attendance, event), event), placed: placed.has(p.id) }))
  return { event, people, teams, draws, changes }
}
