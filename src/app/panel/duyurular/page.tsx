import type { Metadata } from 'next'
import { readAnnouncementsAction } from '@/modules/notify/actions'
import { myAnnouncements } from '@/modules/notify/announcements'
import { requirePageUser } from '@/server/session'
import { dayTime } from '@/ui/format'
import { InboxTabs } from '@/ui/notify/inbox-tabs'
import { MarkRead } from '@/ui/notify/mark-read'

export const metadata: Metadata = { title: 'Duyurular' }

export default async function Announcements() {
  const list = await myAnnouncements(await requirePageUser())
  return (
    <>
      <h1>Duyurular</h1>
      <InboxTabs />
      <MarkRead ids={list.filter((a) => a.notifications.some((n) => !n.readAt)).map((a) => a.id)} action={readAnnouncementsAction} />
      {list.length ? <div className="stack">{list.map((a) => (
        <article className="card stack tight" key={a.id} id={`d-${a.id}`}><div className="row between"><h2>{a.title}</h2><span className="tag">{a.event.name}</span></div><p className="body">{a.body}</p><span className="soft small">{a.author.name}, {dayTime(a.publishAt)}</span></article>
      ))}</div> : <div className="card empty"><h2>Sana yönelik duyuru yok</h2><p className="soft">Etkinliklerinin duyuruları burada toplanır.</p></div>}
    </>
  )
}
