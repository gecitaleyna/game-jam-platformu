import Link from 'next/link'
import type { ReactNode } from 'react'
import type { Archive } from '@/modules/event/archive'
import { isApplicationOpen, phaseLabel, type EventView as EventData } from '@/modules/event/service'
import { parseTheme, themeVars, type Section } from '@/modules/event/theme'
import { ROLE_LABEL } from '@/server/permissions'
import { ArchiveView } from './archive-view'
import { GardenView } from './art'
import { Countdown } from './countdown'
import { dayTime, dayYear, span } from './format'

/** Etkinliğin herkese açık sayfası; yayın ön izlemesi de aynı bileşeni kullanır. */
type News = { id: string; title: string; body: string; publishAt: Date }
export function EventView({ event, header, news = [], photos = 0, archive = null }: { event: EventData; header: ReactNode; news?: News[]; photos?: number; archive?: Archive | null }) {
  const theme = parseTheme(event.theme)
  const open = isApplicationOpen(event)
  const now = new Date()
  const apply = `/panel/basvurum?etkinlik=${event.id}`
  const steps: [string, string, Date, Date][] = [
    ['Başvuru', span(event.applicationOpens, event.applicationCloses), event.applicationOpens, event.applicationCloses],
    ['Kamp', span(event.campStarts, event.campEnds), event.campStarts, event.campEnds],
    ['Game Jam', span(event.jamStarts, event.jamEnds), event.jamStarts, event.jamEnds],
    ['Sonuçlar', dayTime(event.resultsAt), event.resultsAt, event.resultsAt],
  ]
  const next = ([['Başvuruların açılmasına', event.applicationOpens], ['Başvuruların bitmesine', event.applicationCloses], ['Kampın başlamasına', event.campStarts], ['Jam’in başlamasına', event.jamStarts], ['Jam’in bitmesine', event.jamEnds]] as const).find(([, d]) => d > now)
  // Aynı kişi birden çok kez yazılmaz; jüri ancak etkinlik bitince görünür.
  const team = [...Map.groupBy([...event.roles.map((r) => [ROLE_LABEL[r.role], r.user.name] as const), ...(archive?.judges ?? []).map((n) => [ROLE_LABEL.JUDGE, n] as const)], ([role]) => role)].map(([role, list]) => [role, [...new Set(list.map((l) => l[1]))]] as const)
  // Biten etkinlikte başvuru bilgisi anlamını yitirir; ekip ve destekçiler ise her zaman görünür.
  const order: Section[] = archive ? ['ekip', 'sponsorlar', 'takvim', ...theme.sections.filter((s) => s === 'kurallar'), 'iletisim'] : theme.sections
  const sections: Record<Section, ReactNode> = {
    takvim: (
      <section className="band" key="takvim"><h2>Takvim</h2><ol className="steps">{steps.map(([name, date, from, to]) => <li key={name} className={now > to ? 'done' : now >= from ? 'now' : ''}><b>{name}</b>{date}{now >= from && now <= to && <> <span className="tag ok">Şu an</span></>}</li>)}</ol></section>
    ),
    kosullar: (
      <section className="band sunk" key="kosullar"><div className="two"><div><h2>Kimler başvurabilir?</h2><ul className="list"><li>BAÜN öğrenci e-postası olan herkes</li><li>Güncel transkript (PDF, en fazla 10 MB)</li><li>Daha önce oyun yapmış olman gerekmez</li><li>Gönderilen başvuru kilitlenir{event.correctionLimit > 0 && '; düzeltmek için organizatör onayı gerekir'}</li></ul></div><div><h2>Kontenjan</h2><div className="grid2 quota"><p><b className="num">{event.programmerQuota}</b>programcı</p><p><b className="num">{event.designerQuota}</b>tasarımcı</p></div></div></div></section>
    ),
    kurallar: event.rules.length > 0 && (
      <section className="band" key="kurallar"><h2>Kurallar</h2><ul className="list">{event.rules.map((r) => <li key={r}>{r}</li>)}</ul></section>
    ),
    ekip: team.length > 0 && (
      <section className="band" key="ekip"><h2>Ekip</h2><dl className="facts">{team.map(([role, names]) => <div key={role}><dt>{role}</dt><dd>{names.join(', ')}</dd></div>)}</dl></section>
    ),
    sss: event.faqs.length > 0 && (
      <section className="band sunk" key="sss"><h2>Sık sorulan sorular</h2><div>{event.faqs.map((f) => <details key={f.id}><summary>{f.question}</summary><p>{f.answer}</p></details>)}</div></section>
    ),
    sponsorlar: event.sponsorTiers.length > 0 && (
      <section className="band" key="sponsorlar"><h2>Bu bahçeyi büyütenler</h2><div className="sponsors">{event.sponsorTiers.map((t) => <div key={t.id}><h3>{t.name}</h3><ul>{t.sponsors.map((s) => {
        const face = s.logoId ? <img src={`/api/gorsel/${s.logoId}`} alt={s.name} loading="lazy" /> : s.name
        return <li key={s.id}>{s.url ? <a className="sponsor" href={s.url} target="_blank" rel="noopener noreferrer sponsored">{face}</a> : <span className="sponsor">{face}</span>}</li>
      })}</ul></div>)}</div></section>
    ),
    iletisim: (
      <section className="band" key="iletisim"><div className="row between"><div className="stack tight"><h2 style={{ margin: 0 }}>Yer ve iletişim</h2><p>{event.location}</p><p><a href={`mailto:${event.contactEmail}`}>{event.contactEmail}</a></p></div>{open && <Link className="btn" href={apply}>Başvur</Link>}</div></section>
    ),
  }
  const hero = theme.hero === 'kapak' && !event.coverId ? 'sade' : theme.hero
  return (
    <div className="event" style={themeVars(theme)}>
      {header}
      <main id="icerik">
        <section className={`hero band ${hero}`}>
          {hero === 'kapak' ? <img src={`/api/gorsel/${event.coverId}`} alt="" /> : hero !== 'sade' && <GardenView night={hero === 'gece'} />}
          <div>
            {event.logoId && <img className="eventlogo" src={`/api/gorsel/${event.logoId}`} alt={`${event.name} logosu`} />}
            <span className="tag">{phaseLabel(event)}</span><h1 style={{ marginTop: 14 }}>{event.name}</h1><p>{event.description}</p>
            {event.status !== 'ARCHIVED' && next && <div className="clockbox"><b>{next[0]}</b><Countdown to={next[1].toISOString()} done="Süre doldu" /></div>}
            {now >= event.jamEnds && event.status !== 'DRAFT' && <Link className="btn leaf" href={`/etkinlik/${event.slug}/oyunlar`}>{event.resultsFinalizedAt && now >= event.resultsAt ? 'Kazananları ve oyunları gör' : 'Oyunları gör'}</Link>}
            {photos > 0 && <> <Link className="btn photos" href={`/etkinlik/${event.slug}/galeri`}>Fotoğraflar ({photos})</Link></>}
            {open ? <Link className="btn leaf" href={apply}>Başvur, son gün {dayYear(event.applicationCloses)}</Link> : event.status === 'ARCHIVED' && <span className="tag ok">Arşivlendi, {dayYear(event.resultsAt)}</span>}
          </div>
        </section>
        {news.length > 0 && <section className="band"><h2>Duyurular</h2><div className="grid2">{news.map((n) => <article className="card stack tight" key={n.id}><h3>{n.title}</h3><span className="soft small">{dayTime(n.publishAt)}</span><p className="body">{n.body}</p></article>)}</div></section>}
        {archive && <ArchiveView event={event} archive={archive} />}
        {order.map((s) => sections[s])}
      </main>
    </div>
  )
}
