import type { z } from 'zod'
import { audit } from '@/server/audit'
import { db, isUniqueViolation } from '@/server/db'
import { AppError } from '@/server/errors'
import { can } from '@/server/permissions'
import { lockEvent, type Actor } from '../event/admin'
import { tell } from '../notify/notify'
import type { albumSchema, mediaSettingsSchema, moderateCommentSchema, moderateSchema } from './schema'

const NAME = { select: { name: true } }

/** Karar bekleyenler: bildirilenler ve herkese açılmak için onay isteyenler. */
export async function getModeration(actor: Actor, eventId: string) {
  if (!can(actor.roles, 'event:edit', eventId)) return null
  const media = { orderBy: { position: 'asc' as const }, include: { file: { select: { mime: true } } } }
  const open = { where: { resolvedAt: null }, orderBy: { createdAt: 'asc' as const }, include: { reporter: NAME } }
  const [reported, waiting, comments, hidden, albums] = await Promise.all([
    db.post.findMany({ where: { eventId, OR: [{ status: 'REVIEW' }, { reports: { some: { resolvedAt: null, commentId: null } } }] }, orderBy: { createdAt: 'asc' }, take: 50, include: { author: NAME, media, reports: { ...open, where: { resolvedAt: null, commentId: null } } } }),
    db.post.findMany({ where: { eventId, status: 'VISIBLE', visibility: 'PUBLIC', approvedAt: null }, orderBy: { createdAt: 'asc' }, take: 50, include: { author: NAME, media } }),
    db.postComment.findMany({ where: { post: { eventId }, reports: { some: { resolvedAt: null } } }, orderBy: { createdAt: 'asc' }, take: 50, include: { author: NAME, reports: open } }),
    db.post.findMany({ where: { eventId, status: 'HIDDEN' }, orderBy: { createdAt: 'desc' }, take: 20, include: { author: NAME, media } }),
    db.album.findMany({ where: { eventId }, orderBy: { createdAt: 'asc' }, include: { _count: { select: { posts: true } } } }),
  ])
  return { reported, waiting, comments, hidden, albums }
}
export const countModeration = (eventId: string) =>
  db.post.count({ where: { eventId, OR: [{ status: 'REVIEW' }, { reports: { some: { resolvedAt: null } } }, { status: 'VISIBLE', visibility: 'PUBLIC', approvedAt: null }] } })

const DECISION = { KEEP: 'paylasim.uygun', HIDE: 'paylasim.kaldirildi', APPROVE: 'paylasim.herkese_acildi', KEEP_PRIVATE: 'paylasim.etkinlikte_kaldi' } as const

export async function moderate(actor: Actor, { postId, decision, note }: z.infer<typeof moderateSchema>) {
  const found = await db.post.findUnique({ where: { id: postId }, select: { eventId: true } })
  if (!found) throw new AppError('NOT_FOUND', 'Paylaşım bulunamadı.')
  await db.$transaction(async (tx) => {
    await lockEvent(tx, actor, found.eventId)
    await tx.$queryRaw`SELECT 1 FROM "Post" WHERE "id" = ${postId}::uuid FOR UPDATE`
    const post = await tx.post.findUnique({ where: { id: postId } })
    if (!post) throw new AppError('NOT_FOUND', 'Paylaşım bulunamadı.')
    if (decision === 'HIDE' && !note) throw new AppError('INVALID', 'İşaretli alanları düzelt.', { note: 'Paylaşan kişiye nedenini yaz.' })
    if (decision === 'APPROVE' && (post.visibility !== 'PUBLIC' || post.status !== 'VISIBLE')) throw new AppError('CONFLICT', 'Bu paylaşım onay beklemiyor.')
    const now = new Date()
    await tx.post.update({
      where: { id: postId },
      data: decision === 'HIDE' ? { status: 'HIDDEN', statusNote: note } : decision === 'KEEP' ? { status: 'VISIBLE', clearedAt: now, statusNote: null } : decision === 'APPROVE' ? { approvedAt: now } : { visibility: 'EVENT', approvedAt: null },
    })
    if (decision === 'HIDE' || decision === 'KEEP') await tx.postReport.updateMany({ where: { postId, commentId: null, resolvedAt: null }, data: { resolvedAt: now, resolvedById: actor.id } })
    if (decision === 'HIDE' || decision === 'KEEP_PRIVATE') {
      await tell(tx, [post.authorId], {
        eventId: post.eventId, key: `karar:${postId}:${+now}`, title: decision === 'HIDE' ? 'Paylaşımın kaldırıldı' : 'Paylaşımın yalnızca etkinlikte görünüyor',
        body: note || 'Organizatör bu paylaşımı herkese açmadı; etkinlikteki kişiler görmeye devam ediyor.', path: `/panel/paylasim/${post.eventId}/${postId}`,
      })
    }
    await audit({ actorId: actor.id, eventId: post.eventId, action: DECISION[decision], entity: 'Post', entityId: postId, data: note ? { gerekce: note } : undefined }, tx)
  })
}

