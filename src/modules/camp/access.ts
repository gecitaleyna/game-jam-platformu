import { can, type Grant } from '@/server/permissions'

/** Kişinin bu etkinliğin kampındaki yeri. Rolü alınan kişi bir sonraki istekte erişimini kaybeder. */
export function campRole(grants: readonly Grant[], eventId: string): 'manage' | 'teach' | 'join' | null {
  if (can(grants, 'event:edit', eventId)) return 'manage'
  if (can(grants, 'camp:teach', eventId)) return 'teach'
  return can(grants, 'event:participate', eventId) ? 'join' : null
}

/** Eğitimin yoklaması ve içeriği: organizatör ya da yalnızca o eğitime atanmış eğitmen. */
export const runsTraining = (actor: { id: string; roles: readonly Grant[] }, t: { eventId: string; staff: { userId: string }[] }) => {
  const role = campRole(actor.roles, t.eventId)
  return role === 'manage' || (role === 'teach' && t.staff.some((s) => s.userId === actor.id))
}
