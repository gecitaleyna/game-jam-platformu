import type { z } from 'zod'
import type { Prisma } from '@/generated/prisma/client'
import { audit } from '@/server/audit'
import { db, isUniqueViolation, type Tx } from '@/server/db'
import { AppError } from '@/server/errors'
import { toWebp } from '@/server/image'
import { can } from '@/server/permissions'
import { assertSpace } from '@/server/quota'
import { rateLimit } from '@/server/rate-limit'
import { sha256 } from '@/server/crypto'
import { newKey, storage } from '@/server/storage'
import { dayTime } from '@/ui/format'
import { campRole } from '../camp/access'
import { lockEvent, slugify, type Actor } from '../event/admin'
import { teamAccess } from '../jam/access'
import { openPackage } from './package'
import type { gameSchema, lateSchema, versionSchema } from './schema'
import { notify } from '../notify/notify'

export const MAX_SHOTS = 8
export const MAX_VERSIONS = 30
const NO_GAME = () => new AppError('NOT_FOUND', 'Oyun bulunamadı.')

/** Teslim anı: jam bitişi ya da organizatörün bu takıma verdiği ek süre. Aynı hesap veritabanı tetikleyicisinde de var. */
export const deadlineOf = (team: { lateUntil: Date | null }, event: { jamEnds: Date }) => new Date(Math.max(+event.jamEnds, +(team.lateUntil ?? 0)))

/** Etkinlik satırı paylaşımlı kilitlenir; süre uzatma veya sonuç kesinleştirme aynı anda araya giremez. */
async function requireSubmitter(tx: Tx, actor: Actor, teamId: string, now = new Date()) {
  await tx.$queryRaw`SELECT 1 FROM "Event" e JOIN "Team" t ON t."eventId" = e."id" WHERE t."id" = ${teamId}::uuid FOR SHARE`
  const { team, member } = await teamAccess(tx, actor, teamId)
  if (!member) throw new AppError('FORBIDDEN', 'Bunu yalnızca takım üyeleri yapabilir.')
  const { event } = team
  if (event.status !== 'PUBLISHED') throw new AppError('CONFLICT', 'Bu etkinlik kapandı.')
  if (event.jamStarts > now) throw new AppError('CONFLICT', 'Oyun sayfası jam başlayınca açılır.')
  if (deadlineOf(team, event) < now) throw new AppError('CONFLICT', `Teslim süresi ${dayTime(deadlineOf(team, event))} tarihinde doldu. Artık değişiklik yapılamaz.`)
  return team
}

async function freeSlug(tx: Tx, title: string, gameId?: string) {
  const base = slugify(title).replace(/^etkinlik$/, 'oyun')
  // Aynı adı aynı anda kaydeden iki takım sırayla adres alır; ikincisi boş olanı görür.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`oyun-adresi:${base}`}, 0))`
  const taken = new Set((await tx.game.findMany({ where: { slug: { startsWith: base }, ...(gameId && { id: { not: gameId } }) }, select: { slug: true } })).map((g) => g.slug))
  let slug = base
  for (let i = 2; taken.has(slug); i++) slug = `${base}-${i}`
  return slug
}

/** Oyun sayfası. Görevler o andaki üyeler için zorunludur; adlar kayda geçer. */
export async function saveGame(actor: Actor, { teamId, duties, data }: z.infer<typeof gameSchema>) {
  try {
    return await db.$transaction(async (tx) => {
      const team = await requireSubmitter(tx, actor, teamId)
      const members = await tx.teamMember.findMany({ where: { teamId }, select: { user: { select: { id: true, name: true } } } })
      const missing = members.filter((m) => !duties[m.user.id])
      if (missing.length) throw new AppError('INVALID', 'İşaretli alanları düzelt.', Object.fromEntries(missing.map((m) => [`gorev_${m.user.id}`, 'Görevini yaz.'])))
      const old = await tx.game.findUnique({ where: { teamId } })
      // Adres yayına kadar oyunun adını izler, yayından sonra kalıcıdır.
      const slug = old && (old.publishedAt || old.title === data.title) ? old.slug : await freeSlug(tx, data.title, old?.id)
      const game = await tx.game.upsert({ where: { teamId }, create: { ...data, slug, teamId, eventId: team.eventId }, update: { ...data, slug } })
      for (const { user } of members) {
        const row = { name: user.name, duty: duties[user.id]! }
        await tx.gameCredit.upsert({ where: { gameId_userId: { gameId: game.id, userId: user.id } }, create: { ...row, gameId: game.id, userId: user.id }, update: row })
      }
      return game.id
    })
  } catch (e) {
    if (isUniqueViolation(e)) throw new AppError('CONFLICT', 'Takım arkadaşın da aynı anda kaydetti. Sayfayı yenileyip yeniden dene.')
    throw e
  }
}

