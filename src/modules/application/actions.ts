'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { formAction } from '@/server/action'
import { mailSoon } from '@/server/mail'
import { requireUser } from '@/server/session'
import { correctionSchema, decisionSchema } from './schema'
import * as service from './service'

/** Alanların ayrıntılı doğrulaması, etkinliğin dinamik alanları bilindiğinde serviste yapılır. */
const formSchema = z.object({ eventId: z.uuid() }).catchall(z.string().max(5000))

export const saveDraftAction = formAction(formSchema, async ({ eventId, ...raw }) => {
  await service.saveDraft(await requireUser(), eventId, raw)
  return { message: 'Taslak kaydedildi' }
})

export const submitAction = formAction(formSchema, async ({ eventId, ...raw }) => {
  await service.submitApplication(await requireUser(), eventId, raw)
  mailSoon()
  revalidatePath('/panel', 'layout')
  return { message: 'Başvurun gönderildi ve kilitlendi.' }
})

export const requestCorrectionAction = formAction(correctionSchema, async ({ applicationId, reason }) => {
  await service.requestCorrection(await requireUser(), applicationId, reason)
  revalidatePath('/panel', 'layout')
  return { message: 'Talebin organizatörlere iletildi.' }
})

export const decideCorrectionAction = formAction(decisionSchema, async ({ requestId, decision, note }) => {
  await service.decideCorrection(await requireUser(), requestId, decision, note)
  mailSoon()
  revalidatePath('/panel', 'layout')
  return { message: decision === 'APPROVED' ? 'Başvuru düzeltmeye açıldı.' : 'Talep reddedildi.' }
})
