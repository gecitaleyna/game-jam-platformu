'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { formAction } from '@/server/action'
import { db } from '@/server/db'
import { AppError } from '@/server/errors'
import { mailSoon } from '@/server/mail'
import { clientIp, currentSession, endSession, requireUser, startSession } from '@/server/session'
import { changePasswordSchema, forgotSchema, loginSchema, profileSchema, registerSchema, resetSchema, verifySchema } from './schema'
import * as auth from './service'

export const loginAction = formAction(loginSchema, async ({ email, parola }) => {
  await startSession(await auth.login(email, parola, await clientIp()))
  redirect('/panel')
})

export const registerAction = formAction(registerSchema, async (input) => {
  await auth.register(input, await clientIp())
  mailSoon()
  return { message: 'E-postana bir bağlantı gönderdik. Gelmesi 10 dakikayı bulabilir; gereksiz (spam) klasörüne de bak. Hesabını açmak için 24 saat içinde tıkla.' }
})

export const verifyAction = formAction(verifySchema, async ({ token, parola }) => {
  await startSession(await auth.verifyEmail(token, parola))
  redirect('/panel')
})

export const forgotAction = formAction(forgotSchema, async ({ email }) => {
  await auth.requestReset(email, await clientIp())
  mailSoon()
  return { message: 'Bu adresle bir hesap varsa sıfırlama bağlantısını gönderdik. Bağlantı 30 dakika geçerli.' }
})

export const resetAction = formAction(resetSchema, async ({ token, parola }) => {
  await auth.resetPassword(token, parola)
  redirect('/giris?durum=parola-yenilendi')
})

export const activateAction = formAction(resetSchema, async ({ token, parola }) => {
  await startSession(await auth.activateAccount(token, parola))
  redirect('/panel')
})

export const changePasswordAction = formAction(changePasswordSchema, async ({ mevcutParola, parola }) => {
  const user = await requireUser({ allowPasswordChange: true })
  const session = await currentSession()
  if (!session) throw new AppError('UNAUTHENTICATED', 'Devam etmek için giriş yap.')
  await auth.changePassword(user.id, session.id, mevcutParola, parola)
  if (user.mustChangePassword) redirect('/panel')
  revalidatePath('/panel/profil')
  return { message: 'Parolan değişti. Diğer cihazlardaki oturumların kapatıldı.' }
})

export const profileAction = formAction(profileSchema, async ({ name }) => {
  const user = await requireUser()
  await db.user.update({ where: { id: user.id }, data: { name } })
  revalidatePath('/panel', 'layout')
  return { message: 'Profilin güncellendi.' }
})

export const revokeSessionAction = formAction(z.object({ id: z.uuid() }), async ({ id }) => {
  const user = await requireUser()
  await auth.revokeSession(user.id, id)
  revalidatePath('/panel/profil')
  return { message: 'Oturum kapatıldı.' }
})

export const revokeOthersAction = formAction(z.object({}), async () => {
  const user = await requireUser()
  const session = await currentSession()
  const count = session ? await auth.revokeOthers(user.id, session.id) : 0
  revalidatePath('/panel/profil')
  return { message: count ? `${count} oturum kapatıldı.` : 'Kapatılacak başka oturum yok.' }
})

export async function logoutAction() {
  await endSession()
  redirect('/')
}
