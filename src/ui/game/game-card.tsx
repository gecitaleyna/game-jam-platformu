import Link from 'next/link'
import type { ReactNode } from 'react'

type Item = { slug: string; title: string; genre: string; coverId: string | null; team: { name: string }; finalVersion: { playable: boolean } | null }
export const GameCard = ({ game, children, badge }: { game: Item; children?: ReactNode; badge?: ReactNode }) => (
  <article className="card gamecard">
    <Link href={`/oyunlar/${game.slug}`} aria-hidden="true" tabIndex={-1}>{game.coverId && <img src={`/api/oyun-gorseli/${game.coverId}`} alt="" loading="lazy" />}</Link>
    <div className="stack tight"><h3><Link href={`/oyunlar/${game.slug}`}>{game.title}</Link></h3><span className="soft">{game.team.name}, {game.genre}</span>
      {(game.finalVersion?.playable || badge) && <div className="row">{badge}{game.finalVersion?.playable && <span className="tag ok">Tarayıcıda oynanır</span>}</div>}
      {children}
    </div>
  </article>
)
