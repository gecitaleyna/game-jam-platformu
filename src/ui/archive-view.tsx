import Link from 'next/link'
import type { Archive } from '@/modules/event/archive'
import { dayTime, duration, percent, points } from './format'
import { Podium } from './game/podium'
import { TeamMark } from './jam/team-flower'
import { Cover } from './social/media'

/** Biten etkinliğin kalıcı bölümleri; etkinliğin kendi renk ve yazı tipiyle çizilir. */
export function ArchiveView({ event, archive: a }: { event: { slug: string }; archive: Archive }) {
  const base = `/etkinlik/${event.slug}`
  const n = a.numbers
  const numbers = ([['başvuru', n.applications], ['katılımcı', n.participants], ['takım', n.teams], ['oyun', n.games], ['eğitim', a.trainings.length], ['oy', n.votes], ['paylaşım', n.photos]] as const).filter(([, v]) => v > 0)
  const facts = [n.minutes > 0 && `Toplam ${duration(n.minutes)} eğitim verildi`, n.attendance !== null && `devam ortalaması ${percent(Math.round(n.attendance))}`].filter(Boolean).join(', ')
  return (
    <>
      {numbers.length > 0 && <section className="band"><h2>Sayılarla</h2><dl className="numbers">{numbers.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{points(value)}</dd></div>)}</dl>{facts && <p className="soft" style={{ marginTop: 18 }}>{facts}.</p>}</section>}
      {a.theme && <section className="band jamtheme"><div><span>Yarışma teması</span><h2>{a.theme.title}</h2>{a.theme.description && <p>{a.theme.description}</p>}</div></section>}
      {a.results && a.results.rows.length > 0 && (
        <section className="band"><div className="row between"><h2>Kazananlar</h2><Link href={`${base}/oyunlar`}>Bütün oyunlar ve sıralama</Link></div>
          <div className="stack"><Podium rows={a.results.rows} />
            {a.results.awards.length > 0 && <dl className="facts card">{a.results.awards.map((w) => <div key={w.id}><dt>{w.name}</dt><dd>{w.winners.map((x) => x.game.title).join(', ')}</dd></div>)}</dl>}</div>
        </section>
      )}
      {a.teams.length > 0 && (
        <section className="band sunk"><h2>Takımlar</h2><ul className="teamwall">{a.teams.map((t) => (
          <li key={t.id}><TeamMark team={t} size={52} /><div><b>{t.name}</b><br />{t.game ? <Link href={`/oyunlar/${t.game.slug}`}>{t.game.title}</Link> : <span className="soft">Oyun yayımlanmadı</span>}<br /><span className="soft small">{t.members} kişi</span></div></li>
        ))}</ul></section>
      )}
      {a.trainings.length > 0 && (
        <section className="band"><h2>Eğitim programı</h2><ol className="program">{a.trainings.map((t) => (
          <li key={t.id}><time dateTime={t.startsAt.toISOString()}>{dayTime(t.startsAt)}</time><div><b>{t.title}</b><br /><span className="soft">{[t.staff.map((s) => s.user.name).join(', '), duration((+t.endsAt - +t.startsAt) / 60_000)].filter(Boolean).join(', ')}</span></div></li>
        ))}</ol></section>
      )}
      {a.posts.length > 0 && (
        <section className="band sunk"><div className="row between"><h2>Fotoğraf ve videolar</h2><Link href={`${base}/galeri`}>Bütün galeri ({a.photos})</Link></div>
          <ul className="snaps">{a.posts.map((p) => <li key={p.id}><Link href={`${base}/galeri`}><Cover media={p.media} videoUrl={p.videoUrl} alt={p.caption.slice(0, 120) || 'Etkinlikten bir kare'} /></Link></li>)}</ul></section>
      )}
    </>
  )
}
