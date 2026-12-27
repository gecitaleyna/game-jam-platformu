'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { formAction } from '@/server/action'
import { db } from '@/server/db'
import { mailSoon } from '@/server/mail'
import { clearSessionCookie, requireUser } from '@/server/session'
import { eraseAccount } from './erase'

export const eraseAccountAction = formAction(z.object({ parola: z.string().min(1, 'Parolanı yaz.').max(128) }), async ({ parola }) => {
  const user = await requireUser()
  await eraseAccount(user, parola)
  await clearSessionCookie()
  mailSoon()
  redirect('/giris?durum=hesap-silindi')
})

export const taggableAction = formAction(z.object({ taggable: z.literal('1').optional() }), async ({ taggable }) => {
  const user = await requireUser()
  await db.user.update({ where: { id: user.id }, data: { taggable: !!taggable } })
  revalidatePath('/panel/profil')
  return { message: taggable ? 'Paylaşımlarda etiketlenebilirsin.' : 'Artık kimse seni etiketleyemez.' }
})
