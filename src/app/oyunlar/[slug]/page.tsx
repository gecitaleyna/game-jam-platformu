import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { cache } from 'react'
import { parseTheme, themeVars } from '@/modules/event/theme'
import { getPublicGame } from '@/modules/game/games'
import { getTeamResult } from '@/modules/jury/results'
import { isVoting, mayVote, myVote } from '@/modules/jury/votes'
import { currentSession } from '@/server/session'
import { SiteHeader } from '@/ui/chrome'
import { dayTime, points } from '@/ui/format'
import { GameView } from '@/ui/game/game-view'
import { VoteButton } from '@/ui/game/vote-button'

type Props = { params: Promise<{ slug: string }> }
const load = cache(getPublicGame)

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const game = await load((await params).slug)
  return game ? { title: game.title, description: game.description.slice(0, 160), robots: { index: game.event.listed } } : {}
}

export default async function GamePage({ params }: Props) {
  const game = await load((await params).slug)
  if (!game) notFound()
  const { event } = game
  const user = (await currentSession())?.user ?? null
  const voting = isVoting(event)
  const [result, vote] = await Promise.all([getTeamResult(game.id), user && voting ? myVote(user.id, event.id) : null])
  const own = !!user && game.team.members.some((m) => m.userId === user.id)
  return (
    <div className="event" style={themeVars(parseTheme(event.theme))}>
      <SiteHeader />
      <main id="icerik" className="band"><div className="stack wide">
        <div className="stack tight"><Link href={`/etkinlik/${event.slug}/oyunlar`}>{event.name} oyunları</Link><h1>{game.title}</h1><p className="soft">{game.team.name}, {game.genre}</p>
          {result && <div className="row">{result.awards.map((a) => <span className="tag ok" key={a}>{a}</span>)}<span className="tag num">{result.result.rank}. sıra, {points(result.result.score)} puan</span></div>}</div>
        <GameView game={game} aside={voting && (
          <section className="card stack"><h2>Halkın favorisi</h2><p className="soft">Her hesap bu etkinlikte tek oy verir. Oylama {dayTime(event.voteCloses!)} tarihinde bitiyor.</p>
            {!user ? <div><Link className="btn" href="/giris">Oy vermek için giriş yap</Link></div> : own ? <p>Kendi oyununuza oy veremezsiniz.</p> : !mayVote(user, event.id) ? <p>Jüri ve organizatörler oy vermez.</p> : <VoteButton gameId={game.id} mine={vote?.gameId === game.id} voted={!!vote} />}
          </section>
        )} />
      </div></main>
    </div>
  )
}
