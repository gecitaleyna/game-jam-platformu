import type { z } from 'zod'
import type { Prisma } from '@/generated/prisma/client'
import { audit } from '@/server/audit'
import { db, isUniqueViolation, type Tx } from '@/server/db'
import { AppError } from '@/server/errors'
import { can } from '@/server/permissions'
import { assertSpace } from '@/server/quota'
import { rateLimit } from '@/server/rate-limit'
import { storage } from '@/server/storage'
import { campRole } from '../camp/access'
import type { Actor } from '../event/admin'
import { tell } from '../notify/notify'
import { discard, keysOf, prepare, type Prepared } from './media'
import { MAX_PHOTOS, type commentSchema, type editPostSchema, type Filters, type postSchema, type reportSchema } from './schema'

export const POST_PAGE = 12
const NOT_FOUND = () => new AppError('NOT_FOUND', 'Paylaşım bulunamadı.')
type Named = Actor & { name: string }

// ── Erişim ──

const manages = (actor: Actor, eventId: string) => can(actor.roles, 'event:edit', eventId)
/** Etkinlikte herhangi bir görevi olan kişi akışı görür, beğenir ve yorum yazar. */
export const isMember = (actor: Actor | null, eventId: string) => !!actor && (manages(actor, eventId) || actor.roles.some((r) => r.eventId === eventId))
/** Paylaşımı katılımcılar, eğitmenler ve organizatörler yapar; jüri yapmaz. */
export const mayPost = (actor: Actor, eventId: string) => campRole(actor.roles, eventId) !== null

/** Dışarıya açık olmanın üç koşulu tek yerde: herkese açık seçilmiş, onaylanmış ve gizlenmemiş. */
const PUBLIC = { visibility: 'PUBLIC' as const, status: 'VISIBLE' as const, approvedAt: { not: null }, event: { status: { in: ['PUBLISHED' as const, 'ARCHIVED' as const] } } }

/** Etkinlik satırı paylaşımlı kilitlenir: arşivleme aynı anda araya giremez. */
async function openEvent(tx: Tx, eventId: string, archived = false) {
  await tx.$queryRaw`SELECT 1 FROM "Event" WHERE "id" = ${eventId}::uuid FOR SHARE`
  const event = await tx.event.findUnique({ where: { id: eventId } })
  if (!event) throw new AppError('NOT_FOUND', 'Etkinlik bulunamadı.')
  if (event.status !== 'PUBLISHED' && !(archived && event.status === 'ARCHIVED')) throw new AppError('CONFLICT', 'Bu etkinliğin paylaşım alanı kapalı.')
  return event
}

/** archived: kişi, arşivlenen etkinlikte de kendi paylaşımını silebilir ve etiketini kaldırabilir. */
/** Üyenin görebildiği paylaşımı satır kilidiyle okur. Gizlenen paylaşımı yalnızca sahibi ve organizatör bulur. */
async function lockPost(tx: Tx, actor: Actor, postId: string, archived = false) {
  const found = await tx.post.findUnique({ where: { id: postId }, select: { eventId: true } })
  if (!found || !isMember(actor, found.eventId)) throw NOT_FOUND()
  const event = await openEvent(tx, found.eventId, archived)
  await tx.$queryRaw`SELECT 1 FROM "Post" WHERE "id" = ${postId}::uuid FOR UPDATE`
  const post = await tx.post.findUnique({ where: { id: postId }, include: { people: true } })
  if (!post || (post.status !== 'VISIBLE' && post.authorId !== actor.id && !manages(actor, post.eventId))) throw NOT_FOUND()
  return { post, event }
}

const approval = (actor: Actor, event: { id: string; mediaApproval: boolean }, visibility: string) => (visibility === 'PUBLIC' && (!event.mediaApproval || manages(actor, event.id)) ? new Date() : null)
const page = (eventId: string, postId: string) => `/panel/paylasim/${eventId}/${postId}`

// ── Yazma ──