export async function setGameImage(actor: Actor, teamId: string, slot: 'cover' | 'shot', name: string, data: Uint8Array) {
  const { eventId } = await requireSubmitter(db, actor, teamId)
  const image = await toWebp(data, 1600)
  await assertSpace(actor.id, eventId, image.data.byteLength)
  const storageKey = newKey('gorsel')
  await storage.put(storageKey, image.data)
  await db.$transaction(async (tx) => {
    const team = await requireSubmitter(tx, actor, teamId)
    await tx.$queryRaw`SELECT 1 FROM "Game" WHERE "teamId" = ${teamId}::uuid FOR UPDATE`
    const game = await tx.game.findUnique({ where: { teamId }, include: { _count: { select: { shots: true } } } })
    if (!game) throw new AppError('CONFLICT', 'Önce oyun bilgilerini kaydet.')
    if (slot === 'shot' && game._count.shots >= MAX_SHOTS) throw new AppError('CONFLICT', `En fazla ${MAX_SHOTS} ekran görüntüsü eklenebilir.`)
    const file = await tx.storedFile.create({ data: { ownerId: actor.id, eventId: team.eventId, kind: slot === 'cover' ? 'GAME_COVER' : 'GAME_SHOT', storageKey, originalName: name.slice(-120) || 'gorsel', mime: 'image/webp', size: image.data.byteLength, sha256: image.sha256 } })
    if (slot === 'cover') await tx.game.update({ where: { id: game.id }, data: { coverId: file.id } })
    else await tx.gameShot.create({ data: { gameId: game.id, fileId: file.id } })
  })
}

export const removeShot = (actor: Actor, shotId: string) =>
  db.$transaction(async (tx) => {
    const shot = await tx.gameShot.findUnique({ where: { id: shotId }, include: { game: { select: { teamId: true } } } })
    if (!shot) throw new AppError('NOT_FOUND', 'Görsel bulunamadı.')
    await requireSubmitter(tx, actor, shot.game.teamId)
    await tx.gameShot.deleteMany({ where: { id: shotId } })
  })

