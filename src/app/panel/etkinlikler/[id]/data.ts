import { notFound } from 'next/navigation'
import { cache } from 'react'
import { z } from 'zod'
import { getManagedEvent } from '@/modules/event/admin'
import { requirePageUser } from '@/server/session'

/** Düzen ve sayfa aynı istekte aynı kaydı kullanır; yetki her ikisinde de denetlenir. */
export const loadEvent = cache(async (id: string) => {
  const user = await requirePageUser()
  const event = z.uuid().safeParse(id).success ? await getManagedEvent(user.roles, id) : null
  if (!event) notFound()
  return event
})
export type Params = { params: Promise<{ id: string }> }
