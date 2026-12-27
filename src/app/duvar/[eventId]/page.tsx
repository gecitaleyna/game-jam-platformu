import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { renderSVG } from 'uqr'
import { z } from 'zod'
import { parseTheme, themeVars } from '@/modules/event/theme'
import { getWall } from '@/modules/social/moderation'
import { db } from '@/server/db'
import { env } from '@/server/env'
import { can } from '@/server/permissions'
import { requirePageUser } from '@/server/session'
import { Wall } from '@/ui/social/wall'

export const metadata: Metadata = { title: 'Paylaşım duvarı', robots: { index: false } }

export default async function WallPage({ params }: { params: Promise<{ eventId: string }> }) {
  const user = await requirePageUser()
  const { eventId } = await params
  if (!z.uuid().safeParse(eventId).success || !can(user.roles, 'event:edit', eventId)) notFound()
  const event = await db.event.findUnique({ where: { id: eventId }, select: { name: true, theme: true } })
  if (!event) notFound()
  return <main id="icerik" className="event" style={themeVars(parseTheme(event.theme))}><h1 className="sr">{event.name} paylaşım duvarı</h1><Wall eventId={eventId} name={event.name} initial={await getWall(user, eventId)} qr={renderSVG(`${env().APP_URL}/panel/paylasim/${eventId}`, { border: 1 })} /></main>
}
