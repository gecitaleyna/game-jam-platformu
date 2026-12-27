'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { formAction } from '@/server/action'
import { mailSoon } from '@/server/mail'
import { requireUser } from '@/server/session'
import { eventIdSchema, placeSchema, respondSchema, reviewSchema } from './schema'
import * as service from './service'

const done = (message: string) => {
  revalidatePath('/panel', 'layout')
  return { message }
}
const mailLater = () => mailSoon()

export const saveReviewAction = formAction(reviewSchema, async (input) => {
  await service.saveReview(await requireUser(), input)
  return done('Puanın kaydedildi.')
})
export const generateListAction = formAction(eventIdSchema, async ({ eventId }) => {
  await service.generateList(await requireUser(), eventId)
  return done('Liste puanlara göre oluşturuldu. Açıklayana kadar adaylar göremez.')
})
export const placeAction = formAction(placeSchema, async (input) => {
  await service.placeManually(await requireUser(), input)
  return done('Aday yerleştirildi, gerekçen kaydedildi.')
})
export const publishListAction = formAction(eventIdSchema, async ({ eventId }) => {
  await service.publishList(await requireUser(), eventId)
  mailLater()
  return done('Sonuçlar açıklandı, e-postalar gönderiliyor.')
})
export const inviteReservesAction = formAction(eventIdSchema, async ({ eventId }) => {
  const { expired, invited } = await service.inviteReserves(await requireUser(), eventId)
  mailLater()
  return done(`${expired} davetin süresi doldu, ${invited} yedek davet edildi.`)
})
export const renewInvitationAction = formAction(z.object({ invitationId: z.uuid() }), async ({ invitationId }) => {
  await service.renewInvitation(await requireUser(), invitationId)
  mailLater()
  return done('Davet yenilendi.')
})
export const respondAction = formAction(respondSchema, async ({ invitationId, answer }) => {
  const user = await requireUser()
  await service.respondInvitation(user.id, invitationId, answer)
  mailLater()
  return done(answer === 'ACCEPT' ? 'Katılımın onaylandı. Kampta görüşürüz!' : 'Yanıtını aldık, yerin sıradaki adaya geçecek.')
})
export const retryMailAction = formAction(z.object({ eventId: z.uuid(), mailId: z.uuid() }), async ({ eventId, mailId }) => {
  await service.retryEventMail(await requireUser(), eventId, mailId)
  mailLater()
  return done('E-posta yeniden sıraya alındı.')
})
