'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { formAction } from '@/server/action'
import { requireUser } from '@/server/session'
import * as moderation from './moderation'
import * as posts from './posts'
import * as s from './schema'

const done = (message?: string) => {
  revalidatePath('/', 'layout')
  return { message }
}
export const likeAction = formAction(s.likeSchema, async ({ postId, on }) => {
  await posts.setLike(await requireUser(), postId, on)
  return done()
})
export const commentAction = formAction(s.commentSchema, async (v) => {
  await posts.addComment(await requireUser(), v)
  return done()
})
export const deleteCommentAction = formAction(s.commentIdSchema, async ({ commentId }) => {
  await posts.deleteComment(await requireUser(), commentId)
  return done()
})
export const editPostAction = formAction(s.editPostSchema, async (v) => done((await posts.editPost(await requireUser(), v)) ? 'Kaydedildi. Organizatör onaylayınca herkes görebilecek.' : 'Paylaşım kaydedildi.'))
export const deletePostAction = formAction(s.postIdSchema, async ({ postId }) => {
  const eventId = await posts.deletePost(await requireUser(), postId)
  done()
  redirect(`/panel/paylasim/${eventId}`)
})
export const untagAction = formAction(s.postIdSchema, async ({ postId }) => {
  await posts.untagMe(await requireUser(), postId)
  return done('Etiketin kaldırıldı.')
})
export const reportAction = formAction(s.reportSchema, async (v) => done((await posts.report(await requireUser(), v)) ? 'Bildirimini aldık. İçerik, organizatör bakana kadar gizlendi.' : 'Bildirimini aldık. Organizatör inceleyecek.'))

const VERDICT = { KEEP: 'Paylaşım yayında kaldı.', HIDE: 'Paylaşım kaldırıldı, sahibine nedeni bildirildi.', APPROVE: 'Paylaşım herkese açıldı.', KEEP_PRIVATE: 'Paylaşım yalnızca etkinlikte görünecek.' } as const
export const moderateAction = formAction(s.moderateSchema, async (v) => {
  await moderation.moderate(await requireUser(), v)
  return done(VERDICT[v.decision])
})
export const moderateCommentAction = formAction(s.moderateCommentSchema, async (v) => {
  await moderation.moderateComment(await requireUser(), v)
  return done(v.hide ? 'Yorum kaldırıldı.' : 'Yorum yayında kaldı.')
})
export const saveAlbumAction = formAction(s.albumSchema, async (v) => {
  await moderation.saveAlbum(await requireUser(), v)
  return done(v.albumId ? 'Albümün adı değişti.' : 'Albüm oluşturuldu.')
})
export const deleteAlbumAction = formAction(s.albumIdSchema, async ({ albumId }) => {
  await moderation.deleteAlbum(await requireUser(), albumId)
  return done('Albüm silindi. İçindeki paylaşımlar duruyor.')
})
export const saveMediaSettingsAction = formAction(s.mediaSettingsSchema, async (v) => {
  await moderation.saveMediaSettings(await requireUser(), v)
  return done('Ayar kaydedildi.')
})
