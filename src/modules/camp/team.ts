import type { z } from 'zod'
import { audit } from '@/server/audit'
import { db } from '@/server/db'
import { env } from '@/server/env'
import { AppError } from '@/server/errors'
import { can, ROLE_LABEL } from '@/server/permissions'
import { issueToken } from '../auth/service'
import { lockEvent, type Actor } from '../event/admin'
import type { memberSchema } from './schema'
import { notify } from '../notify/notify'

/** Hesabı olmayan kişiye parola gönderilmez; tek kullanımlık bağlantıyla kendi parolasını belirler. */
export async function addMember(actor: Actor, { eventId, name, email, role }: z.infer<typeof memberSchema>) {
  await db.$transaction(async (tx) => {
    const event = await lockEvent(tx, actor, eventId)
    const user = await tx.user.upsert({ where: { email }, create: { email, name, status: 'PENDING' }, update: {} })
    if (user.status === 'DISABLED') throw new AppError('CONFLICT', 'Bu hesap kapalı. Sistem yöneticisiyle görüş.')
    const { count } = await tx.roleAssignment.createMany({ data: { userId: user.id, role, eventId }, skipDuplicates: true })
    if (!count) throw new AppError('CONFLICT', 'Bu kişi zaten bu görevde.')
    const ready = user.passwordHash && user.status === 'ACTIVE'
    const mailUrl = ready ? undefined : `${env().APP_URL}/etkinlestir?token=${(await issueToken(tx, user.id, 'ACTIVATE', new Date(Date.now() + 7 * 86_400_000))).token}`
    await notify(tx, { event, template: 'ekip', people: [user], key: `ekip:${eventId}:${role}:${Date.now()}`, path: '/panel', vars: { gorev: ROLE_LABEL[role] }, mailUrl })
    await audit({ actorId: actor.id, eventId, action: 'rol.verildi', entity: 'User', entityId: user.id, data: { rol: role } }, tx)
  })
}

export async function removeMember(actor: Actor, assignmentId: string) {
  const found = await db.roleAssignment.findFirst({ where: { id: assignmentId, role: { in: ['INSTRUCTOR', 'ASSISTANT', 'JUDGE'] } } })
  if (!found?.eventId || !can(actor.roles, 'event:edit', found.eventId)) throw new AppError('NOT_FOUND', 'Kişi bulunamadı.')
  const { eventId, role, userId } = found
  await db.$transaction(async (tx) => {
    await lockEvent(tx, actor, eventId)
    const teaching = role === 'INSTRUCTOR' || role === 'ASSISTANT' ? role : null
    if (teaching) {
      const next = await tx.trainingStaff.findFirst({ where: { userId, role: teaching, training: { eventId, status: 'PLANNED', endsAt: { gt: new Date() } } }, include: { training: { select: { title: true } } } })
      if (next) throw new AppError('CONFLICT', `Önce “${next.training.title}” eğitiminden çıkar.`)
    }
    await tx.roleAssignment.deleteMany({ where: { id: assignmentId } })
    // Kişisel tarife durur: henüz onaylanmamış hakedişi doğru ücretle hesaplanmalı.
    await audit({ actorId: actor.id, eventId, action: 'rol.alindi', entity: 'User', entityId: userId, data: { rol: role } }, tx)
  })
}
