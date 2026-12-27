import type { Metadata } from 'next'
import Link from 'next/link'
import { searchArchive } from '@/modules/event/archive'
import { archiveFilterSchema } from '@/modules/event/schema'
import { phaseLabel } from '@/modules/event/service'
import { parseTheme } from '@/modules/event/theme'
import { SiteHeader } from '@/ui/chrome'
import { span } from '@/ui/format'
import { GameCard } from '@/ui/game/game-card'

export const metadata: Metadata = { title: 'Etkinlikler ve arşiv' }

export default async function Events({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const f = archiveFilterSchema.parse(await searchParams)
  const { events, games, years } = await searchArchive(f)
  const active = f.q || f.yil || f.durum
  return (
    <>
      <SiteHeader />
      <main id="icerik" className="band">
        <div className="stack wide">
          <h1>Etkinlikler ve arşiv</h1>
          <form action="/etkinlikler" className="postfilters" key={JSON.stringify(f)} role="search">
            <div className="field grow"><label htmlFor="a-q">Ara</label><input id="a-q" name="q" type="search" maxLength={60} defaultValue={f.q ?? ''} placeholder="Etkinlik, tema, oyun ya da takım" /></div>
            <div className="field"><label htmlFor="a-yil">Yıl</label><select id="a-yil" name="yil" defaultValue={f.yil ?? ''}><option value="">Bütün yıllar</option>{years.map((y) => <option key={y}>{y}</option>)}</select></div>
            <div className="field"><label htmlFor="a-durum">Durum</label><select id="a-durum" name="durum" defaultValue={f.durum ?? ''}><option value="">Hepsi</option><option value="suren">Yaklaşan ve süren</option><option value="arsiv">Tamamlanan</option></select></div>
            <div className="row"><button className="btn">Ara</button>{active && <Link href="/etkinlikler">Temizle</Link>}</div>
          </form>
          {events.length === 0 && games.length === 0 && <div className="card empty"><h2>{active ? 'Aramana uyan etkinlik yok' : 'Henüz yayında bir etkinlik yok'}</h2>{active && <p className="soft">Başka bir yıl seç ya da daha kısa bir sözcükle ara.</p>}</div>}
          {[...Map.groupBy(events, (e) => e.year)].map(([year, list]) => (
            <section key={year} className="stack"><h2 className="yearline num">{year}</h2>
              <div className="events">{list.map((e) => (
                <Link key={e.id} href={`/etkinlik/${e.slug}`} className="card" style={{ '--c': parseTheme(e.theme).accent } as React.CSSProperties}>
                  <span className="row between"><span className="tag">{phaseLabel(e)}</span>{e.games > 0 && <span className="soft small num">{e.games} oyun</span>}</span>
                  <h3>{e.name}</h3><span>{e.summary}</span>
                  {(e.jamTheme || e.winner) && <span className="small">{e.jamTheme && <>Tema: <b>{e.jamTheme}</b><br /></>}{e.winner && <>Birinci: <b>{e.winner}</b></>}</span>}
                  <span className="soft">{span(e.campStarts, e.jamEnds)}</span>
                </Link>
              ))}</div>
            </section>
          ))}
          {games.length > 0 && <section className="stack"><h2>Eşleşen oyunlar</h2><div className="games">{games.map((g) => <GameCard key={g.id} game={g} badge={<span className="tag">{g.event.name}</span>} />)}</div></section>}
          <p className="small"><Link href="/kvkk">Kişisel verilerin korunması</Link></p>
        </div>
      </main>
    </>
  )
}
