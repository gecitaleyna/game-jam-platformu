import { db, type Tx } from '@/server/db'
import { AppError } from '@/server/errors'
import { can } from '@/server/permissions'
import { campRole } from '../camp/access'
import type { Actor } from '../event/admin'

export const NO_TEAM = () => new AppError('NOT_FOUND', 'Takım bulunamadı.')

/**
 * Takımın özel alanına kim girebilir: organizatör, yayından sonra eğitmenler ve takımın o andaki üyeleri.
 * Üyelik her istekte veritabanından okunur; ayrılan kişi bir sonraki istekte dışarıda kalır.
 */
export async function teamAccess(tx: Tx, actor: Actor, teamId: string) {
  const team = await tx.team.findUnique({ where: { id: teamId }, include: { event: true, members: { select: { userId: true } } } })
  if (!team) throw NO_TEAM()
  const role = campRole(actor.roles, team.eventId)
  const published = !!team.event.teamsPublishedAt
  const member = published && can(actor.roles, 'event:participate', team.eventId) && team.members.some((m) => m.userId === actor.id)
  const as = role === 'manage' ? ('manage' as const) : role === 'teach' && published ? ('teach' as const) : member ? ('member' as const) : null
  if (!as) throw NO_TEAM()
  return { team, as, member, writable: isOpen(team.event) }
}

export const isOpen = (e: { status: string; jamEnds: Date }, now = new Date()) => e.status === 'PUBLISHED' && e.jamEnds > now

/** Çalışma alanını yalnızca üyeler değiştirir, jam bitince o da kapanır. */
export async function requireMember(tx: Tx, actor: Actor, teamId: string) {
  const found = await teamAccess(tx, actor, teamId)
  if (!found.member) throw new AppError('FORBIDDEN', 'Bunu yalnızca takım üyeleri yapabilir.')
  if (!found.writable) throw new AppError('CONFLICT', 'Jam bittiği için çalışma alanı kapandı.')
  return found.team
}
export const requireMemberNow = (actor: Actor, teamId: string) => requireMember(db, actor, teamId)