export async function createPost(actor: Named, input: z.infer<typeof postSchema>, files: { name: string; data: Uint8Array }[]) {
  const { eventId, people, teams, ...data } = input
  if (!mayPost(actor, eventId)) throw new AppError('NOT_FOUND', 'Etkinlik bulunamadı.')
  await rateLimit(`paylasim:${actor.id}`, 30, 3600)
  if (!files.length && !data.videoUrl) throw new AppError('INVALID', 'En az bir fotoğraf, bir video ya da video bağlantısı ekle.')
  if (files.length > MAX_PHOTOS) throw new AppError('INVALID', `Bir paylaşımda en fazla ${MAX_PHOTOS} dosya olabilir.`)
  await db.$transaction((tx) => openEvent(tx, eventId))
  await assertSpace(actor.id, eventId, files.reduce((n, f) => n + f.data.byteLength, 0))

  const media: Prepared[] = []
  try {
    for (const f of files) media.push(await prepare(f.name.slice(-120) || 'dosya', f.data))
    if (media.filter((m) => m.kind === 'VIDEO').length > 1) throw new AppError('INVALID', 'Bir paylaşımda tek video olabilir.')
    return await db.$transaction(async (tx) => {
      const event = await openEvent(tx, eventId)
      if (data.albumId && !(await tx.album.count({ where: { id: data.albumId, eventId } }))) throw new AppError('INVALID', 'Albüm bulunamadı.')
      if ((await tx.user.count({ where: { id: { in: people }, status: 'ACTIVE', taggable: true, roles: { some: { eventId } } } })) !== people.length) throw new AppError('INVALID', 'Yalnızca bu etkinlikte olan ve etiketlenmeye izin veren kişiler etiketlenebilir.')
      if (teams.length && (!event.teamsPublishedAt || (await tx.team.count({ where: { id: { in: teams }, eventId } })) !== teams.length)) throw new AppError('INVALID', 'Yalnızca bu etkinliğin takımları etiketlenebilir.')
      const post = await tx.post.create({
        data: { ...data, eventId, authorId: actor.id, approvedAt: approval(actor, event, data.visibility), people: { create: people.map((userId) => ({ userId })) }, teams: { create: teams.map((teamId) => ({ teamId })) } },
      })
      for (const [position, m] of media.entries()) {
        const store = (kind: 'POST_IMAGE' | 'POST_THUMB' | 'POST_VIDEO', f: Prepared['full']) => tx.storedFile.create({ data: { ownerId: actor.id, eventId, kind, originalName: m.name, ...f } })
        const file = await store(m.kind === 'VIDEO' ? 'POST_VIDEO' : 'POST_IMAGE', m.full)
        const thumb = m.thumb && (await store('POST_THUMB', m.thumb))
        await tx.postMedia.create({ data: { postId: post.id, position, kind: m.kind, fileId: file.id, thumbId: thumb?.id, width: m.width, height: m.height } })
      }
      await tell(tx, people.filter((id) => id !== actor.id), { eventId, key: `etiket:${post.id}`, title: `${actor.name} seni etiketledi`, body: data.caption || 'Bir paylaşımda etiketlendin. İstersen etiketini kaldırabilirsin.', path: page(eventId, post.id) })
      return { id: post.id, waiting: data.visibility === 'PUBLIC' && !post.approvedAt }
    })
  } catch (e) {
    // Kayıt oluşmadıysa diske yazılan dosyalar da kalmaz.
    await discard(keysOf(media))
    throw e
  }
}

/** Onaylı paylaşımın metni değişirse onay düşer; onaydan sonra içerik değiştirilerek yayına kaçırılamaz. */
export const editPost = (actor: Actor, { postId, ...data }: z.infer<typeof editPostSchema>) =>
  db.$transaction(async (tx) => {
    const { post, event } = await lockPost(tx, actor, postId)
    if (post.authorId !== actor.id) throw new AppError('FORBIDDEN', 'Yalnızca kendi paylaşımını düzenleyebilirsin.')
    if (post.status !== 'VISIBLE') throw new AppError('CONFLICT', 'İncelenen paylaşım düzenlenemez.')
    if (data.albumId && !(await tx.album.count({ where: { id: data.albumId, eventId: event.id } }))) throw new AppError('INVALID', 'İşaretli alanları düzelt.', { albumId: 'Albüm bulunamadı.' })
    const same = post.visibility === data.visibility && post.caption === data.caption
    const approvedAt = same ? post.approvedAt : approval(actor, event, data.visibility)
    await tx.post.update({ where: { id: postId }, data: { ...data, approvedAt } })
    return data.visibility === 'PUBLIC' && !approvedAt
  })

