import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { phaseLabel } from '@/modules/event/service'
import { db } from '@/server/db'
import { eventScope } from '@/server/permissions'
import { requirePageUser } from '@/server/session'
import { Seedling } from '@/ui/art'

export const metadata: Metadata = { title: 'Aday seçimi' }

export default async function SelectionIndex() {
  const user = await requirePageUser()
  const scope = eventScope(user.roles, 'application:read')
  if (scope.length === 0) notFound()
  const events = await db.event.findMany({
    where: { status: { not: 'DRAFT' }, ...(scope === 'all' ? {} : { id: { in: scope } }) }, orderBy: { applicationOpens: 'desc' },
    include: { _count: { select: { applications: { where: { status: { not: 'DRAFT' } } } } } },
  })
  if (events.length === 1) redirect(`/panel/secim/${events[0]!.id}`)
  return (
    <>
      <h1>Aday seçimi</h1>
      {events.length === 0 && <div className="card empty"><Seedling /><h2>Yayında etkinliğin yok</h2></div>}
      <div className="grid2">{events.map((e) => (
        <section className="card stack" key={e.id}>
          <div className="row between"><h2>{e.name}</h2><span className="tag">{phaseLabel(e)}</span></div>
          <p className="num">{e._count.applications} başvuru{e.selectionPublishedAt && ', sonuçlar açıklandı'}</p>
          <div><Link className="btn ghost sm" href={`/panel/secim/${e.id}`} aria-label={`Listeyi aç: ${e.name}`}>Listeyi aç</Link></div>
        </section>
      ))}</div>
    </>
  )
}