/** Sunucuya hazır gelen paketi önce ayrıştırır, sonra kısa bir işlemle sürümü yazar. Yeni sürüm kendiliğinden jüriye sunulan sürüm olur. */
export async function submitVersion(actor: Actor, { teamId, notes, downloadUrl }: z.infer<typeof versionSchema>, upload: { name: string; data: Uint8Array } | null) {
  await requireSubmitter(db, actor, teamId)
  await rateLimit(`teslim:${teamId}`, 10, 3600)
  if (!upload && !downloadUrl) throw new AppError('INVALID', 'İşaretli alanları düzelt.', { downloadUrl: 'ZIP yükle ya da indirme bağlantısı yaz.' })
  const opened = upload ? openPackage(upload.data) : null
  if (upload) await assertSpace(actor.id, (await requireSubmitter(db, actor, teamId)).eventId, upload.data.byteLength + opened!.files.reduce((n, f) => n + f.data.byteLength, 0))
  const fileKey = newKey('paket')
  const assets = (opened?.files ?? []).map((f) => ({ ...f, storageKey: newKey('oyun') }))
  if (upload) {
    await storage.put(fileKey, upload.data)
    for (let i = 0; i < assets.length; i += 20) await Promise.all(assets.slice(i, i + 20).map((a) => storage.put(a.storageKey, a.data)))
  }
  return db.$transaction(
    async (tx) => {
      const team = await requireSubmitter(tx, actor, teamId)
      await tx.$queryRaw`SELECT 1 FROM "Game" WHERE "teamId" = ${teamId}::uuid FOR UPDATE`
      const game = await tx.game.findUnique({ where: { teamId }, include: { credits: { select: { userId: true, name: true, duty: true } }, versions: { orderBy: { number: 'desc' }, take: 1, select: { number: true } } } })
      if (!game) throw new AppError('CONFLICT', 'Önce oyun bilgilerini kaydet.')
      if (!game.coverId) throw new AppError('CONFLICT', 'Önce bir kapak görseli yükle.')
      const number = (game.versions[0]?.number ?? 0) + 1
      if (number > MAX_VERSIONS) throw new AppError('CONFLICT', `En fazla ${MAX_VERSIONS} sürüm teslim edilebilir.`)
      const file = upload && (await tx.storedFile.create({ data: { ownerId: actor.id, eventId: team.eventId, kind: 'GAME_FILE', storageKey: fileKey, originalName: upload.name.slice(-120) || 'oyun.zip', mime: 'application/zip', size: upload.data.byteLength, sha256: sha256(upload.data) } }))
      const { title, description, genre, engine, technologies, instructions, videoUrl, repoUrl, credits } = game
      const version = await tx.gameVersion.create({
        data: { gameId: game.id, number, notes, fileId: file?.id ?? null, downloadUrl: downloadUrl || null, playable: opened?.playable ?? false, submittedById: actor.id, snapshot: { title, description, genre, engine, technologies, instructions, videoUrl, repoUrl, credits } },
      })
      if (assets.length) await tx.gameAsset.createMany({ data: assets.map((a) => ({ versionId: version.id, path: a.path, storageKey: a.storageKey, size: a.data.byteLength })) })
      await tx.game.update({ where: { id: game.id }, data: { finalVersionId: version.id } })
      await audit({ actorId: actor.id, eventId: team.eventId, action: 'oyun.teslim', entity: 'Game', entityId: game.id, data: { surum: number } }, tx)
      return { number, playable: version.playable }
    },
    { timeout: 20_000 },
  )
}

export const chooseFinal = (actor: Actor, versionId: string) =>
  db.$transaction(async (tx) => {
    const v = await tx.gameVersion.findUnique({ where: { id: versionId }, include: { game: { select: { id: true, teamId: true } } } })
    if (!v) throw new AppError('NOT_FOUND', 'Sürüm bulunamadı.')
    const team = await requireSubmitter(tx, actor, v.game.teamId)
    await tx.game.update({ where: { id: v.game.id }, data: { finalVersionId: v.id } })
    await audit({ actorId: actor.id, eventId: team.eventId, action: 'oyun.surum_secildi', entity: 'Game', entityId: v.game.id, data: { surum: v.number } }, tx)
    return v.number
  })

// ── Organizatör ──

async function lockGame(tx: Tx, actor: Actor, gameId: string) {
  const found = await tx.game.findUnique({ where: { id: gameId }, select: { eventId: true } })
  if (!found) throw NO_GAME()
  const event = await lockEvent(tx, actor, found.eventId)
  return { event, game: await tx.game.findUniqueOrThrow({ where: { id: gameId }, include: { team: true } }) }
}

export const setPublished = (actor: Actor, gameId: string, publish: boolean) =>
  db.$transaction(async (tx) => {
    const { event, game } = await lockGame(tx, actor, gameId)
    if (!!game.publishedAt === publish) return
    if (publish) {
      if (!game.finalVersionId) throw new AppError('CONFLICT', 'Teslim edilmiş sürümü olmayan oyun yayınlanamaz.')
      if (deadlineOf(game.team, event) >= new Date()) throw new AppError('CONFLICT', 'Takım hâlâ değiştirebiliyor. Oyun, teslim süresi dolunca yayınlanabilir.')
    }
    await tx.game.update({ where: { id: gameId }, data: { publishedAt: publish ? new Date() : null } })
    await audit({ actorId: actor.id, eventId: event.id, action: publish ? 'oyun.yayinlandi' : 'oyun.yayindan_alindi', entity: 'Game', entityId: gameId }, tx)
  })