/** Sahibi silince dosyalar da silinir; geride yalnızca işlem kaydı kalır. */
export async function deletePost(actor: Actor, postId: string) {
  const { keys, eventId } = await db.$transaction(async (tx) => {
    const { post } = await lockPost(tx, actor, postId, true)
    if (post.authorId !== actor.id) throw new AppError('FORBIDDEN', 'Yalnızca kendi paylaşımını silebilirsin.')
    const files = await tx.storedFile.findMany({ where: { OR: [{ postMedia: { postId } }, { postThumb: { postId } }] }, select: { id: true, storageKey: true } })
    await tx.post.delete({ where: { id: postId } })
    await tx.storedFile.deleteMany({ where: { id: { in: files.map((f) => f.id) } } })
    await tx.notification.deleteMany({ where: { eventId: post.eventId, path: page(post.eventId, postId) } })
    await audit({ actorId: actor.id, eventId: post.eventId, action: 'paylasim.silindi', entity: 'Post', entityId: postId, data: { durum: post.status } }, tx)
    return { keys: files.map((f) => f.storageKey), eventId: post.eventId }
  })
  await discard(keys)
  return eventId
}

export const untagMe = (actor: Actor, postId: string) =>
  db.$transaction(async (tx) => {
    await lockPost(tx, actor, postId, true)
    await tx.postPerson.deleteMany({ where: { postId, userId: actor.id } })
  })

/** İstenen durumu yazar, tersine çevirmez: çift tıklama beğeniyi geri almaz. */
export async function setLike(actor: Actor, postId: string, on: boolean) {
  await rateLimit(`begeni:${actor.id}`, 200, 600)
  await db.$transaction(async (tx) => {
    const { post } = await lockPost(tx, actor, postId)
    if (post.status !== 'VISIBLE') throw NOT_FOUND()
    if (on) await tx.postLike.createMany({ data: { postId, userId: actor.id }, skipDuplicates: true })
    else await tx.postLike.deleteMany({ where: { postId, userId: actor.id } })
  })
}

export async function addComment(actor: Named, { postId, body }: z.infer<typeof commentSchema>) {
  await rateLimit(`yorum:${actor.id}`, 30, 600)
  await db.$transaction(async (tx) => {
    const { post } = await lockPost(tx, actor, postId)
    if (post.status !== 'VISIBLE') throw NOT_FOUND()
    const row = await tx.postComment.create({ data: { postId, authorId: actor.id, body } })
    if (post.authorId !== actor.id) await tell(tx, [post.authorId], { eventId: post.eventId, key: `yorum:${row.id}`, title: `${actor.name} paylaşımına yorum yazdı`, body, path: page(post.eventId, postId) })
  })
}
export const deleteComment = (actor: Actor, commentId: string) =>
  db.$transaction(async (tx) => {
    const row = await tx.postComment.findUnique({ where: { id: commentId }, select: { postId: true, authorId: true } })
    if (!row) throw new AppError('NOT_FOUND', 'Yorum bulunamadı.')
    await lockPost(tx, actor, row.postId)
    if (row.authorId !== actor.id) throw new AppError('FORBIDDEN', 'Yalnızca kendi yorumunu silebilirsin.')
    await tx.postComment.delete({ where: { id: commentId } })
    await tx.notification.deleteMany({ where: { key: `yorum:${commentId}` } })
  })

/** Bu kadar ayrı kişi bildirince içerik, organizatör bakana kadar gizlenir. */
export const HIDE_AT = 3

