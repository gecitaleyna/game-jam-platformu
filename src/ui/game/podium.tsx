import Link from 'next/link'
import { points } from '../format'

type Row = { rank: number; score: unknown; game: { slug: string; title: string; coverId: string | null; publishedAt: Date | null; team: { name: string } } }

/** İlk üç derece. Eşitlikte aynı basamakta birden çok oyun durabilir. Okuma sırası derecedir; ortadaki birincilik yalnızca görseldir. */
export const Podium = ({ rows }: { rows: Row[] }) => (
  <ol className="podium">
    {rows.filter((r) => r.rank <= 3).map((r) => (
      <li key={r.game.slug} className={`p${r.rank}`}>
        {r.game.coverId && r.game.publishedAt && <img src={`/api/oyun-gorseli/${r.game.coverId}`} alt="" />}
        <div><b className="num">{r.rank}</b><h3>{r.game.publishedAt ? <Link href={`/oyunlar/${r.game.slug}`}>{r.game.title}</Link> : r.game.title}</h3><span>{r.game.team.name}</span><span className="num">{points(r.score)} puan</span></div>
      </li>
    ))}
  </ol>
)
