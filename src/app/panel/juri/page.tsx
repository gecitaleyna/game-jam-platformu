import type { Metadata } from 'next'
import Link from 'next/link'
import { listForJudge, listJuryEvents } from '@/modules/jury/reviews'
import { requirePageUser } from '@/server/session'
import { dayTime } from '@/ui/format'

export const metadata: Metadata = { title: 'Jüri' }

export default async function JuryHome() {
  const user = await requirePageUser()
  const events = await listJuryEvents(user)
  const rows = await Promise.all(events.map(async (e) => ({ e, list: (await listForJudge(user, e.id))! })))
  return (
    <>
      <h1>Jüri değerlendirmesi</h1>
      {!rows.length && <div className="card empty"><h2>Atandığın etkinlik yok</h2><p className="soft">Organizatör seni bir etkinliğin jürisine ekleyince burada görünür.</p></div>}
      {rows.map(({ e, list }) => {
        const all = list.games.filter((g) => !g.own)
        const done = all.filter((g) => g.review?.status === 'SUBMITTED').length
        return <section className="card stack" key={e.id}><div className="row between"><h2>{e.name}</h2>{all.length > 0 && <span className={`tag num ${done === all.length ? 'ok' : 'warn'}`}>{done} / {all.length} tamamlandı</span>}</div>
          <p className="soft">{e.jamEnds > new Date() ? `Oyunlar ${dayTime(e.jamEnds)} tarihinde teslim edilince açılır.` : `Sonuçlar ${dayTime(e.resultsAt)} tarihinde açıklanıyor.`}</p><div><Link className="btn" href={`/panel/juri/${e.id}`}>Oyunları aç</Link></div></section>
      })}
    </>
  )
}
