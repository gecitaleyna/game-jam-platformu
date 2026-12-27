import Link from 'next/link'
import { getFeaturedEvent, isApplicationOpen, listPublicEvents } from '@/modules/event/service'
import { parseTheme, themeVars } from '@/modules/event/theme'
import { GardenView } from '@/ui/art'
import { AccountLink, Brand, ThemePicker } from '@/ui/chrome'
import { dayTime, span } from '@/ui/format'
import '@/ui/garden/journey.css'
import { Countdown } from '@/ui/countdown'
import { FlowerMaker, Journey } from '@/ui/garden/journey'

export default async function Home() {
  const [event, all] = await Promise.all([getFeaturedEvent(), listPublicEvents()])
  if (!event) {
    return <main id="icerik" className="band"><div className="stack"><h1>Yeni etkinlik hazırlanıyor</h1><p>Tarihler açıklanınca burada göreceksin.</p><Link href="/etkinlikler">Geçmiş etkinliklere bak</Link></div></main>
  }
  const info = `/etkinlik/${event.slug}`
  const open = isApplicationOpen(event)
  const past = all.filter((e) => e.status === 'ARCHIVED')
  const short = (name: string) => name.match(/Game Jam( \d+)?/)?.[0] ?? name.slice(0, 16)
  const jars = [short(past[1]?.name ?? 'Arşiv'), short(past[0]?.name ?? 'Arşiv'), short(event.name), 'Yeni jam'] as [string, string, string, string]
  return (
    <div className="event" style={themeVars(parseTheme(event.theme))}>
      <Journey
        jars={jars}
        poster={<GardenView />}
        nav={<><Brand /><div className="links"><Link className="wide" href={info}>Bilgiler</Link><Link className="wide" href="/etkinlikler">Etkinlikler</Link><AccountLink /></div><Link className="btn" href={open ? '/panel/basvurum' : info}>{open ? 'Başvur' : 'Ayrıntılar'}</Link></>}
      >
        <section id="acilis"><div><div className="lead"><h1>{event.name}</h1><p>{event.summary}</p><a className="btn leaf" href="#basvuru">Tohumu bırak</a><small>Aşağı kaydır. Acelen varsa <Link href={info}>bilgi sayfası</Link> her şeyi tek yerde toplar.</small></div></div></section>
        <section id="basvuru" className="r"><div><article className="cine"><h2>Başvuru: tohumu ek</h2><p>Formu doldur, transkriptini ekle, gönder. Gönderince başvurun kilitlenir.</p><ul><li>Yalnızca BAÜN öğrencileri</li><li>{event.programmerQuota} programcı, {event.designerQuota} tasarımcı</li><li>Son gün {dayTime(event.applicationCloses)}</li></ul><Link className="btn" href={open ? '/panel/basvurum' : info}>{open ? 'Başvur' : 'Ayrıntılara bak'}</Link></article></div></section>
        <section id="kamp" style={{ '--c': '#7fd069' } as React.CSSProperties}><div><article className="packet"><h2>Kamp: filizlen</h2><div><p>Oyun fikrinden çalışan prototipe kadar her adımı eğitmenlerle birlikte denersin.</p><ul><li>Tarih <b>{span(event.campStarts, event.campEnds)}</b></li><li>Yer <b>{event.location}</b></li></ul></div></article></div></section>
        <section id="takim" className="r" style={{ '--c': '#ff8fb8' } as React.CSSProperties}><div><article className="packet"><h2>Takım: çiçeğini yarat</h2><div><p>Ortadaki çiçek senin. Renklerin yapraklarını, kavramların şeklini belirler.</p><FlowerMaker /></div></article></div></section>
        <section id="jam" style={{ '--c': '#2b2478', '--h': '#fff' } as React.CSSProperties}><div><article className="packet"><h2>Jam: gece bahçesi</h2><div><p>Tema tomurcuğun içinde saklı. Süre başladığında herkes için aynı anda açılır.</p><Countdown to={event.jamStarts.toISOString()} done="Jam başladı" /><p className="soft">{span(event.jamStarts, event.jamEnds)}</p></div></article></div></section>
        <section id="final" className="r" style={{ '--c': '#ffd23f' } as React.CSSProperties}><div><article className="packet"><h2>Final: bahçe açar</h2><div><p>Sonuçlar açıklandığı an bütün bahçe birden çiçeklenir ve ilk üç takım podyuma çıkar.</p><ul><li>Sonuçlar <b>{dayTime(event.resultsAt)}</b></li></ul></div></article></div></section>
        <section id="arsiv" style={{ '--c': '#8fd3ff' } as React.CSSProperties}><div><article className="packet"><h2>Arşiv: her etkinlik bir kavanoz</h2><div><p>Gezdiğin bahçe, raftaki kavanozlardan biriydi. Her etkinlik kendi dünyasını saklar, boş kavanoz sıradakini bekler.</p><p><Link href="/etkinlikler">Bütün etkinlikleri gör</Link></p></div></article></div></section>
      </Journey>
      <footer className="after band"><div className="row between"><div className="stack tight"><h2 style={{ margin: 0 }}>{open ? 'Tohumun hazır mı?' : event.name}</h2><p>Sorular için <a href={`mailto:${event.contactEmail}`}>{event.contactEmail}</a></p></div><div className="row"><Link href="/kvkk">Kişisel veriler</Link><ThemePicker /><Link className="btn ghost" href={info}>Tarihler ve kurallar</Link>{open && <Link className="btn" href="/panel/basvurum">Başvur</Link>}</div></div></footer>
    </div>
  )
}