/**
 * Uygunsuz içerik bildirimi. Görselde etiketli kişi kaldırılmasını isterse beklemeden gizlenir.
 * Organizatörün "sorun yok" dediği içerik yeni bildirimlerle kendiliğinden gizlenmez.
 */
export async function report(actor: Actor, { postId, commentId, reason, note }: z.infer<typeof reportSchema>) {
  await rateLimit(`bildir:${actor.id}`, 20, 3600)
  try {
    return await db.$transaction(async (tx) => {
      const { post } = await lockPost(tx, actor, postId)
      const comment = commentId ? await tx.postComment.findFirst({ where: { id: commentId, postId } }) : null
      if (commentId && !comment) throw new AppError('NOT_FOUND', 'Yorum bulunamadı.')
      if ((comment ?? post).authorId === actor.id) throw new AppError('CONFLICT', 'Kendi içeriğini bildirmek yerine silebilirsin.')
      await tx.postReport.create({ data: { postId, commentId, reporterId: actor.id, reason, note: note || null } })
      const count = await tx.postReport.count({ where: { postId, commentId, resolvedAt: null } })
      if (comment) {
        const hide = count >= HIDE_AT && !comment.hiddenAt
        if (hide) await tx.postComment.update({ where: { id: comment.id }, data: { hiddenAt: new Date() } })
        return hide
      }
      const hide = post.status === 'VISIBLE' && ((reason === 'PRIVACY' && post.people.some((p) => p.userId === actor.id)) || (count >= HIDE_AT && !post.clearedAt))
      if (hide) await tx.post.update({ where: { id: postId }, data: { status: 'REVIEW' } })
      return hide
    })
  } catch (e) {
    if (isUniqueViolation(e)) throw new AppError('CONFLICT', 'Bunu daha önce bildirdin. Organizatör inceleyecek.')
    throw e
  }
}

// ── Okuma ──

const NAME = { select: { id: true, name: true } }
const CARD = {
  author: NAME, album: { select: { id: true, title: true } },
  media: { orderBy: { position: 'asc' }, select: { id: true, kind: true, fileId: true, thumbId: true, width: true, height: true, file: { select: { mime: true } } } },
  teams: { select: { team: { select: { id: true, name: true } } } },
} satisfies Prisma.PostInclude

/** Gün, Türkiye saatine göredir. */
function where({ album, gun, takim }: Filters): Prisma.PostWhereInput {
  const from = gun && new Date(`${gun}T00:00:00+03:00`)
  return { ...(album && { albumId: album }), ...(takim && { teams: { some: { teamId: takim } } }), ...(from && { createdAt: { gte: from, lt: new Date(+from + 86_400_000) } }) }
}

/** Kişi kendi gizlenen paylaşımını da durumuyla görür. */
export async function listPosts(actor: Actor, eventId: string, filters: Filters) {
  if (!isMember(actor, eventId)) return null
  const filter: Prisma.PostWhereInput = {
    eventId, ...where(filters), ...(filters.kim === 'ben' ? { authorId: actor.id } : { OR: [{ status: 'VISIBLE' }, { authorId: actor.id }] }), ...(filters.kim === 'etiket' && { people: { some: { userId: actor.id } } }),
  }
  const [rows, total] = await Promise.all([
    db.post.findMany({ where: filter, orderBy: { createdAt: 'desc' }, skip: (filters.sayfa - 1) * POST_PAGE, take: POST_PAGE, include: { ...CARD, people: { select: { user: NAME } }, likes: { where: { userId: actor.id }, select: { userId: true } }, _count: { select: { likes: true, comments: { where: { hiddenAt: null } } } } } }),
    db.post.count({ where: filter }),
  ])
  return { rows, total, pages: Math.ceil(total / POST_PAGE) }
}

export async function getPost(actor: Actor, eventId: string, postId: string) {
  if (!isMember(actor, eventId)) return null
  const post = await db.post.findFirst({
    where: { id: postId, eventId },
    include: {
      ...CARD, people: { select: { user: NAME } }, likes: { where: { userId: actor.id }, select: { userId: true } }, _count: { select: { likes: true, comments: { where: { hiddenAt: null } } } },
      comments: { where: { hiddenAt: null }, orderBy: { createdAt: 'asc' }, take: 200, include: { author: NAME } }, reports: { where: { reporterId: actor.id }, select: { commentId: true } }, event: { select: { status: true, name: true } },
    },
  })
  return post && (post.status === 'VISIBLE' || post.authorId === actor.id || manages(actor, eventId)) ? post : null
}