export async function moderateComment(actor: Actor, { commentId, hide }: z.infer<typeof moderateCommentSchema>) {
  const found = await db.postComment.findUnique({ where: { id: commentId }, select: { post: { select: { eventId: true } } } })
  if (!found) throw new AppError('NOT_FOUND', 'Yorum bulunamadı.')
  const { eventId } = found.post
  await db.$transaction(async (tx) => {
    await lockEvent(tx, actor, eventId)
    await tx.postComment.update({ where: { id: commentId }, data: { hiddenAt: hide ? new Date() : null } })
    await tx.postReport.updateMany({ where: { commentId, resolvedAt: null }, data: { resolvedAt: new Date(), resolvedById: actor.id } })
    await audit({ actorId: actor.id, eventId, action: hide ? 'yorum.kaldirildi' : 'yorum.uygun', entity: 'PostComment', entityId: commentId }, tx)
  })
}

export async function saveAlbum(actor: Actor, { eventId, albumId, title }: z.infer<typeof albumSchema>) {
  try {
    await db.$transaction(async (tx) => {
      await lockEvent(tx, actor, eventId)
      if (!albumId) await tx.album.create({ data: { eventId, title } })
      else if (!(await tx.album.updateMany({ where: { id: albumId, eventId }, data: { title } })).count) throw new AppError('NOT_FOUND', 'Albüm bulunamadı.')
    })
  } catch (e) {
    if (isUniqueViolation(e)) throw new AppError('INVALID', 'İşaretli alanları düzelt.', { title: 'Bu adla bir albüm var.' })
    throw e
  }
}

/** Albüm silinince içindeki paylaşımlar silinmez, albümsüz kalır. */
export async function deleteAlbum(actor: Actor, albumId: string) {
  const album = await db.album.findUnique({ where: { id: albumId } })
  if (!album) throw new AppError('NOT_FOUND', 'Albüm bulunamadı.')
  await db.$transaction(async (tx) => {
    await lockEvent(tx, actor, album.eventId)
    await tx.post.updateMany({ where: { albumId }, data: { albumId: null } })
    await tx.album.deleteMany({ where: { id: albumId } })
    await audit({ actorId: actor.id, eventId: album.eventId, action: 'album.silindi', entity: 'Album', entityId: albumId, data: { ad: album.title } }, tx)
  })
}

export const saveMediaSettings = (actor: Actor, { eventId, mediaApproval }: z.infer<typeof mediaSettingsSchema>) =>
  db.$transaction(async (tx) => {
    await lockEvent(tx, actor, eventId)
    await tx.event.update({ where: { id: eventId }, data: { mediaApproval } })
    await audit({ actorId: actor.id, eventId, action: 'paylasim.ayar', entity: 'Event', entityId: eventId, data: { onay: mediaApproval } }, tx)
  })

/** Salondaki büyük ekran. Organizatörün oturumuyla açılır; gizlenen paylaşım bir sonraki yenilemede düşer. */
export async function getWall(actor: Actor, eventId: string) {
  if (!can(actor.roles, 'event:edit', eventId)) throw new AppError('NOT_FOUND', 'Etkinlik bulunamadı.')
  const posts = await db.post.findMany({
    where: { eventId, status: 'VISIBLE', media: { some: { kind: 'IMAGE' } } }, orderBy: { createdAt: 'desc' }, take: 40,
    include: { author: NAME, media: { where: { kind: 'IMAGE' }, orderBy: { position: 'asc' } }, teams: { select: { team: NAME } }, _count: { select: { likes: true } } },
  })
  return posts.map((p) => ({ id: p.id, caption: p.caption, author: p.author.name, teams: p.teams.map((t) => t.team.name), likes: p._count.likes, at: p.createdAt.toISOString(), images: p.media.map((m) => ({ id: m.fileId, thumb: m.thumbId! })) }))
}
export type WallPost = Awaited<ReturnType<typeof getWall>>[number]
