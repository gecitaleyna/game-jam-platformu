import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { z } from 'zod'
import { getEventPreview } from '@/modules/event/service'
import { can } from '@/server/permissions'
import { requirePageUser } from '@/server/session'
import { SiteHeader } from '@/ui/chrome'
import { EventView } from '@/ui/event-view'

export const metadata: Metadata = { title: 'Ön izleme', robots: { index: false } }

export default async function Preview({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePageUser()
  const id = z.uuid().safeParse((await params).id)
  if (!id.success || !can(user.roles, 'event:edit', id.data)) notFound()
  const event = await getEventPreview(id.data)
  if (!event) notFound()
  return <EventView event={event} header={<><div className="preview row between"><span>Ön izleme: {event.status === 'DRAFT' ? 'bu etkinlik henüz yayında değil.' : 'ziyaretçiler bu sayfayı görüyor.'}</span><Link href={`/panel/etkinlikler/${event.id}`}>Düzenlemeye dön</Link></div><SiteHeader /></>} />
}
