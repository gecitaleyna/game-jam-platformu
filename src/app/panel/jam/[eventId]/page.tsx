import type { Metadata } from 'next'
import Link from 'next/link'
import { getMyInputs, inputsDueAt, inputsOpen } from '@/modules/jam/inputs'
import { getRevealedTheme, getThemeTime, listExtensions } from '@/modules/jam/jam'
import { myTeam } from '@/modules/jam/teams'
import { Countdown } from '@/ui/countdown'
import { dayTime } from '@/ui/format'
import { GardenView } from '@/ui/art'
import { TeamMark } from '@/ui/jam/team-flower'
import { loadCamp, type CampParams } from '../../egitim/[eventId]/data'

export const metadata: Metadata = { title: 'Jam' }

export default async function Jam({ params }: CampParams) {
  const { user, event, role } = await loadCamp((await params).eventId)
  const now = new Date()
  const [theme, revealAt, extensions, team, mine] = await Promise.all([getRevealedTheme(event.id), getThemeTime(event.id), listExtensions(event.id), role === 'join' ? myTeam(user.id, event.id) : null, role === 'join' ? getMyInputs(user, event.id) : null])
  const missing = mine ? mine.types.reduce((n, t) => n + t.count, 0) - mine.entries.length : 0
  const running = now >= event.jamStarts && now < event.jamEnds
  return (
    <>
      <section className={`scene jamscene ${theme ? '' : 'gece'}`}><GardenView night={!theme} seed={!!theme} />
        <div>
          {theme ? <><span className="tag">Jam teması</span><h2>{theme.title}</h2>{theme.description && <p className="body">{theme.description}</p>}</> : (
            <><h2>Tema henüz toprağın altında</h2>{revealAt && event.status === 'PUBLISHED' ? <><p>{dayTime(revealAt)} tarihinde burada açılacak.</p><Countdown to={revealAt.toISOString()} done="Açılıyor…" refresh /></> : <p>Organizatör açıklanma zamanını duyuracak.</p>}</>
          )}
        </div>
      </section>
      {mine && missing > 0 && inputsOpen(event) && <p className="notice warn">{missing} yaratıcı girdin eksik. <Link href={`/panel/jam/${event.id}/girdiler`}>{dayTime(inputsDueAt(event))} tarihine kadar tamamla</Link></p>}
      <div className="sidecol">
        <section className="card stack"><h2>{now < event.jamStarts ? 'Jam’in başlamasına' : running ? 'Kalan süre' : 'Jam bitti'}</h2>
          {now < event.jamEnds && <Countdown to={(running ? event.jamEnds : event.jamStarts).toISOString()} done={running ? 'Süre doldu' : 'Başladı'} refresh />}
          <dl className="facts"><div><dt>Başlangıç</dt><dd>{dayTime(event.jamStarts)}</dd></div><div><dt>Bitiş</dt><dd>{dayTime(event.jamEnds)}</dd></div><div><dt>Sonuçlar</dt><dd>{dayTime(event.resultsAt)}</dd></div></dl>
          {extensions.map((x) => <p key={x.id} className="notice">Süre {dayTime(x.afterEnds)} tarihine uzatıldı. {x.reason}</p>)}
        </section>
        {role === 'join' ? (
          <section className="card stack"><h2>Takımın</h2>
            {team ? <><div className="row"><TeamMark team={team} /><b>{team.name}</b></div><p className="soft">{team.members.map((m) => m.user.name).join(', ')}</p><div><Link className="btn" href={`/panel/jam/${event.id}/takim/${team.id}`}>Çalışma alanını aç</Link></div></> : <p className="soft">{event.teamsPublishedAt ? 'Şu anda bir takımda değilsin. Organizatörle iletişime geç.' : 'Takımlar açıklanınca burada göreceksin.'}</p>}
          </section>
        ) : <section className="card stack"><h2>Takip</h2><div className="stack tight"><Link href={`/panel/jam/${event.id}/izleme`}>Takımların ilerlemesi</Link><Link href={`/panel/jam/${event.id}/destek`}>Destek talepleri</Link>{role === 'manage' && <Link href={`/panel/etkinlikler/${event.id}/jam`}>Tema, kurallar ve süre</Link>}</div></section>}
      </div>
      {event.jamRules.length > 0 && <section className="card stack"><h2>Yarışma kuralları</h2><ul className="list">{event.jamRules.map((r) => <li key={r}>{r}</li>)}</ul></section>}
    </>
  )
}
