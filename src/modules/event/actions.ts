'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { formAction } from '@/server/action'
import { requireUser } from '@/server/session'
import * as admin from './admin'
import { createSchema, faqSchema, fieldsSchema, generalSchema, selectionSettingsSchema, themeFormSchema } from './schema'

const done = (message: string) => {
  revalidatePath('/', 'layout')
  return { message }
}

export const createEventAction = formAction(createSchema, async (input) => {
  const id = await admin.createEvent(await requireUser(), input)
  revalidatePath('/panel', 'layout')
  redirect(`/panel/etkinlikler/${id}`)
})
export const updateGeneralAction = formAction(generalSchema, async (input) => {
  await admin.updateGeneral(await requireUser(), input)
  return done('Etkinlik bilgileri kaydedildi.')
})
export const updateThemeAction = formAction(themeFormSchema, async (input) => {
  await admin.updateTheme(await requireUser(), input)
  return done('Görünüm kaydedildi.')
})
export const updateFaqsAction = formAction(faqSchema, async (input) => {
  await admin.updateFaqs(await requireUser(), input)
  return done('Sorular kaydedildi.')
})
export const updateFieldsAction = formAction(fieldsSchema, async ({ eventId, liste }) => {
  await admin.updateFields(await requireUser(), eventId, liste)
  return done('Başvuru formu kaydedildi.')
})
export const updateSelectionSettingsAction = formAction(selectionSettingsSchema, async (input) => {
  await admin.updateSelectionSettings(await requireUser(), input)
  return done('Seçim ayarları kaydedildi.')
})
export const setStatusAction = formAction(z.object({ eventId: z.uuid(), status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']) }), async ({ eventId, status }) => {
  await admin.setEventStatus(await requireUser(), eventId, status)
  return done({ DRAFT: 'Etkinlik taslağa alındı.', PUBLISHED: 'Etkinlik yayında.', ARCHIVED: 'Etkinlik arşivlendi.' }[status])
})
export const removeImageAction = formAction(z.object({ eventId: z.uuid(), slot: z.enum(['logo', 'cover']) }), async ({ eventId, slot }) => {
  await admin.removeImage(await requireUser(), eventId, slot)
  return done('Görsel kaldırıldı.')
})
