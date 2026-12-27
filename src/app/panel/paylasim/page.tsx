import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { phaseLabel } from '@/modules/event/service'
import { db } from '@/server/db'
import { can } from '@/server/permissions'
import { requirePageUser } from '@/server/session'

export const metadata: Metadata = { title: 'Paylaşımlar' }

export default async function Feeds() {
  const user = await requirePageUser()
  const own = user.roles.flatMap((r) => (r.eventId ? [r.eventId] : []))
  const events = await db.event.findMany({ where: { status: { not: 'DRAFT' }, ...(!can(user.roles, 'event:edit') && { id: { in: own } }) }, orderBy: { jamStarts: 'desc' }, include: { _count: { select: { posts: { where: { status: 'VISIBLE' } } } } } })
  if (events.length === 1) redirect(`/panel/paylasim/${events[0]!.id}`)
  return (
    <>
      <h1>Paylaşımlar</h1>
      {!events.length && <div className="card empty"><h2>Katıldığın bir etkinlik yok</h2><p className="soft">Bir etkinliğe katılınca fotoğraf ve videolar burada açılır.</p></div>}
      <div className="events">{events.map((e) => <Link className="card" href={`/panel/paylasim/${e.id}`} key={e.id}><h2>{e.name}</h2><span>{e._count.posts ? `${e._count.posts} paylaşım` : 'Henüz paylaşım yok'}</span><div className="row"><span className="tag">{phaseLabel(e)}</span></div></Link>)}</div>
    </>
  )
}
