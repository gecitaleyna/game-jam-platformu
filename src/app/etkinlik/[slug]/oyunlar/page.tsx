import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getPublicEvent } from '@/modules/event/service'
import { parseTheme, themeVars } from '@/modules/event/theme'
import { listPublishedGames } from '@/modules/game/games'
import { getResults } from '@/modules/jury/results'
import { isVoting, mayVote, myVote } from '@/modules/jury/votes'
import { currentSession } from '@/server/session'
import { SiteHeader } from '@/ui/chrome'
import { dayTime, points } from '@/ui/format'
import { GameCard } from '@/ui/game/game-card'
import { Podium } from '@/ui/game/podium'
import { VoteButton } from '@/ui/game/vote-button'

type Props = { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const event = await getPublicEvent((await params).slug)
  return event ? { title: `${event.name} oyunları`, robots: { index: event.listed } } : {}
}

export default async function EventGames({ params }: Props) {
  const event = await getPublicEvent((await params).slug)
  if (!event) notFound()
  const voting = isVoting(event)
  const user = (await currentSession())?.user ?? null
  const [games, results, vote] = await Promise.all([listPublishedGames(event.id), getResults(event.id), user && voting ? myVote(user.id, event.id) : null])
  const awards = (gameId: string) => results?.awards.filter((a) => a.winners.some((w) => w.gameId === gameId)).map((a) => a.name) ?? []
  return (
    <div className="event" style={themeVars(parseTheme(event.theme))}>
      <SiteHeader />
      <main id="icerik" className="band"><div className="stack wide">
        <div className="stack tight"><Link href={`/etkinlik/${event.slug}`}>{event.name}</Link><h1>{results ? 'Kazananlar ve oyunlar' : 'Oyunlar'}</h1></div>
        {results ? (
          <>
            <Podium rows={results.rows} />
            <section className="card stack"><h2>Ödüller</h2><dl className="facts">{results.awards.map((a) => <div key={a.id}><dt>{a.name}</dt><dd>{a.winners.map((w) => w.game.title).join(', ')}</dd></div>)}</dl></section>
            {results.rows.length > 3 && <section className="card stack"><h2>Bütün sıralama</h2><div className="scroll"><table><thead><tr><th>Sıra</th><th>Oyun</th><th>Takım</th><th>Puan</th></tr></thead><tbody>{results.rows.map((r) => <tr key={r.gameId}><td className="num">{r.rank}</td><td><b>{r.game.title}</b></td><td>{r.game.team.name}</td><td className="num">{points(r.score)}</td></tr>)}</tbody></table></div></section>}
          </>
        ) : new Date() >= event.jamEnds && <p className="notice">{event.resultsAt > new Date() ? `Sonuçlar ${dayTime(event.resultsAt)} tarihinde burada açıklanacak.` : 'Sonuçlar hazırlanıyor, yakında burada açıklanacak.'}</p>}
        {voting && <section className="card stack"><h2>Halkın favorisini seç</h2><p>Oyunları dene, en sevdiğine oy ver. Her hesap tek oy verir; {dayTime(event.voteCloses!)} tarihine kadar oyunu başka oyuna taşıyabilirsin.</p>{!user && <div><Link className="btn" href="/giris">Oy vermek için giriş yap</Link></div>}</section>}
        {games.length > 0 ? <div className="games">{games.map((g) => {
          const own = !!user && g.team.members.some((m) => m.userId === user.id)
          return <GameCard key={g.id} game={g} badge={awards(g.id).map((a) => <span className="tag" key={a}>{a}</span>)}>{voting && user && (own ? <span className="soft small">Senin takımının oyunu</span> : mayVote(user, event.id) && <VoteButton gameId={g.id} mine={vote?.gameId === g.id} voted={!!vote} />)}</GameCard>
        })}</div> : <div className="card empty"><h2>Oyunlar henüz yayında değil</h2><p className="soft">Jam bitip organizatör onaylayınca burada oynayabileceksin.</p></div>}
      </div></main>
    </div>
  )
}
