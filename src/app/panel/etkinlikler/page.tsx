import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { listManagedEvents } from '@/modules/event/admin'
import { phaseLabel } from '@/modules/event/service'
import { eventScope } from '@/server/permissions'
import { requirePageUser } from '@/server/session'
import { span } from '@/ui/format'

export const metadata: Metadata = { title: 'Etkinlikler' }

export default async function ManagedEvents() {
  const user = await requirePageUser()
  if (eventScope(user.roles, 'event:edit').length === 0) notFound()
  const events = await listManagedEvents(user.roles)
  return (
    <>
      <div className="row between"><h1>Etkinlikler</h1><Link className="btn" href="/panel/etkinlikler/yeni">Yeni etkinlik</Link></div>
      <section className="card"><div className="scroll"><table className="cardtable">
        <thead><tr><th>Etkinlik</th><th>Tarih</th><th>Başvuru</th><th>Durum</th><th><span className="sr">İşlem</span></th></tr></thead>
        <tbody>{events.map((e) => (
          <tr key={e.id}>
            <td><b>{e.name}</b><br /><span className="soft small num">{e.year}</span></td><td>{span(e.campStarts, e.jamEnds)}</td><td className="num">{e._count.applications} başvuru</td>
            <td><span className={`tag ${e.status === 'PUBLISHED' ? 'ok' : e.status === 'DRAFT' ? 'warn' : ''}`}>{e.status === 'DRAFT' ? 'Taslak' : e.status === 'ARCHIVED' ? 'Arşiv' : phaseLabel(e)}</span></td>
            <td><Link className="btn ghost sm" href={`/panel/etkinlikler/${e.id}`} aria-label={`${e.status === 'ARCHIVED' ? 'Görüntüle' : 'Düzenle'}: ${e.name}`}>{e.status === 'ARCHIVED' ? 'Görüntüle' : 'Düzenle'}</Link></td>
          </tr>
        ))}</tbody>
      </table></div></section>
    </>
  )
}
