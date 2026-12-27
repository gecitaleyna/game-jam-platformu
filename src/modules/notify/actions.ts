'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { formAction } from '@/server/action'
import { mailSoon } from '@/server/mail'
import { requireUser } from '@/server/session'
import { dayTime } from '@/ui/format'
import * as announcements from './announcements'
import * as inbox from './inbox'
import * as templates from './mail-templates'
import * as s from './schema'

const done = (message?: string) => {
  revalidatePath('/', 'layout')
  mailSoon()
  return { message }
}

export const saveAnnouncementAction = formAction(s.announcementSchema, async (v) => {
  const count = await announcements.saveAnnouncement(await requireUser(), v)
  return done(v.publishAt ? `Duyuru ${dayTime(v.publishAt)} tarihinde gidecek.` : count ? `Duyuru ${count} kişiye gitti.` : 'Duyuru yayınlandı ama bu gruplarda henüz kimse yok.')
})
export const withdrawAnnouncementAction = formAction(s.announcementIdSchema, async ({ announcementId }) =>
  done((await announcements.withdrawAnnouncement(await requireUser(), announcementId)) ? 'Duyuru geri çekildi. Gitmiş e-postalar geri alınamaz.' : 'Planlanan duyuru silindi.'))
export const saveReminderAction = formAction(s.reminderSchema, async (v) => {
  await announcements.saveReminder(await requireUser(), v)
  return done(v.reminderHours ? `Hatırlatmalar son tarihten ${v.reminderHours} saat önce gidecek.` : 'Otomatik hatırlatmalar kapatıldı.')
})
export const saveTemplateAction = formAction(s.templateSchema, async (v) => {
  await templates.saveTemplate(await requireUser(), v)
  return done('Metin kaydedildi. Bundan sonraki e-postalarda kullanılacak.')
})
export const resetTemplateAction = formAction(s.templateKeySchema, async (v) => {
  await templates.resetTemplate(await requireUser(), v)
  return done('Varsayılan metne dönüldü.')
})
export const openNotificationAction = formAction(s.notificationIdSchema, async ({ id }) => {
  const path = await inbox.openNotification((await requireUser()).id, id)
  revalidatePath('/panel', 'layout')
  redirect(path)
})
export const markAllReadAction = formAction(z.object({}), async () => {
  await inbox.markAllRead((await requireUser()).id)
  return done()
})
export async function readAnnouncementsAction(ids: string[]) {
  const input = z.array(z.uuid()).max(50).safeParse(ids)
  if (!input.success) return
  await inbox.markAnnouncementsRead((await requireUser()).id, input.data)
  revalidatePath('/panel', 'layout')
}
