'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { formAction } from '@/server/action'
import { requirePermission } from '@/server/session'
import { grantRole, revokeRole, roleSchema, setUserActive } from './service'

const done = (message: string) => {
  revalidatePath('/panel/kullanicilar')
  return { message }
}

export const grantRoleAction = formAction(roleSchema, async (input) => {
  const admin = await requirePermission('user:manage')
  await grantRole(admin.id, input)
  return done('Rol verildi.')
})

export const revokeRoleAction = formAction(z.object({ assignmentId: z.uuid() }), async ({ assignmentId }) => {
  const admin = await requirePermission('user:manage')
  await revokeRole(admin.id, assignmentId)
  return done('Rol kaldırıldı.')
})

export const setActiveAction = formAction(z.object({ userId: z.uuid(), active: z.enum(['1', '0']) }), async ({ userId, active }) => {
  const admin = await requirePermission('user:manage')
  await setUserActive(admin.id, userId, active === '1')
  return done(active === '1' ? 'Hesap açıldı.' : 'Hesap kapatıldı.')
})
