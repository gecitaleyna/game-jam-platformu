import type { ReactNode } from 'react'
import { playUrl } from '@/modules/game/play'
import { videoEmbed } from '@/modules/game/schema'
import { fileSize } from '../format'
import { Player } from './player'

type Game = {
  title: string; description: string; genre: string; engine: string; technologies: string[]; instructions: string; videoUrl: string | null; repoUrl: string | null; coverId: string | null
  shots: { id: string; fileId: string }[]
  credits: { userId: string; name: string; duty: string }[]
  finalVersion: { id: string; number: number; playable: boolean; downloadUrl: string | null; file: { size: number } | null } | null
}

/** Oyun sayfasının gövdesi: herkese açık sayfa, jüri ve organizatör ön izlemesi aynı görünümü kullanır. Çağıran sayfa yetkiyi denetler. */
export function GameView({ game, aside }: { game: Game; aside?: ReactNode }) {
  const v = game.finalVersion
  const cover = game.coverId && `/api/oyun-gorseli/${game.coverId}`
  const video = game.videoUrl && videoEmbed(game.videoUrl)
  return (
    <div className="sidecol">
      <div className="stack wide">
        {v?.playable ? <Player src={playUrl(v.id)} title={game.title} cover={cover} /> : cover && <div className="player still"><img src={cover} alt={`${game.title} kapağı`} /></div>}
        <section className="stack"><h2>Oyun hakkında</h2><p className="body">{game.description}</p></section>
        {game.shots.length > 0 && <section className="stack"><h2>Ekran görüntüleri</h2><div className="shots">{game.shots.map((s, i) => <a key={s.id} href={`/api/oyun-gorseli/${s.fileId}`}><img src={`/api/oyun-gorseli/${s.fileId}`} alt={`${game.title}, ${i + 1}. ekran görüntüsü`} loading="lazy" /></a>)}</div></section>}
        {video && <section className="stack"><h2>Tanıtım videosu</h2><div className="player"><iframe src={video} title={`${game.title} tanıtım videosu`} loading="lazy" allow="fullscreen; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" /></div></section>}
      </div>
      <div className="stack wide">
        {aside}
        <section className="card stack"><h2>Nasıl oynanır?</h2><p className="body">{game.instructions}</p>
          {v?.file && <div><a className="btn ghost" href={`/api/oyun-surumu/${v.id}`}>Oyunu indir ({fileSize(v.file.size)})</a></div>}
          {v?.downloadUrl && <div><a className="btn ghost" href={v.downloadUrl} rel="noopener noreferrer nofollow" target="_blank">{new URL(v.downloadUrl).hostname} adresinden indir</a></div>}
          {(v?.file || v?.downloadUrl) && <p className="soft small">Dosyalar virüs taramasından geçmez. İndirdiğin oyunu güvendiğin bir bilgisayarda aç.</p>}
        </section>
        <section className="card stack"><h2>Yapanlar</h2>{game.credits.map((c) => <div key={c.userId}><b>{c.name}</b><br /><span className="soft">{c.duty}</span></div>)}</section>
        <section className="card stack"><h2>Künye</h2><dl className="facts"><div><dt>Tür</dt><dd>{game.genre}</dd></div><div><dt>Oyun motoru</dt><dd>{game.engine}</dd></div></dl>
          {game.technologies.length > 0 && <div className="row">{game.technologies.map((t) => <span className="tag" key={t}>{t}</span>)}</div>}
          {game.repoUrl && <a href={game.repoUrl} rel="noopener noreferrer nofollow" target="_blank">Kaynak kodu GitHub’da</a>}
        </section>
      </div>
    </div>
  )
}
