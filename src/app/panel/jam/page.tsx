import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { campRole } from '@/modules/camp/access'
import { phaseLabel } from '@/modules/event/service'
import { db } from '@/server/db'
import { can } from '@/server/permissions'
import { requirePageUser } from '@/server/session'
import { span } from '@/ui/format'

export const metadata: Metadata = { title: 'Takım ve jam' }

export default async function Jams() {
  const user = await requirePageUser()
  const own = user.roles.flatMap((r) => (r.eventId && campRole(user.roles, r.eventId) ? [r.eventId] : []))
  const events = await db.event.findMany({ where: can(user.roles, 'event:edit') ? {} : { id: { in: own } }, orderBy: { jamStarts: 'desc' } })
  if (events.length === 1) redirect(`/panel/jam/${events[0]!.id}`)
  return (
    <>
      <h1>Takım ve jam</h1>
      {!events.length && <div className="card empty"><h2>Katıldığın bir jam yok</h2><p className="soft">Bir etkinliğe kabul edilince takımın ve jam burada açılır.</p></div>}
      <div className="events">{events.map((e) => <Link className="card" href={`/panel/jam/${e.id}`} key={e.id}><h2>{e.name}</h2><span>{span(e.jamStarts, e.jamEnds)}</span><div className="row"><span className="tag">{e.status === 'DRAFT' ? 'Taslak' : phaseLabel(e)}</span></div></Link>)}</div>
    </>
  )
}