export const publishAll = (actor: Actor, eventId: string) =>
  db.$transaction(async (tx) => {
    const event = await lockEvent(tx, actor, eventId)
    const rows = await tx.game.findMany({ where: { eventId, publishedAt: null, finalVersionId: { not: null } }, include: { team: true } })
    const ready = rows.filter((g) => deadlineOf(g.team, event) < new Date())
    if (!ready.length) throw new AppError('CONFLICT', 'Yayına hazır oyun yok.')
    await tx.game.updateMany({ where: { id: { in: ready.map((g) => g.id) } }, data: { publishedAt: new Date() } })
    await audit({ actorId: actor.id, eventId, action: 'oyun.toplu_yayin', entity: 'Event', entityId: eventId, data: { sayi: ready.length } }, tx)
    return ready.length
  })

/** Son tarihten sonra teslimin tek yolu: gerekçeli, kayda geçen ve yalnızca o takıma ait ek süre. */
export const allowLate = (actor: Actor, { teamId, until, reason }: z.infer<typeof lateSchema>) =>
  db.$transaction(async (tx) => {
    const found = await tx.team.findUnique({ where: { id: teamId }, select: { eventId: true } })
    if (!found) throw new AppError('NOT_FOUND', 'Takım bulunamadı.')
    const event = await lockEvent(tx, actor, found.eventId)
    const game = await tx.game.findUnique({ where: { teamId }, include: { _count: { select: { reviews: true } } } })
    const fail = (message: string) => new AppError('INVALID', 'İşaretli alanları düzelt.', { until: message })
    if (event.resultsFinalizedAt) throw new AppError('CONFLICT', 'Sonuçlar kesinleştiği için ek süre verilemez.')
    if (game?.publishedAt) throw new AppError('CONFLICT', 'Yayındaki oyuna ek süre verilemez. Önce yayından al.')
    if (game?._count.reviews) throw new AppError('CONFLICT', 'Jüri bu oyunu değerlendirmeye başladı, ek süre verilemez.')
    if (event.jamEnds > new Date()) throw new AppError('CONFLICT', 'Jam sürüyor. Süreyi herkes için Jam sekmesinden uzatabilirsin.')
    if (until <= new Date()) throw fail('Geçmiş bir zaman seçilemez.')
    if (until >= (event.voteOpens ?? event.resultsAt)) throw fail(event.voteOpens ? 'Oylama başlamadan önce olmalı.' : 'Sonuç tarihinden önce olmalı.')
    const team = await tx.team.update({ where: { id: teamId }, data: { lateUntil: until, lateReason: reason }, include: { members: { include: { user: { select: { id: true, name: true, email: true } } } } } })
    await notify(tx, {
      event, template: 'ek_teslim', people: team.members.map((m) => m.user), key: `gecteslim:${teamId}:${+until}`, path: `/panel/jam/${event.id}/teslim`,
      vars: { takim: team.name, tarih: dayTime(until), gerekce: reason },
    })
    await audit({ actorId: actor.id, eventId: event.id, action: 'oyun.ek_sure', entity: 'Team', entityId: teamId, data: { bitis: until.toISOString(), gerekce: reason } }, tx)
  })

// ── Okuma ──

const DETAIL = {
  shots: { orderBy: { id: 'asc' } }, credits: { orderBy: { name: 'asc' } },
  team: { select: { id: true, name: true, number: true, logoId: true, lateUntil: true, members: { select: { userId: true } } } },
  event: true, finalVersion: { include: { file: { select: { size: true, originalName: true } } } },
} satisfies Prisma.GameInclude
export type GameDetail = Prisma.GameGetPayload<{ include: typeof DETAIL }>

export async function getSubmission(actor: Actor, teamId: string) {
  const { team, member } = await teamAccess(db, actor, teamId)
  const [game, members] = await Promise.all([
    db.game.findUnique({ where: { teamId }, include: { ...DETAIL, versions: { orderBy: { number: 'desc' }, include: { submittedBy: { select: { name: true } }, file: { select: { size: true, originalName: true } } } } } }),
    db.teamMember.findMany({ where: { teamId }, orderBy: { user: { name: 'asc' } }, select: { user: { select: { id: true, name: true } } } }),
  ])
  const deadline = deadlineOf(team, team.event)
  const now = new Date()
  return { team, game, members: members.map((m) => m.user), deadline, started: team.event.jamStarts <= now, open: member && team.event.status === 'PUBLISHED' && team.event.jamStarts <= now && deadline >= now }
}

