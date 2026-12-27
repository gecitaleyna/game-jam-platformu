import { notFound } from 'next/navigation'
import { cache } from 'react'
import { z } from 'zod'
import { isMember } from '@/modules/social/posts'
import { db } from '@/server/db'
import { requirePageUser } from '@/server/session'

export const loadFeed = cache(async (id: string) => {
  const user = await requirePageUser()
  if (!z.uuid().safeParse(id).success || !isMember(user, id)) notFound()
  const event = await db.event.findUnique({ where: { id } })
  if (!event || event.status === 'DRAFT') notFound()
  return { user, event }
})
