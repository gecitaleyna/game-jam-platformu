import { notFound } from 'next/navigation'
import { cache } from 'react'
import { z } from 'zod'
import { campRole } from '@/modules/camp/access'
import { db } from '@/server/db'
import { requirePageUser } from '@/server/session'

/** Kampta yeri olmayan kişi için sayfa yoktur. */
export const loadCamp = cache(async (id: string) => {
  const user = await requirePageUser()
  const event = z.uuid().safeParse(id).success ? await db.event.findUnique({ where: { id } }) : null
  const role = event && campRole(user.roles, event.id)
  if (!event || !role) notFound()
  return { user, event, role }
})
export async function loadManagedCamp(id: string) {
  const camp = await loadCamp(id)
  if (camp.role !== 'manage') notFound()
  return camp
}
export type CampParams = { params: Promise<{ eventId: string }> }
export type TrainingParams = { params: Promise<{ eventId: string; trainingId: string }> }
