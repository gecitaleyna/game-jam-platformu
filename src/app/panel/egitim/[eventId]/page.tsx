import type { Metadata } from 'next'
import Link from 'next/link'
import { getAttendanceReport } from '@/modules/camp/attendance'
import { listTrainings } from '@/modules/camp/training'
import { listMenu } from '@/modules/logistics/resources'
import { Calendar } from '@/ui/camp/calendar'
import { dayTime, percent } from '@/ui/format'
import { loadCamp, type CampParams } from './data'

export const metadata: Metadata = { title: 'Eğitim programı' }

export default async function Program({ params }: CampParams) {
  const { user, event, role } = await loadCamp((await params).eventId)
  const [trainings, menu, report] = await Promise.all([listTrainings(event.id), listMenu(event.id), role === 'join' ? getAttendanceReport(user, event.id) : null])
  const mine = report?.rows[0]
  const now = new Date()
  const planned = trainings.filter((t) => t.status === 'PLANNED' && (role !== 'teach' || t.staff.some((s) => s.userId === user.id)))
  const next = planned.find((t) => t.endsAt > now)
  const base = `/panel/egitim/${event.id}`
  return (
    <>
      <div className="row between">
        {next ? <p>{next.startsAt <= now ? 'Şu anda' : 'Sıradaki'}: <Link href={`${base}/${next.id}`}><b>{next.title}</b></Link>, {dayTime(next.startsAt)}, {next.location}</p> : <p className="soft">{trainings.length ? 'Programdaki eğitimler tamamlandı.' : ''}</p>}
        <div className="row">
          {mine && mine.rate !== null && <Link className={`tag ${mine.ok ? 'ok' : 'bad'}`} href={`${base}/devam`}>Devam oranın {percent(mine.rate)}</Link>}
          {role === 'manage' && event.status !== 'ARCHIVED' && <Link className="btn" href={`${base}/yeni`}>Eğitim ekle</Link>}
        </div>
      </div>
      <section className="card stack" aria-label="Takvim">
        {trainings.length === 0 ? <div className="empty"><h2>Program henüz boş</h2><p className="soft">{role === 'manage' ? 'İlk eğitimi ekleyince takvim burada açılır.' : 'Eğitimler eklenince burada göreceksin.'}</p></div>
          : <Calendar base={base} from={event.campStarts} to={event.campEnds} lessons={trainings.map((t) => ({ id: t.id, title: t.title, location: t.location, startsAt: t.startsAt, endsAt: t.endsAt, status: t.status, mandatory: t.mandatory, own: t.staff.some((s) => s.userId === user.id) }))} />}
        {trainings.length > 0 && <p className="soft small">Kesik çizgili eğitimler isteğe bağlıdır{role !== 'join' ? '. Koyu renkliler senin eğitimlerin' : ''}.</p>}
      </section>
      {menu.length > 0 && <section className="card stack"><h2>Yemek ve ikram</h2>{menu.map((m) => <article className="entry" key={m.id}><div className="row between"><b>{m.name}</b><span className="num">{dayTime(m.servesAt)}</span></div>{m.menu && <p className="body">{m.menu}</p>}<span className="soft small">{m.location}</span></article>)}</section>}
    </>
  )
}
