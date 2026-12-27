import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { campRole } from '@/modules/camp/access'
import { phaseLabel } from '@/modules/event/service'
import { db } from '@/server/db'
import { can } from '@/server/permissions'
import { requirePageUser } from '@/server/session'
import { span } from '@/ui/format'

export const metadata: Metadata = { title: 'Eğitimler' }

export default async function Camps() {
  const user = await requirePageUser()
  const own = user.roles.flatMap((r) => (r.eventId && campRole(user.roles, r.eventId) ? [r.eventId] : []))
  const events = await db.event.findMany({ where: can(user.roles, 'event:edit') ? {} : { id: { in: own } }, orderBy: { campStarts: 'desc' }, include: { _count: { select: { trainings: { where: { status: 'PLANNED' } } } } } })
  if (events.length === 1) redirect(`/panel/egitim/${events[0]!.id}`)
  return (
    <>
      <h1>Eğitimler</h1>
      {events.length === 0 && <div className="card empty"><h2>Henüz bir kampın yok</h2><p className="soft">Bir etkinliğe kabul edilince eğitim programı burada açılır.</p></div>}
      <div className="events">
        {events.map((e) => (
          <Link className="card" href={`/panel/egitim/${e.id}`} key={e.id}><h2>{e.name}</h2><span>{span(e.campStarts, e.campEnds)}</span><div className="row"><span className="tag">{e.status === 'DRAFT' ? 'Taslak' : phaseLabel(e)}</span><span className="soft small">{e._count.trainings} eğitim</span></div></Link>
        ))}
      </div>
    </>
  )
}