/** Dışarıya yorumlar ve etiketlenen kişilerin adları çıkmaz. */
export async function listPublicPosts(eventId: string, filters: Filters) {
  const filter = { eventId, ...PUBLIC, ...where(filters) }
  const [rows, total] = await Promise.all([
    db.post.findMany({ where: filter, orderBy: { createdAt: 'desc' }, skip: (filters.sayfa - 1) * POST_PAGE, take: POST_PAGE, include: { ...CARD, _count: { select: { likes: true } } } }),
    db.post.count({ where: filter }),
  ])
  return { rows, total, pages: Math.ceil(total / POST_PAGE) }
}
export const countPublicPosts = (eventId: string) => db.post.count({ where: { eventId, ...PUBLIC } })

/** Süzgeçte yalnızca gerçekten paylaşım olan günler ve albümler çıkar. */
export async function filterOptions(eventId: string, open: boolean) {
  const [days, albums] = await Promise.all([
    db.$queryRaw<{ day: string }[]>`
      SELECT DISTINCT to_char("createdAt" AT TIME ZONE 'Europe/Istanbul', 'YYYY-MM-DD') AS "day" FROM "Post"
      WHERE "eventId" = ${eventId}::uuid AND "status" = 'VISIBLE' AND (NOT ${open} OR ("visibility" = 'PUBLIC' AND "approvedAt" IS NOT NULL)) ORDER BY 1 DESC LIMIT 60`,
    db.album.findMany({ where: { eventId, ...(open && { posts: { some: PUBLIC } }) }, orderBy: { createdAt: 'asc' }, select: { id: true, title: true } }),
  ])
  return { days: days.map((d) => d.day), albums }
}

/** Etiketlenebilecek kişiler ve takımlar. E-posta gönderilmez. */
export async function tagOptions(actor: Actor, eventId: string) {
  if (!mayPost(actor, eventId)) return { people: [], teams: [] }
  const [people, teams] = await Promise.all([
    db.user.findMany({ where: { status: 'ACTIVE', taggable: true, roles: { some: { eventId } } }, orderBy: { name: 'asc' }, select: { id: true, name: true } }),
    db.team.findMany({ where: { eventId, event: { teamsPublishedAt: { not: null } } }, orderBy: { number: 'asc' }, select: { id: true, name: true } }),
  ])
  return { people, teams }
}

/** Dosyanın kendisi de paylaşımla aynı kurala bağlıdır: gizlenen paylaşımın görseli adresi bilinse de açılmaz. */
export async function readPostFile(id: string, actor: () => Promise<Actor | null>) {
  const post = { select: { eventId: true, authorId: true, status: true, visibility: true, approvedAt: true, event: { select: { status: true } } } } as const
  const file = await db.storedFile.findFirst({ where: { id, kind: { in: ['POST_IMAGE', 'POST_THUMB', 'POST_VIDEO'] } }, include: { postMedia: { select: { post } }, postThumb: { select: { post } } } })
  const p = (file?.postMedia ?? file?.postThumb)?.post
  if (!file || !p) throw new AppError('NOT_FOUND', 'Dosya bulunamadı.')
  const open = p.visibility === 'PUBLIC' && p.status === 'VISIBLE' && !!p.approvedAt && p.event.status !== 'DRAFT'
  if (!open) {
    const user = await actor()
    if (!user || !isMember(user, p.eventId) || (p.status !== 'VISIBLE' && p.authorId !== user.id && !manages(user, p.eventId))) throw new AppError('NOT_FOUND', 'Dosya bulunamadı.')
  }
  return { read: (range?: { from: number; to: number }) => storage.get(file.storageKey, range), size: file.size, mime: file.mime, open }
}
