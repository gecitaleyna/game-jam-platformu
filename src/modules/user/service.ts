import { z } from 'zod'
import type { Role } from '@/generated/prisma/enums'
import { audit } from '@/server/audit'
import { db } from '@/server/db'
import { AppError } from '@/server/errors'

export const roleSchema = z
  .object({
    userId: z.uuid(),
    role: z.enum(['SYSTEM_ADMIN', 'ORGANIZER', 'INSTRUCTOR', 'ASSISTANT', 'JUDGE', 'PARTICIPANT']),
    eventId: z.preprocess((v) => v || null, z.uuid().nullable()),
  })
  .refine((v) => (v.role === 'SYSTEM_ADMIN') === (v.eventId === null), {
    path: ['eventId'],
    message: 'Sistem yöneticisi dışındaki roller için etkinlik seç.',
  })

const PAGE_SIZE = 20

export async function listUsers(q: string | undefined, page: number) {
  const where = { anonymizedAt: null, ...(q && { OR: [{ name: { contains: q, mode: 'insensitive' as const } }, { email: { contains: q.toLowerCase() } }] }) }
  const [total, rows] = await Promise.all([
    db.user.count({ where }),
    db.user.findMany({
      where, orderBy: [{ name: 'asc' }, { id: 'asc' }], take: PAGE_SIZE, skip: (page - 1) * PAGE_SIZE,
      select: { id: true, name: true, email: true, status: true, roles: { select: { id: true, role: true, event: { select: { name: true } } } } },
    }),
  ])
  return { rows, total, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) }
}

export async function grantRole(actorId: string, input: { userId: string; role: Role; eventId: string | null }) {
  await db.$transaction(async (tx) => {
    const { count } = await tx.roleAssignment.createMany({ data: input, skipDuplicates: true })
    if (!count) throw new AppError('CONFLICT', 'Bu kişi bu role zaten sahip.')
    await audit({ actorId, eventId: input.eventId, action: 'rol.verildi', entity: 'User', entityId: input.userId, data: { rol: input.role } }, tx)
  })
}

/** Yönetici satırlarını kilitleyerek son yöneticinin yetkisiz kalmasını eşzamanlı isteklerde de önler. */
async function assertAnotherAdmin(tx: Parameters<Parameters<typeof db.$transaction>[0]>[0], userId: string) {
  const admins = await tx.$queryRaw<{ userId: string }[]>`
    SELECT r."userId" FROM "RoleAssignment" r JOIN "User" u ON u."id" = r."userId"
    WHERE r."role" = 'SYSTEM_ADMIN' AND u."status" = 'ACTIVE' ORDER BY r."id" FOR UPDATE`
  if (!admins.some((a) => a.userId !== userId)) throw new AppError('CONFLICT', 'Sistemde en az bir etkin yönetici kalmalı.')
}

export async function revokeRole(actorId: string, assignmentId: string) {
  await db.$transaction(async (tx) => {
    const found = await tx.roleAssignment.findUnique({ where: { id: assignmentId } })
    if (!found) throw new AppError('NOT_FOUND', 'Rol bulunamadı.')
    if (found.role === 'SYSTEM_ADMIN') await assertAnotherAdmin(tx, found.userId)
    await tx.roleAssignment.delete({ where: { id: assignmentId } })
    await audit({ actorId, eventId: found.eventId, action: 'rol.alindi', entity: 'User', entityId: found.userId, data: { rol: found.role } }, tx)
  })
}

export async function setUserActive(actorId: string, userId: string, active: boolean) {
  if (actorId === userId) throw new AppError('CONFLICT', 'Kendi hesabını kapatamazsın.')
  await db.$transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { id: userId }, include: { roles: true } })
    if (!user) throw new AppError('NOT_FOUND', 'Kullanıcı bulunamadı.')
    if (user.anonymizedAt) throw new AppError('CONFLICT', 'Silinen hesap yeniden açılamaz.')
    if (user.status === 'PENDING') throw new AppError('CONFLICT', 'Kişi önce e-postasını doğrulamalı.')
    if (!active && user.roles.some((r) => r.role === 'SYSTEM_ADMIN')) await assertAnotherAdmin(tx, userId)
    await tx.user.update({ where: { id: userId }, data: { status: active ? 'ACTIVE' : 'DISABLED' } })
    // Kapatılan hesabın açık oturumları hemen sonlanır.
    if (!active) await tx.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } })
    await audit({ actorId, action: active ? 'hesap.acildi' : 'hesap.kapatildi', entity: 'User', entityId: userId }, tx)
  })
}
