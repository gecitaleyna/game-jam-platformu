'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { formAction } from '@/server/action'
import { AppError } from '@/server/errors'
import { requireUser } from '@/server/session'
import * as certificates from './certificates'
import * as s from './schema'

const done = (message?: string) => {
  revalidatePath('/', 'layout')
  return { message }
}
export const issueAllAction = formAction(s.eventIdSchema, async ({ eventId }) => {
  const n = await certificates.issueAll(await requireUser(), eventId)
  return done(n ? `${n} belge verildi ve sahiplerine bildirildi.` : 'Verilecek yeni belge yok.')
})
export const grantAction = formAction(s.grantSchema, async (v) => {
  await certificates.grant(await requireUser(), v)
  return done('Belge verildi.')
})
export const revokeAction = formAction(s.revokeSchema, async (v) => {
  await certificates.revoke(await requireUser(), v)
  return done('Belge iptal edildi. Doğrulama sayfası artık geçersiz gösteriyor.')
})
export const saveCertificateTemplateAction = formAction(s.templateSchema, async (v) => {
  await certificates.saveCertificateTemplate(await requireUser(), v)
  return done('Şablon kaydedildi. Verilmiş belgeler değişmez.')
})
export const resetCertificateTemplateAction = formAction(s.templateIdSchema, async (v) => {
  await certificates.resetCertificateTemplate(await requireUser(), v)
  return done('Varsayılan metne dönüldü.')
})
export const saveSignersAction = formAction(s.signersSchema, async (v) => {
  await certificates.saveSigners(await requireUser(), v)
  return done('Kaydedildi.')
})
export const verifyAction = formAction(z.object({ numara: z.string().max(60) }), async ({ numara }) => {
  const number = s.cleanNumber(numara)
  if (!number) throw new AppError('INVALID', 'İşaretli alanları düzelt.', { numara: 'Numarayı belgedeki gibi yaz: GJ26-ABCDE-12345' })
  redirect(`/belge/${number}`)
})
