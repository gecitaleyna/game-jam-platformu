import type { Role } from '@/generated/prisma/enums'

export const PERMISSIONS = [
  'user:manage',
  'event:edit',
  'application:read',
  'application:decide',
  'camp:teach',
  'jury:score',
  'event:participate',
] as const
export type Permission = (typeof PERMISSIONS)[number]

/** Yetki matrisi. SYSTEM_ADMIN her etkinlikte geçerlidir, diğer roller yalnızca atandıkları etkinlikte. */
export const MATRIX: Record<Role, readonly Permission[]> = {
  SYSTEM_ADMIN: ['user:manage', 'event:edit', 'application:read', 'application:decide'],
  ORGANIZER: ['event:edit', 'application:read', 'application:decide'],
  INSTRUCTOR: ['camp:teach'],
  ASSISTANT: ['camp:teach'],
  JUDGE: ['jury:score'],
  PARTICIPANT: ['event:participate'],
}

export type Grant = { role: Role; eventId: string | null }

/** eventId verilmezse yalnızca sistem genelindeki roller sayılır. */
export function can(grants: readonly Grant[], permission: Permission, eventId?: string) {
  return grants.some(
    (g) =>
      MATRIX[g.role].includes(permission) &&
      (g.role === 'SYSTEM_ADMIN' ? g.eventId === null : g.eventId !== null && g.eventId === eventId),
  )
}

/** Kullanıcının bu izne sahip olduğu etkinlikler; 'all' tüm etkinlikler demektir. */
export function eventScope(grants: readonly Grant[], permission: Permission): 'all' | string[] {
  if (can(grants, permission)) return 'all'
  return grants.flatMap((g) => (g.eventId && MATRIX[g.role].includes(permission) ? [g.eventId] : []))
}

export const ROLE_LABEL: Record<Role, string> = {
  SYSTEM_ADMIN: 'Sistem yöneticisi',
  ORGANIZER: 'Organizatör',
  INSTRUCTOR: 'Eğitmen',
  ASSISTANT: 'Yardımcı eğitmen',
  JUDGE: 'Jüri',
  PARTICIPANT: 'Katılımcı',
}
