import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { z } from 'zod'
import { listForJudge } from '@/modules/jury/reviews'
import { requirePageUser } from '@/server/session'
import { dayTime } from '@/ui/format'

export const metadata: Metadata = { title: 'Değerlendirilecek oyunlar' }

export default async function JuryEvent({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params
  const user = await requirePageUser()
  const list = z.uuid().safeParse(eventId).success ? await listForJudge(user, eventId) : null
  if (!list) notFound()
  const { event, games, waiting } = list
  return (
    <>
      <div className="stack tight"><Link href="/panel/juri">Jüri etkinliklerine dön</Link><h1>{event.name}</h1></div>
      <p className="soft">Diğer jürilerin puanlarını göremezsin, onlar da seninkileri göremez. Onayladığın değerlendirme değiştirilemez.</p>
      {waiting > 0 && <p className="notice">{waiting} oyunun teslim süresi henüz dolmadı.</p>}
      {!games.length && <div className="card empty"><h2>Değerlendirilecek oyun yok</h2><p className="soft">{event.jamEnds > new Date() ? `Oyunlar ${dayTime(event.jamEnds)} tarihinden sonra görünür.` : 'Bu etkinlikte teslim edilen oyun bulunmuyor.'}</p></div>}
      <div className="games">{games.map((g) => {
        const r = g.review
        return (
          <article className="card gamecard" key={g.id}><Link href={`/panel/juri/${event.id}/${g.id}`} aria-hidden="true" tabIndex={-1}>{g.coverId && <img src={`/api/oyun-gorseli/${g.coverId}`} alt="" loading="lazy" />}</Link>
            <div className="stack tight"><h3>{g.own ? g.title : <Link href={`/panel/juri/${event.id}/${g.id}`}>{g.title}</Link>}</h3><span className="soft">{g.team.name}, {g.genre}</span>
              <div><span className={`tag ${g.own ? '' : r?.status === 'SUBMITTED' ? 'ok' : r ? 'warn' : 'bad'}`}>{g.own ? 'Kendi takımın, puan veremezsin' : r?.status === 'SUBMITTED' ? 'Onayladın' : r ? 'Taslak' : 'Bekliyor'}</span></div></div></article>
        )
      })}</div>
    </>
  )
}