export async function listSubmissions(actor: Actor, eventId: string) {
  if (!can(actor.roles, 'event:edit', eventId)) return []
  const rows = await db.team.findMany({
    where: { eventId, event: { teamsPublishedAt: { not: null } } }, orderBy: { number: 'asc' },
    include: { event: { select: { jamEnds: true } }, game: { include: { finalVersion: true, _count: { select: { versions: true, reviews: true } } } } },
  })
  return rows.map((t) => ({ ...t, deadline: deadlineOf(t, t.event) }))
}

export async function getManagedGame(actor: Actor, eventId: string, gameId: string) {
  return can(actor.roles, 'event:edit', eventId) ? db.game.findFirst({ where: { id: gameId, eventId }, include: DETAIL }) : null
}

export const listPublishedGames = (eventId: string) =>
  db.game.findMany({ where: { eventId, publishedAt: { not: null }, event: { status: { in: ['PUBLISHED', 'ARCHIVED'] } } }, orderBy: { title: 'asc' }, include: { team: { select: { name: true, members: { select: { userId: true } } } }, finalVersion: { select: { playable: true } } } })

/** Kalıcı oyun sayfası; yayın onayı ve etkinliğin durumu sorgunun içindedir. */
export const getPublicGame = (slug: string) =>
  db.game.findFirst({ where: { slug, publishedAt: { not: null }, event: { status: { in: ['PUBLISHED', 'ARCHIVED'] } } }, include: DETAIL })

const isPublic = (g: { publishedAt: Date | null; event: { status: string } }) => !!g.publishedAt && g.event.status !== 'DRAFT'
type Seen = { publishedAt: Date | null; eventId: string; event: { status: string; jamEnds: Date; teamsPublishedAt: Date | null }; team: { lateUntil: Date | null; members: { userId: string }[] } }

/** all: bütün sürümler; final: yalnızca jüriye sunulan sürüm. Jüri, teslim süresi dolmadan hiçbir şey göremez. */
function sight(actor: Actor | null, g: Seen): 'all' | 'final' | null {
  if (actor) {
    const role = campRole(actor.roles, g.eventId)
    if (role === 'manage' || (role === 'teach' && g.event.teamsPublishedAt)) return 'all'
    if (can(actor.roles, 'event:participate', g.eventId) && g.team.members.some((m) => m.userId === actor.id)) return 'all'
    if (can(actor.roles, 'jury:score', g.eventId) && deadlineOf(g.team, g.event) < new Date()) return 'final'
  }
  return isPublic(g) ? 'final' : null
}

const SEEN = { event: { select: { status: true, jamEnds: true, teamsPublishedAt: true } }, team: { select: { lateUntil: true, members: { select: { userId: true } } } } } as const

export async function readGameImage(id: string, actor: () => Promise<Actor | null>) {
  const file = await db.storedFile.findFirst({ where: { id, kind: { in: ['GAME_COVER', 'GAME_SHOT'] } }, include: { gameCover: { include: SEEN }, gameShot: { include: { game: { include: SEEN } } } } })
  const game = file?.gameCover ?? file?.gameShot?.game
  if (!file || !game) throw new AppError('NOT_FOUND', 'Görsel bulunamadı.')
  const open = isPublic(game)
  if (!open && !sight(await actor(), game)) throw new AppError('NOT_FOUND', 'Görsel bulunamadı.')
  return { data: await storage.get(file.storageKey), open }
}

export async function readGameFile(versionId: string, actor: Actor | null) {
  const v = await db.gameVersion.findUnique({ where: { id: versionId }, include: { file: true, game: { include: SEEN } } })
  const level = v && sight(actor, v.game)
  if (!v?.file || !level || (level === 'final' && v.game.finalVersionId !== v.id)) throw new AppError('NOT_FOUND', 'Dosya bulunamadı.')
  return { data: await storage.get(v.file.storageKey), name: `${v.game.slug}-v${v.number}.zip` }
}
