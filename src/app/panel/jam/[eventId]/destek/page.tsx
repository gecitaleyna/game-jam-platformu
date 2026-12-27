import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { listSupport } from '@/modules/jam/workspace'
import { SupportCard } from '@/ui/jam/support-card'
import { loadCamp, type CampParams } from '../../../egitim/[eventId]/data'

export const metadata: Metadata = { title: 'Destek talepleri' }

export default async function Support({ params }: CampParams) {
  const { user, event } = await loadCamp((await params).eventId)
  const rows = await listSupport(user, event.id)
  if (!rows) notFound()
  const closed = rows.filter((r) => r.status === 'RESOLVED').reverse()
  const groups = [['Bekleyenler', rows.filter((r) => r.status === 'OPEN'), 'Bekleyen talep yok.'], ['İlgilenilenler', rows.filter((r) => r.status === 'CLAIMED'), 'Üzerinde çalışılan talep yok.']] as const
  return (
    <>
      {groups.map(([title, list, empty]) => <section className="card stack" key={title}><div className="row between"><h2>{title}</h2><span className="soft num">{list.length}</span></div>{list.length ? list.map((r) => <SupportCard key={r.id} r={r} staff editable={event.status !== 'ARCHIVED'} />) : <p className="soft">{empty}</p>}</section>)}
      {closed.length > 0 && <section className="card"><details><summary>Çözülenler ({closed.length})</summary><div className="stack">{closed.map((r) => <SupportCard key={r.id} r={r} staff />)}</div></details></section>}
    </>
  )
}
