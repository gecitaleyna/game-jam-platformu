import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getArchive } from '@/modules/event/archive'
import { getPublicEvent, isApplicationOpen } from '@/modules/event/service'
import { publicAnnouncements } from '@/modules/notify/announcements'
import { countPublicPosts } from '@/modules/social/posts'
import { SiteHeader } from '@/ui/chrome'
import { EventView } from '@/ui/event-view'

type Props = { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const event = await getPublicEvent((await params).slug)
  return event ? { title: event.name, description: event.summary, robots: { index: event.listed } } : {}
}

export default async function EventPage({ params }: Props) {
  const event = await getPublicEvent((await params).slug)
  if (!event) notFound()
  const [news, photos, archive] = await Promise.all([publicAnnouncements(event.id), countPublicPosts(event.id), getArchive(event)])
  return <EventView event={event} news={news} photos={photos} archive={archive} header={<SiteHeader applyHref={isApplicationOpen(event) ? `/panel/basvurum?etkinlik=${event.id}` : undefined} />} />
}
